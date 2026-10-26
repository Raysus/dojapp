import { readFileSync } from 'node:fs';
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
