import {test} from 'node:test'
import assert from 'node:assert/strict'
import worker,{probe,run,checkBackups} from './src/index.js'

const HOUR=3600000, start=Date.parse('2026-10-24T12:00:00Z')
function fixture(){
 const values=new Map(), mails=[];let time=start, failed=false, mailStatus=200
 const env={ALERT_TO:'operator@example.invalid',MAIL_FROM:'qa@example.invalid',RESEND_API_KEY:'test-only',STATE:{get:async(k,type)=>values.has(k)?(type==='json'?JSON.parse(values.get(k)):values.get(k)):null,put:async(k,v)=>values.set(k,v)}}
 const request=async(url,init)=>{
  if(url==='https://api.resend.com/emails'){mails.push(JSON.parse(init.body));return new Response('private provider response',{status:mailStatus})}
  if(failed&&url.includes('/api/health'))return Response.json({status:'broken',secret:'must-not-store'})
  if(url.endsWith('/api/health'))return Response.json({status:'ok'})
  if(url.endsWith('/api/news'))return Response.json([])
  return new Response('<html><div id="root"></div></html>')
 }
 return {env,values,mails,request,options:{clock:()=>time,request,pause:async()=>{}},advance:ms=>{time+=ms},fail:v=>{failed=v},mailStatus:v=>{mailStatus=v},state:()=>JSON.parse(values.get('state'))}
}
test('healthy cron records a heartbeat without sending mail',async()=>{
 const f=fixture();await run(f.env,f.options);assert.equal(f.state().lastRunAt,new Date(start).toISOString());assert.deepEqual(f.state().down,{});assert.equal(f.mails.length,0)
})
test('transient errors are retried; two failed cycles confirm an incident',async()=>{
 const f=fixture();f.fail(true);await run(f.env,f.options);assert.equal(f.mails.length,0);assert.equal(f.state().fails['Dojirapp (API)'].count,1)
 f.advance(300000);await run(f.env,f.options);assert.equal(f.mails.length,1);assert.match(f.mails[0].subject,/Caído/);assert.ok(f.state().down['Dojirapp (API)']);assert.doesNotMatch(JSON.stringify(f.state()),/must-not-store/)
})
test('a single failed request followed by success does not count as a failed cycle',async()=>{
 const f=fixture();let first=true;const request=async(url,init)=>{if(url.endsWith('/api/health')&&first){first=false;throw Error('private token')}return f.request(url,init)}
 await run(f.env,{...f.options,request});assert.deepEqual(f.state().fails,{});assert.equal(f.mails.length,0)
})
test('reminders wait one hour and recovery is sent once',async()=>{
 const f=fixture();f.fail(true);await run(f.env,f.options);await run(f.env,f.options);f.advance(HOUR-1);await run(f.env,f.options);assert.equal(f.mails.length,1)
 f.advance(1);await run(f.env,f.options);assert.match(f.mails[1].subject,/Sigue caído/)
 f.fail(false);await run(f.env,f.options);assert.match(f.mails[2].subject,/Restablecido/);await run(f.env,f.options);assert.equal(f.mails.length,3)
})
test('failed alert delivery is not acknowledged and is retried next cycle',async()=>{
 const f=fixture();f.fail(true);await run(f.env,f.options);f.mailStatus(503)
 await assert.rejects(run(f.env,f.options),/HTTP 503/);assert.equal(f.state().lastAlert,null);assert.deepEqual(f.state().down,{})
 f.mailStatus(200);await run(f.env,f.options);assert.equal(f.mails.length,2);assert.ok(f.state().lastAlert)
 f.fail(false);f.mailStatus(429);await assert.rejects(run(f.env,f.options),/HTTP 429/);assert.ok(f.state().down['Dojirapp (API)'])
 f.mailStatus(200);await run(f.env,f.options);assert.deepEqual(f.state().down,{})
})
test('probes validate JSON shape and never retain network errors or bodies',async()=>{
 assert.equal(await probe({kind:'health',url:'https://qa.invalid'},async(_url,init)=>{assert.equal(init.redirect,'manual');return Response.redirect('https://outside.invalid',302)}),'HTTP 302')
 for(const [kind,body] of [['health','{"note":"ok"}'],['health','not JSON'],['news','{"items":[]}'],['html','<html>challenge</html>']])assert.equal(await probe({kind,url:'https://qa.invalid'},async()=>new Response(body)),'respuesta inesperada')
 assert.equal(await probe({kind:'health',url:'https://qa.invalid'},async()=>new Response('',{status:503})),'HTTP 503')
 assert.equal(await probe({kind:'health',url:'https://qa.invalid'},async()=>{throw new DOMException('secret','TimeoutError')}),'sin respuesta en 20 s')
 assert.equal(await probe({kind:'health',url:'https://qa.invalid'},async()=>{throw Error('private credential')}),'error de conexión')
})
test('a recent backup on a later KV page prevents a false alert',async()=>{
 const f=fixture();const calls=[];f.env.BACKUPS={list:async options=>{calls.push(options);return options.cursor?{keys:[{name:'dojirapp-2026-10-23.sql.gz.gpg'}],list_complete:true}:{keys:[{name:'dojirapp-invalid'}],list_complete:false,cursor:'second'}}}
 await checkBackups(f.env,f.options);assert.equal(calls.length,2);assert.equal(f.mails.length,0)
})
test('missing backups alert at most daily; failed delivery is retried',async()=>{
 const f=fixture();f.env.BACKUPS={list:async()=>({keys:[],list_complete:true})};f.mailStatus(500)
 await assert.rejects(checkBackups(f.env,f.options),/HTTP 500/);assert.equal(f.values.has('backupAlert'),false)
 f.mailStatus(200);await checkBackups(f.env,f.options);await checkBackups(f.env,f.options);assert.equal(f.mails.length,2)
 f.advance(24*HOUR);await checkBackups(f.env,f.options);assert.equal(f.mails.length,3)
})
test('recent uploads of stale, future or malformed snapshots do not mask a missed backup',async()=>{
 for(const day of ['2026-10-22','2026-10-25','2026-09-31']){
  const f=fixture();f.env.BACKUPS={list:async()=>({keys:[{name:`dojirapp-${day}.sql.gz.gpg`,metadata:{uploadedAt:new Date(start).toISOString()}}],list_complete:true})};await checkBackups(f.env,f.options);assert.equal(f.mails.length,1)
 }
})
test('the morning grace period follows Chilean time in both UTC offsets',async()=>{
 for(const [before, day] of [['2026-10-24T12:00:00Z','2026-10-23'],['2026-07-24T13:00:00Z','2026-07-23']]){
  const f=fixture();f.advance(Date.parse(before)-start);f.env.BACKUPS={list:async()=>({keys:[{name:`dojirapp-${day}.sql.gz.gpg`}],list_complete:true})}
  await checkBackups(f.env,f.options);assert.equal(f.mails.length,0)
  f.advance(HOUR);await checkBackups(f.env,f.options);assert.equal(f.mails.length,1)
 }
})
test('invalid pagination fails without inventing a missing backup',async()=>{
 const f=fixture();f.env.BACKUPS={list:async()=>({keys:[],list_complete:false,cursor:'same'})};await assert.rejects(checkBackups(f.env,f.options),/Paginación/);assert.equal(f.mails.length,0)
})
test('backup checks only run in the hourly slot and scheduled jobs use waitUntil',async()=>{
 const f=fixture();f.advance(6*60000);f.env.BACKUPS={list:async()=>assert.fail('Outside backup slot')};await checkBackups(f.env,f.options)
 let pending;const env={STATE:{get:async()=>null,put:async()=>{}}};const original=globalThis.fetch
 globalThis.fetch=f.request
 try{await worker.scheduled({},env,{waitUntil:value=>{pending=value}});await pending;assert.ok(pending)}finally{globalThis.fetch=original}
})
