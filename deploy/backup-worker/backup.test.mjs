import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import worker from './src/index.js';
// Cloudflare implements this extension; mirror it only in the Node test runtime.
if (!crypto.subtle.timingSafeEqual) Object.defineProperty(crypto.subtle, 'timingSafeEqual', { value: (a,b) => timingSafeEqual(a,b) });
const archive='archive-dojirapp-20261026T120000Z-aabbccdd';
function environment() {
 const files=new Map();
 return { files, UPLOAD_TOKEN:'fixture', BACKUPS:{
  async list({prefix}) { return {list_complete:true,keys:[...files].filter(([name])=>name.startsWith(prefix)).map(([name,file])=>({name,metadata:file.metadata}))}; },
  async put(name,body,options) { files.set(name,{body, ...options}); },
  async get(name) { const row=files.get(name); return row ? new Blob([row.body]).stream():null; },
 }};
}
function request(path, method='GET', body) { return new Request('https://fixture.invalid'+path,{method, headers:{Authorization:'Bearer fixture',...(body?{'Content-Length':String(body.length)}:{})},...(body?{body}:{})}); }
test('requires authorization for archive lists and objects',async()=>{
 const env=environment();assert.equal((await worker.fetch(new Request('https://fixture.invalid/archives'),env)).status,401);
});
test('keeps archive manifests separate from SQL backup listing and 90-day retention',async()=>{
 const env=environment();
 for(const name of [`${archive}.part-000.gpg`,`${archive}.manifest.json`])assert.equal((await worker.fetch(request('/archives/'+name,'PUT','encrypted-fixture'),env)).status,201);
 assert.equal((await worker.fetch(request('/backups/dojirapp-2026-10-26.sql.gz.gpg','PUT','sql-fixture'),env)).status,201);
 assert.deepEqual((await (await worker.fetch(request('/archives'),env)).json()).map(x=>x.name),[`${archive}.manifest.json`]);
 assert.deepEqual((await (await worker.fetch(request('/backups'),env)).json()).map(x=>x.name),['dojirapp-2026-10-26.sql.gz.gpg']);
 assert.equal(env.files.get(`${archive}.manifest.json`).expirationTtl,90*86400);
});
test('will not overwrite an existing archive part and returns the ciphertext',async()=>{
 const env=environment();const path='/archives/'+archive+'.part-000.gpg';
 assert.equal((await worker.fetch(request(path,'PUT','first'),env)).status,201);
 assert.equal((await worker.fetch(request(path,'PUT','second'),env)).status,409);
 assert.equal(await (await worker.fetch(request(path),env)).text(),'first');
});
test('rejects malformed paths, unsupported methods, empty or oversized payloads',async()=>{
 const env=environment();
 assert.equal((await worker.fetch(request('/archives/not-a-backup','PUT','x'),env)).status,404);
 assert.equal((await worker.fetch(request('/archives/'+archive+'.part-000.gpg','DELETE'),env)).status,405);
 assert.equal((await worker.fetch(request('/archives/'+archive+'.part-000.gpg','PUT'),env)).status,413);
 const req=new Request('https://fixture.invalid/archives/'+archive+'.part-000.gpg',{method:'PUT',headers:{Authorization:'Bearer fixture','Content-Length':String(26*1024*1024)},body:'x'});
 assert.equal((await worker.fetch(req,env)).status,413);
});
