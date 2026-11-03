import {expect,test,type Page} from '@playwright/test';
const dojo='10000000-0000-4000-8000-000000000001';
async function setup(page:Page,permissions:Record<string,boolean>){
 const token=`e30.${Buffer.from(JSON.stringify({sub:'delegated-test',role:'GUARDIAN',email:'delegate@example.test',type:'access',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')}.test`;
 await page.addInitScript(t=>localStorage.setItem('token',t),token);
 await page.route('http://127.0.0.1:4173/api/**',async route=>{
  const path=new URL(route.request().url()).pathname.replace(/^\/api/,'');let json:unknown;
  if(path==='/users/me')json={id:'delegated-test',role:'GUARDIAN',name:'Delegado',email:'delegate@example.test',emailVerified:true,mustChangePassword:false};
  else if(path==='/authorization/directory')json=[{id:dojo,name:'Escuela autorizada'}];
  else if(path.endsWith('/checks'))json={permissions};
  else if(path.endsWith('/management/finance'))json={items:[{id:'entry',title:'Cuota mensual',amountCents:15000,currency:'CLP',status:'PENDING'}],next:null};
  else if(path.endsWith('/management/documents'))json={items:[{id:'doc',studentId:'student',name:'Documento privado.pdf',status:'PENDING',student:{name:'Alumno autorizado'}}],next:null};
  else {await route.fulfill({status:404,json:{message:'Optional fixture unavailable'}});return}
  await route.fulfill({json});
 });
 await page.goto('/gestion-delegada');await expect(page.locator('.mobileTopBar-title')).toHaveText('Gestión delegada');
 const consent=page.getByRole('button',{name:'Entendido',exact:true});if(await consent.isVisible())await consent.click();
 await page.getByRole('combobox',{name:'Escuela',exact:true}).selectOption(dojo);
}
test.use({viewport:{width:390,height:844}});
test('delegated finance shows only authorized modules and fits mobile',async({page})=>{
 await setup(page,{'dojo.directory.read':true,'finance.read':true});
 const options=page.getByRole('combobox',{name:'Módulo',exact:true}).locator('option');await expect(options).toHaveCount(2);
 await page.getByRole('combobox',{name:'Módulo',exact:true}).selectOption('finance');await expect(page.getByRole('heading',{name:'Cuota mensual'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Agregar instructor'})).toHaveCount(0);await expect(page.getByRole('button',{name:'Descargar',exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('document metadata permission does not expose download or review controls',async({page})=>{
 await setup(page,{'dojo.directory.read':true,'documents.read':true});await page.getByRole('combobox',{name:'Módulo',exact:true}).selectOption('documents');await expect(page.getByText('Documento privado.pdf')).toBeVisible();
 await expect(page.getByRole('button',{name:'Descargar',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Aceptar',exact:true})).toHaveCount(0);
});
