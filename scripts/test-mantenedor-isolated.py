#!/usr/bin/env python3
"""Run on the VPS using existing API/gateway images; never attaches production networks or volumes."""
from pathlib import Path
import os, subprocess, time, uuid, json, sys
root = Path(sys.argv[1] if len(sys.argv) > 1 else '/opt/dozai').resolve()
prefix = 'mantenedor-qa-' + uuid.uuid4().hex[:10]
network, database, api, gateway, audit = [prefix + suffix for suffix in ['-net', '-db', '-api', '-gateway', '-audit']]
assert all(name.startswith('mantenedor-qa-') for name in [network,database,api,gateway,audit])
api_image = subprocess.check_output(['docker','image','inspect',os.environ.get('QA_API_IMAGE','dozai-dojirapp-api:latest'),'--format','{{.Id}}'],text=True).strip()
gateway_image = subprocess.check_output(['docker','image','inspect',os.environ.get('QA_GATEWAY_IMAGE','dozai-mantenedor-gateway:latest'),'--format','{{.Id}}'],text=True).strip()
def run(*args, capture=False):
    return subprocess.run(args, check=True, text=True, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE if capture else None).stdout
def wait(command, attempts=60):
    for attempt in range(attempts):
        if subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0: return
        time.sleep(2)
    raise RuntimeError('Disposable QA service did not become ready')
try:
    run('docker','network','create','--internal',network,capture=True)
    run('docker','volume','create',audit,capture=True)
    run('docker','run','-d','--name',database,'--network',network,'--network-alias','qa-db','--memory','256m','-e','POSTGRES_PASSWORD=disposable-test-only','-e','POSTGRES_DB=mantenedor_qa','postgres:16-alpine',capture=True)
    wait(['docker','exec',database,'pg_isready','-U','postgres','-d','mantenedor_qa'])
    env = {
      'NODE_ENV':'test','HOST':'0.0.0.0','PORT':'3000',
      'DATABASE_URL':'postgresql://postgres:disposable-test-only@qa-db:5432/mantenedor_qa',
      'JWT_SECRET':'disposable-qa-jwt-secret-never-use-in-production-123456',
      'MFA_ENCRYPTION_KEY':'BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=',
      'RUN_SEED':'false','CORS_ORIGIN':'https://qa.invalid','PRIVACY_RETENTION_INTERVAL_HOURS':'0',
      'RESEND_API_KEY':'','MP_ACCESS_TOKEN':'','MP_CLIENT_SECRET':'','REDIS_URL':'',
    }
    args=['docker','run','-d','--name',api,'--network',network,'--network-alias','qa-api','--memory','512m']
    for key,value in env.items():args+=['-e',key+'='+value]
    run(*args,api_image,capture=True)
    wait(['docker','exec',api,'node','-e',"fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"])
    bootstrap="const{PrismaClient}=require('@prisma/client');const bcrypt=require('bcrypt');const db=new PrismaClient();(async()=>{await db.user.create({data:{name:'QA Admin',email:'maintainer-admin@qa.invalid',role:'ADMIN',password:await bcrypt.hash('Disposable-QA-only-NotARealAccount-3615',10),emailVerifiedAt:new Date()}});await db.$disconnect()})().catch(()=>process.exit(1))"
    run('docker','exec',api,'node','-e',bootstrap,capture=True)
    registry_data="const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();(async()=>{const a=await db.user.findFirst();await db.user.createMany({data:[...Array.from({length:225},(_,i)=>({name:'Bulk QA '+i,email:'bulk'+i+'@qa.invalid',role:'STUDENT',password:a.password})),{name:'Demo QA',email:'demo.qa@dojirapp.cl',role:'STUDENT',password:a.password},{name:'Public Demo QA',email:'qa@demo.dojirapp.cl',role:'STUDENT',password:a.password}]});await db.$disconnect()})().catch(()=>process.exit(1))"
    run('docker','exec',api,'node','-e',registry_data,capture=True)
    command="import {createGateway} from './server.mjs';createGateway({origin:'https://qa.invalid',apiOrigin:'http://qa-api:3000'}).listen(3010,'0.0.0.0')"
    run('docker','run','-d','--name',gateway,'--network',network,'--memory','128m','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges:true','-e','SSO_INTERNAL_SECRET=disposable-qa-internal-secret-1234567890','-e','QA_DISPOSABLE=yes','-e','QA_API_ORIGIN=http://qa-api:3000','--mount','type=volume,src='+audit+',dst=/data','--mount','type=bind,src='+str(root/'mantenedor-gateway/test-writes.mjs')+',dst=/qa/test-writes.mjs,readonly',gateway_image,'node','--input-type=module','-e',command,capture=True)
    ready=['docker','exec',gateway,'node','-e',"fetch('http://127.0.0.1:3010/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
    wait(ready)
    run('docker','exec',gateway,'node','/qa/test-writes.mjs')
    run('docker','restart',gateway,capture=True)
    wait(ready)
    run('docker','exec','-e','QA_PHASE=verify-persistence',gateway,'node','/qa/test-writes.mjs')
    print(json.dumps({'result':'PASS','network':'isolated internal Docker network','production_data':'not connected','audit_restart':'verified'}),flush=True)
except Exception:
    for container in [api,gateway]:
      subprocess.run(['docker','logs','--tail','15',container],stdin=subprocess.DEVNULL)
    raise
finally:
    for container in [gateway,api,database]:subprocess.run(['docker','rm','-fv',container],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    subprocess.run(['docker','volume','rm',audit],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    subprocess.run(['docker','network','rm',network],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    print('Disposable QA containers, database volume, audit volume and network removed.',flush=True)
