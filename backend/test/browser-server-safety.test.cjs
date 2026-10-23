const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
for (const database of ['', 'postgresql://user:pw@localhost/production', 'postgresql://user:pw@db.example.test/dojirapp_browser_qa']) {
  test(`refuses to migrate an unsafe browser-test database: ${database || 'missing URL'}`, () => {
    const result = spawnSync(process.execPath, [path.join(__dirname, 'browser-server.cjs')], {
      env: { ...process.env, DATABASE_URL: database }, encoding: 'utf8', timeout: 5000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /requires the disposable local dojirapp_browser_qa/);
    assert.doesNotMatch(result.stdout, /Applying migration/);
  });
}
