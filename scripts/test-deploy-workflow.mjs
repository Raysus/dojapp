import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';
const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
const deploy = workflow.split('\n  deploy:\n')[1];
assert.ok(deploy, 'deployment job must exist');
const dependencies = deploy.match(/^    needs: \[([^\]]+)\]/m)[1].split(',').map(s => s.trim());
const expression = deploy.match(/^    if: \|\n([\s\S]*?)^    runs-on:/m)[1]
  .replace(/needs\.([\w-]+)\.result/g, (_, job) => `needs[${JSON.stringify(job)}].result`);
const allowed = new Function('needs', 'github', 'always', 'cancelled', `return (${expression});`);
const github = { event_name: 'push', ref: 'refs/heads/main' };
function results(overrides = {}) {
  return Object.fromEntries(dependencies.map(job => [job, { result: overrides[job] ?? 'success' }]));
}
test('all required checks must succeed before a main deployment', () => {
  assert.equal(allowed(results(), github, () => true, () => false), true);
  for (const job of dependencies.filter(job => job !== 'mobile-android')) {
    for (const result of ['failure', 'cancelled', 'skipped']) {
      assert.equal(allowed(results({ [job]: result }), github, () => true, () => false), false, `${job} ${result} must block deployment`);
    }
  }
});
test('skipped optional Android is allowed; pull requests and cancellations never deploy', () => {
  assert.equal(allowed(results({ 'mobile-android': 'skipped' }), github, () => true, () => false), true);
  assert.equal(allowed(results(), { event_name: 'pull_request', ref: 'refs/pull/26/merge' }, () => true, () => false), false);
  assert.equal(allowed(results(), github, () => true, () => true), false);
});
test('a requested Android build must succeed before publishing any deployment', () => {
  const manual = { event_name: 'workflow_dispatch', ref: 'refs/heads/main' };
  for (const result of ['failure', 'cancelled']) {
    assert.equal(allowed(results({ 'mobile-android': result }), manual, () => true, () => false), false);
  }
  assert.equal(allowed(results(), manual, () => true, () => false), true);
});
test('Android publishing refuses each missing signing credential without printing values', () => {
  const guard = workflow.match(/      - name: Require production signing\n[\s\S]*?        run: \|\n([\s\S]*?)(?=      - )/);
  assert.ok(guard, 'Android publishing must check production signing');
  const script = guard[1].replace(/^          /gm, '');
  const fields = ['ANDROID_KEYSTORE_BASE64', 'ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD'];
  const fixture = 'synthetic-signing-value-never-log';
  const configured = Object.fromEntries(fields.map(field => [field, fixture]));
  for (const missing of fields) {
    const result = spawnSync('bash', ['-e', '-c', script], {
      encoding: 'utf8', env: { ...process.env, ...configured, [missing]: '' },
    });
    assert.equal(result.status, 1, `${missing} must stop APK publishing`);
    assert.ok(result.stdout.includes(missing));
    assert.equal((result.stdout + result.stderr).includes(fixture), false);
  }
  const result = spawnSync('bash', ['-e', '-c', script], {
    encoding: 'utf8', env: { ...process.env, ...configured },
  });
  assert.equal(result.status, 0);
  assert.equal((result.stdout + result.stderr).includes(fixture), false);
});
