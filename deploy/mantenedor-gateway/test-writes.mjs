/** Real HTTP + PostgreSQL integration, only in the dedicated disposable Docker network. */
import assert from 'node:assert/strict'
import {randomUUID,createHmac} from 'node:crypto'
const api = process.env.QA_API_ORIGIN
const gateway = 'http://127.0.0.1:3010'
if (process.env.QA_DISPOSABLE !== 'yes' || api !== 'http://qa-api:3000') throw Error('Requires isolated disposable QA containers')
const email = 'maintainer-admin@qa.invalid', password = 'Disposable-QA-only-NotARealAccount-3615'
let cookie, checks = 0
async function request(path, { method = 'GET', body, expected = 200, direct = false, origin = 'https://qa.invalid', authenticated = true, bearer } = {}) {
  const response = await fetch((direct ? api : gateway) + path, {
    method, headers: { Origin: origin, ...(bearer ? {Authorization:'Bearer '+bearer} : {}), ...(authenticated && cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, redirect: 'manual', signal: AbortSignal.timeout(20000),
  })
  const data = await response.json().catch(() => null)
  assert.equal(response.status, expected, `${method} ${path}: expected ${expected}; got ${response.status}; ${JSON.stringify(data)}`)
  checks++
  return { data, response }
}
async function login() {
  const { response } = await request('/session/login', { method: 'POST', body: { email, password } })
  cookie = response.headers.get('set-cookie').split(';')[0]
  assert.match(response.headers.get('set-cookie'), /HttpOnly/)
}
let approverToken;
async function approve(grant,expected=201){
 if(!approverToken)approverToken=(await request('/auth/login',{direct:true,method:'POST',body:{email:'approver@qa.invalid',password}})).data.access_token;
 return request('/admin/access/grants/'+grant.id+'/approve',{direct:true,bearer:approverToken,method:'POST',expected,body:{reason:'QA independent second approval'}});
}
await login()
if (process.env.QA_PHASE === 'academic-exam') {
 const f=JSON.parse(process.env.QA_ACADEMIC_FIXTURE)
 const grant=(await request('/api/admin/access/grants',{method:'POST',expected:201,body:{userId:f.actor,profile:'DIRECTOR',organizationId:f.org,permissions:['dojo.directory.read','exam.board.read','exam.result.write'],reason:'QA scoped exam confirmation'}})).data
 await approve(grant);
 const token=(await request('/auth/login',{direct:true,method:'POST',body:{email:f.email,password}})).data.access_token
 const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),p=Buffer.from(JSON.stringify({sub:f.actor,email:f.email,role:'ADMIN',type:'access',exp:Math.floor(Date.now()/1000)+300})).toString('base64url');
 const staleAdmin=h+'.'+p+'.'+createHmac('sha256','disposable-qa-jwt-secret-never-use-in-production-123456').update(h+'.'+p).digest('base64url');
 await request('/admin/access/catalog',{direct:true,bearer:staleAdmin,expected:403})
 const board=(await request('/authorization/dojos/'+f.dojo+'/exam-board',{direct:true,bearer:token})).data
 assert.equal(board.pending[0].id,f.call);assert.doesNotMatch(JSON.stringify(board),/PRIVATE-MANAGEMENT-NOTE|@qa.invalid/)
 await request('/authorization/dojos/'+f.other+'/exam-board',{direct:true,bearer:token,expected:403})
 await request('/dojos/'+f.dojo+'/payments/finance',{direct:true,bearer:token,expected:403})
 const body={result:'DEFERRED',callId:f.call,expectedUpdatedAt:f.updatedAt,requestId:randomUUID()}
 const result=(await request('/authorization/dojos/'+f.dojo+'/students/'+f.student+'/exam-result',{direct:true,bearer:token,method:'POST',body,expected:201})).data
 assert.equal(result.status,'DEFERRED');assert.equal(result.resolvedById,f.actor);assert.doesNotMatch(JSON.stringify(result),/PRIVATE-MANAGEMENT-NOTE|@qa.invalid/)
 await request('/authorization/dojos/'+f.dojo+'/students/'+f.student+'/exam-result',{direct:true,bearer:token,method:'POST',body,expected:201})
 const record=(await request('/api/admin/registry/users/'+f.actor)).data;assert.equal(record.dojoMemberships.length,0)
 await request('/api/admin/access/grants/'+grant.id+'/revoke',{method:'PATCH',body:{}})
 await request('/authorization/dojos/'+f.dojo+'/students/'+f.student+'/exam-result',{direct:true,bearer:token,method:'POST',body,expected:403})
 const events=(await request('/api/admin/access/audit')).data.items
 assert.equal(events.filter(e=>e.action==='exam.resolved'&&e.entityId===f.call).length,1)
 console.log(JSON.stringify({phase:'academic-exam',checks,result:'PASS',managementAccess:'denied',crossOrganization:'denied',idempotency:'verified',privateFields:'excluded'}));process.exit(0)
}
if(process.env.QA_PHASE==='advanced-access'){
 const f=JSON.parse(process.env.QA_ADVANCED_FIXTURE),token=(await request('/auth/login',{direct:true,method:'POST',body:{email:f.email,password}})).data.access_token;
 const actor=(path,expected=200,method='GET',body)=>request('/authorization/dojos/'+f.dojo+path,{direct:true,bearer:token,expected,method,body});
 const create=async(permissions,extra={})=>(await request('/api/admin/access/grants',{method:'POST',expected:201,body:{userId:f.actor,profile:'CUSTOM',dojoId:f.dojo,permissions,reason:'QA granular access',...extra}})).data;
 const pendingGrants=async()=>(await request('/api/admin/access/grants?pending=1')).data;
 const pendingCount=async()=>(await request('/api/admin/registry/summary')).data.pendingApprovals;
 const initialPending=await pendingCount();
 const finance=await create(['dojo.directory.read','finance.read']);assert.equal(finance.approvalStatus,'PENDING');
 assert.ok((await pendingGrants()).some(grant=>grant.id===finance.id));
 assert.equal(await pendingCount(),initialPending+1);
 await actor('/management/finance?month=2026-10',403);
 await request('/api/admin/access/grants/'+finance.id+'/approve',{method:'POST',expected:403,body:{reason:'Self approval rejected'}});
 await approve(finance);const ledger=(await actor('/management/finance?month=2026-10')).data;assert.equal(ledger.items[0].amountCents,12345);assert.doesNotMatch(JSON.stringify(ledger),/password|token|PRIVATE-MANAGEMENT-NOTE/);
 assert.ok(!(await pendingGrants()).some(grant=>grant.id===finance.id));
 assert.equal(await pendingCount(),initialPending);
 await actor('/management/documents',403);await actor('/management/users',403);
 await request('/authorization/dojos/'+f.other+'/management/finance?month=2026-10',{direct:true,bearer:token,expected:403});
 await request('/api/admin/access/grants/'+finance.id+'/revoke',{method:'PATCH',body:{}});await actor('/management/finance?month=2026-10',403);
 const docs=await create(['dojo.directory.read','documents.read','documents.download','documents.review']);await approve(docs);
 const files=(await actor('/management/documents')).data;assert.equal(files.items[0].id,f.document);assert.doesNotMatch(JSON.stringify(files),/bytes|password|reviewNote/);
 const file=await actor('/management/students/'+f.student+'/documents/'+f.document+'/download');assert.match(file.response.headers.get('content-type'),/application\/pdf/);
 const review={status:'REUPLOAD',note:'Corregir documento QA',expectedUpdatedAt:f.documentVersion};await actor('/management/students/'+f.student+'/documents/'+f.document+'/review',201,'POST',review);await actor('/management/students/'+f.student+'/documents/'+f.document+'/review',409,'POST',review);
 await request('/api/admin/access/grants/'+docs.id+'/revoke',{method:'PATCH',body:{}});await actor('/management/documents',403);
 const team=await create(['dojo.directory.read','users.read','team.read','team.write']);await approve(team);
 assert.ok((await actor('/management/users')).data.items.some(x=>x.user.id===f.student));
 await actor('/management/team/add',201,'POST',{email:f.teacher});assert.ok((await actor('/management/team')).data.some(x=>x.user.email===f.teacher));
 await actor('/management/team/remove',201,'POST',{email:f.teacher});assert.equal((await actor('/management/team')).data.length,0);
 await request('/api/admin/access/grants/'+team.id+'/revoke',{method:'PATCH',body:{}});await actor('/management/team',403);
 const limited=await create(['dojo.directory.read','exam.board.read','exam.result.write'],{examCallId:f.calls[0].id,expiresAt:new Date(Date.now()+3600000).toISOString()});await approve(limited);
 const board=(await actor('/exam-board')).data;assert.equal(board.pending.length,1);assert.equal(board.pending[0].id,f.calls[0].id);assert.equal(board.pending[0].canResolve,true);
 const result=i=>({result:'DEFERRED',callId:f.calls[i].id,expectedUpdatedAt:f.calls[i].updatedAt,requestId:randomUUID()});
 await actor('/students/'+f.calls[1].student+'/exam-result',403,'POST',result(1));await actor('/students/'+f.calls[0].student+'/exam-result',201,'POST',result(0));
 await request('/api/admin/access/grants/'+limited.id+'/revoke',{method:'PATCH',body:{}});
 const rejected=await create(['dojo.directory.read','finance.read']);await request('/api/admin/access/grants/'+rejected.id+'/reject',{method:'POST',expected:201,body:{reason:'QA rejected request'}});await approve(rejected,409);
 for(let i=0;i<6;i++)await actor('/management/finance?month=2026-10',403);
 let alerts=[];for(let i=0;i<30;i++){alerts=(await request('/api/admin/access/alerts')).data;if(alerts.some(a=>a.actorId===f.actor&&a.count>=5))break;await new Promise(r=>setTimeout(r,100))}
 const alert=alerts.find(a=>a.actorId===f.actor&&a.count>=5);assert.ok(alert);await request('/api/admin/access/alerts/'+alert.id+'/acknowledge',{method:'POST',expected:201,body:{}});
 const audit=(await request('/api/admin/access/audit')).data.items;assert.ok(audit.some(a=>a.source==='HTTP'&&a.action.includes('management')));assert.ok(audit.some(a=>a.action==='permission.approved'));
 assert.doesNotMatch(JSON.stringify(audit),/Disposable-QA|Bearer |password|Corregir documento QA/);
 console.log(JSON.stringify({phase:'advanced-access',checks,result:'PASS',dualApproval:true,examScope:true,managementIsolation:true,denialAlerts:true,httpJournal:true}));process.exit(0)
}
if (process.env.QA_PHASE === 'verify-persistence') {
  const { data } = await request('/api/admin/history?resource=Usuarios')
  assert.ok(data.items.some(row => row.action === 'Eliminar' && row.outcome === 'SUCCESS'), 'History must survive a gateway restart')
  const ticket = await request('/api/admin/operations/tickets?q=QA%20persistent')
  assert.equal(ticket.data.items[0].status, 'RESOLVED', 'Operational records survive gateway restart')
  console.log(JSON.stringify({ phase: 'persistence', checks, persistentEvents: data.items.length }))
  process.exit(0)
}
await request('/api/admin/history', { authenticated: false, expected: 401 })
await request('/api/admin/styles', { method: 'POST', body: { name: 'Rejected-CSRF' }, origin: 'https://attacker.invalid', expected: 403 })
const call = async (path, method, body, expected = 200) => (await request('/api' + path, { method, body, expected })).data
for (const path of ['/admin/meta', '/admin/users', '/admin/dojos', '/admin/styles', '/admin/organizations', '/admin/billing/plans', '/admin/billing/inquiries', '/privacy/requests']) await call(path)
const registry = await call('/admin/registry/users?page=12&pageSize=20')
assert.ok(registry.total >= 225 && registry.items.length > 0)
assert.ok(registry.items.every(u => !u.email.endsWith('@demo.dojirapp.cl') && !u.email.startsWith('demo.')))
assert.equal((await call('/admin/registry/users?q=demo.qa')).total, 0)
assert.equal((await call('/admin/registry/users?q=bulk224')).total, 1)
await call('/admin/registry/users?page=-1', 'GET', undefined, 400)
await call('/admin/registry/users?pageSize=10000', 'GET', undefined, 400)
const firstRecord = (await call('/admin/registry/users?q=bulk0%40qa.invalid')).items[0]
assert.equal(firstRecord.email,'bulk0@qa.invalid')
const record = await call('/admin/registry/users/' + firstRecord.id)
assert.equal(record.id, firstRecord.id)
assert.equal(typeof record.mfaEnabled, 'boolean')
assert.doesNotMatch(JSON.stringify(record), /password|mfaSecret|tokenHash/)
await call('/admin/registry/summary')
await call('/errors')
await call('/admin/payment-commissions?month=2026-10')
const ticket = await call('/admin/operations/tickets', 'POST', { title: 'QA persistent incident', kind: 'INCIDENT', priority: 'HIGH', owner: 'QA Operator', dueAt: '2026-10-01T10:00:00Z' })
await call('/admin/operations/tickets/' + ticket.id, 'PATCH', { status: 'RESOLVED' }, 400)
await call('/admin/operations/tickets/' + ticket.id, 'PATCH', { status: 'RESOLVED', note: 'Revisión aislada completada' })
await call('/admin/operations/annotations/error:' + firstRecord.id, 'PATCH', { owner: 'QA', note: 'Dato sintético' })
await call('/admin/operations/annotations')
await call('/admin/operations/monitor')
await call('/admin/operations/summary')
await call('/admin/operations/sessions')
await call('/admin/operations/telemetry')
await call('/admin/operations/exports', 'POST', { kind: 'users', rows: 20 })
const style = await call('/admin/styles', 'POST', { name: 'QA Karate', description: 'Disposable test data' }, 201)
await call('/admin/styles/' + style.id, 'PATCH', { name: 'QA Karate Updated' })
await call('/admin/styles', 'POST', { name: 'QA Karate Updated' }, 400)
const grade = await call('/admin/grades', 'POST', { styleId: style.id, name: 'QA Initial', order: 1 }, 201)
await call('/admin/grades/' + grade.id, 'PATCH', { name: 'QA White', order: 1 })
const grades = await call('/admin/styles/' + style.id + '/grades')
assert.ok(grades.some(item => item.id === grade.id && item.name === 'QA White'))
const org = await call('/admin/organizations', 'POST', { name: 'QA Organization', slug: 'qa-organization' }, 201)
await call('/admin/organizations/' + org.id, 'PATCH', { name: 'QA Organization Updated' })
const dojo = await call('/admin/dojos', 'POST', { name: 'QA Dojo', styleId: style.id }, 201)
await call('/admin/dojos/' + dojo.id, 'PATCH', { name: 'QA Dojo Updated', organizationId: org.id })
const schools = await call('/admin/dojos')
assert.ok(schools.some(item => item.id === dojo.id && item.organization?.id === org.id))
const user = await call('/admin/users', 'POST', { name: 'QA Student', email: 'student@qa.invalid', password: 'Disposable-QA-only-Student-4916', role: 'STUDENT' }, 201)
await call('/admin/users/' + user.id, 'PATCH', { name: 'QA Student Updated', role: 'STUDENT' })
await call('/admin/users/' + user.id + '/assign', 'POST', { dojoId: dojo.id, dojoRole: 'STUDENT', gradeId: grade.id }, 201)
const people = await call('/admin/users')
assert.ok(people.find(item => item.id === user.id).dojoMemberships.some(item => item.dojoId === dojo.id))
const academicLogin = await request('/auth/login', {direct:true,method:'POST',body:{email:firstRecord.email,password}})
const academicToken = academicLogin.data.access_token
assert.ok(academicToken)
const academic = (path, expected=200, method='GET', body) => request(path,{direct:true,bearer:academicToken,expected,method,body})
const otherOrg = await call('/admin/organizations','POST',{name:'QA Other Organization',slug:'qa-other-organization'},201)
const otherDojo = await call('/admin/dojos','POST',{name:'QA Other Dojo',styleId:style.id},201)
await call('/admin/dojos/'+otherDojo.id,'PATCH',{organizationId:otherOrg.id})
const observer = await call('/admin/access/grants','POST',{userId:firstRecord.id,profile:'OBSERVER',organizationId:org.id,permissions:['dojo.directory.read','exam.board.read'],reason:'QA isolated observer'},201)
const ownFunctions = (await academic('/school-functions/mine')).data
assert.equal(ownFunctions.academicAssignments,1);assert.equal(ownFunctions.requiresAgreement,true)
await academic('/authorization/dojos/'+dojo.id+'/exam-board',403)
await academic('/users/me/processor-agreement',201,'POST',{})
assert.equal((await academic('/school-functions/mine')).data.requiresAgreement,false)
const directory = (await academic('/authorization/directory')).data
assert.ok(directory.some(d=>d.id===dojo.id));assert.ok(!directory.some(d=>d.id===otherDojo.id))
await academic('/authorization/dojos/'+dojo.id+'/exam-board')
await academic('/authorization/dojos/'+otherDojo.id+'/exam-board',403)
await academic('/dojos/'+dojo.id+'/students',403)
await academic('/dojos/'+dojo.id+'/payments/finance',403)
const resultBody={result:'DEFERRED',callId:randomUUID(),requestId:randomUUID(),expectedUpdatedAt:new Date().toISOString()}
await academic('/authorization/dojos/'+dojo.id+'/students/'+user.id+'/exam-result',403,'POST',resultBody)
await call('/admin/access/grants/'+observer.id+'/revoke','PATCH',{})
await academic('/authorization/dojos/'+dojo.id+'/exam-board',403)
const examiner=await call('/admin/access/grants','POST',{userId:firstRecord.id,profile:'EXAMINER',dojoId:dojo.id,permissions:['dojo.directory.read','exam.board.read','exam.result.write'],expiresAt:new Date(Date.now()+3600000).toISOString(),reason:'QA isolated examiner'},201)
assert.equal((await academic('/authorization/dojos/'+dojo.id+'/checks')).data.permissions['exam.result.write'],false)
await approve(examiner)
assert.equal((await academic('/authorization/dojos/'+dojo.id+'/checks')).data.permissions['exam.result.write'],true)
await academic('/authorization/dojos/'+dojo.id+'/students/'+user.id+'/exam-result',409,'POST',resultBody)
await academic('/dojos/'+dojo.id+'/payments/finance',403)
await call('/admin/access/grants/'+examiner.id+'/revoke','PATCH',{})
await academic('/authorization/dojos/'+dojo.id+'/exam-board',403)
await call('/admin/access/grants','POST',{userId:firstRecord.id,profile:'DIRECTOR',organizationId:org.id,permissions:['finance.write'],reason:'Invalid permissions QA'},400)
const accessHistory=await call('/admin/access/audit')
assert.ok(accessHistory.items.filter(e=>e.source==='Permisos').length>=4)
const plans = await call('/admin/billing/plans')
await call('/admin/billing/dojos/' + dojo.id, 'PATCH', { planId: plans.find(plan => plan.slug === 'escuela').id })
const subscriptions = await call('/admin/billing/dojos')
assert.equal(subscriptions.find(item => item.id === dojo.id).subscription.plan.slug, 'escuela')
const honbu = plans.find(plan => plan.slug === 'honbu')
assert.equal(honbu.priceEditable, true)
assert.equal(plans.find(plan => plan.slug === 'hajime').priceEditable, false)
await academic('/admin/billing/plans/honbu/price', 403, 'PATCH', { priceCents: 31900 })
await call('/admin/billing/plans/hajime/price', 'PATCH', { priceCents: 5000 }, 400)
await call('/admin/billing/plans/honbu/price', 'PATCH', { priceCents: 0 }, 400)
await call('/admin/billing/plans/honbu/price', 'PATCH', { priceCents: 31900 })
const publicPlans = (await request('/billing/plans', { direct: true })).data
assert.equal(publicPlans.find(plan => plan.slug === 'honbu').priceCents, 31900)
assert.equal(publicPlans.find(plan => plan.slug === 'honbu').maxActiveStudents, honbu.maxActiveStudents)
assert.equal((await call('/admin/billing/payment-fee')).feePercent, 0)
await call('/admin/billing/payment-fee', 'PATCH', { feeBasisPoints: 2000 }, 400)
await call('/admin/billing/payment-fee', 'PATCH', { feeBasisPoints: 125 })
assert.equal((await request('/billing/payment-fee', { direct: true })).data.feePercent, 1.25)
await call('/admin/billing/payment-fee', 'PATCH', { feeBasisPoints: 0 })
const privacy = (await request('/privacy/requests', { direct: true, method: 'POST', body: { name: 'QA Privacy', email: 'privacy@qa.invalid', kind: 'acceso' }, expected: 201 })).data
await call('/privacy/requests/' + privacy.id + '/resolve', 'PATCH', {})
const requests = await call('/privacy/requests')
assert.equal(requests.find(item => item.id === privacy.id).status, 'RESOLVED')
await call('/admin/users/' + user.id + '/dojos/' + dojo.id, 'DELETE')
await call('/admin/users/' + user.id, 'DELETE')
const detached = await call('/admin/styles', 'POST', { name: 'QA Temporary Style' }, 201)
const temporaryGrade = await call('/admin/grades', 'POST', { styleId: detached.id, name: 'QA Temporary Grade', order: 1 }, 201)
await call('/admin/grades/' + temporaryGrade.id, 'DELETE')
await call('/admin/styles/' + detached.id, 'DELETE')
await call('/admin/users', 'POST', { name: 'Invalid' }, 400)
const me = (await request('/users/me', { direct: true, authenticated: false, expected: 401 }))
assert.ok(me)
const { data: history } = await request('/api/admin/history')
assert.ok(history.items.length >= 20)
assert.ok(history.items.some(row => row.outcome === 'FAILED'))
assert.ok(history.items.some(row => row.resource === 'Privacidad' && row.outcome === 'SUCCESS'))
assert.ok(history.items.some(row => row.action === 'Editar precio' && row.outcome === 'SUCCESS'))
assert.ok(history.items.some(row => row.action === 'Editar comisión' && row.outcome === 'SUCCESS'))
assert.doesNotMatch(JSON.stringify(history), /Disposable-QA|access_token|refresh_token|password/)
assert.ok(history.items.every(row => row.actorEmail === email))
await request('/api/admin/history?before=invalid', { expected: 400 })
console.log(JSON.stringify({ phase: 'writes', checks, historyEvents: history.items.length, database: 'disposable-only', externalNetwork: 'disabled' }))
