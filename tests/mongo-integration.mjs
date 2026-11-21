import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
let repl;
if(process.env.MONGO_TEST_MEMORY_MODULE){const {MongoMemoryReplSet}=await import(pathToFileURL(process.env.MONGO_TEST_MEMORY_MODULE));repl=await MongoMemoryReplSet.create({replSet:{count:1},binary:{version:'7.0.24'}});process.env.MONGODB_URI=repl.getUri();}
assert.match(process.env.MONGODB_DB||'',/^autos_test_[a-z0-9_]+$/,'Usa una base NUEVA autos_test_...');
process.env.NODE_ENV='test';
if(process.env.U3_BROWSER_MODULE)process.env.PORT=process.env.TEST_PORT||'31987';
const {setup,col,client,db}=await import('../server/db.js');
let server;const results=[];
async function check(label,fn){try{await fn();results.push({id:'CP-'+String(results.length+1).padStart(2,'0'),case:label,status:'APROBADO'});console.log('OK',label);}catch(e){results.push({case:label,status:'FALLIDO',error:e.message});throw e;}}
try{
 await client.connect();assert.equal((await db.listCollections().toArray()).length,0,'La base debe estar vacía. No se borran bases existentes.');await setup();
 const {default:bcrypt}=await import('../server/node_modules/bcryptjs/index.js');
 const pass=randomBytes(24).toString('hex');
 const adminId=String((await col('users').insertOne({name:'Admin prueba',username:'admin',active:true,role:'ADMINISTRADOR',session_version:1,password_hash:await bcrypt.hash(pass,12)})).insertedId);
 const {app}=await import('../server/index.js');server=app.listen(process.env.U3_BROWSER_MODULE?Number(process.env.PORT):0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/api`;
 const req=async(path,body,cookie='',method)=>{const r=await fetch(base+path,{method:method||(body?'POST':'GET'),headers:{'Content-Type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 await check('Sin sesión no permite consultar celdas',async()=>assert.equal((await req('/spaces')).status,401));
 const admin=(await req('/login',{username:'admin',password:pass})).cookie;assert.ok(admin);
 let uid,op,tid,mtid,sid,vid,mid;
 await check('Crear operador',async()=>{const r=await req('/users',{name:'Operador prueba',username:'operador',role:'OPERADOR',password:pass},admin);assert.equal(r.status,201);uid=r.body.id;});
 await check('Usuario duplicado normalizado',async()=>assert.equal((await req('/users',{name:'Duplicado',username:'OPERADOR',role:'OPERADOR',password:pass},admin)).status,409));
 for(const [label,p] of [['corta','x'.repeat(11)],['larga','x'.repeat(73)],['multibyte','😀'.repeat(30)]])await check('Contraseña '+label+' rechazada',async()=>assert.equal((await req('/users',{name:'Prueba',username:'invalid',role:'OPERADOR',password:p},admin)).status,400));
 await check('Límite contraseña 12 caracteres aceptado',async()=>assert.equal((await req('/users',{name:'Límite',username:'limite12',role:'OPERADOR',password:randomBytes(6).toString('hex')},admin)).status,201));
 op=(await req('/login',{username:'operador',password:pass})).cookie;
 await check('Operador no administra usuarios',async()=>assert.equal((await req('/users',null,op)).status,403));
 await check('Operador no crea celdas',async()=>assert.equal((await req('/spaces',{code:'X',type_id:'0'.repeat(24)},op)).status,403));
 await check('Usuario inexistente devuelve 404',async()=>assert.equal((await req('/users/'+'f'.repeat(24),{name:'No existe'},admin,'PUT')).status,404));
 await check('No permite modificar cuenta propia',async()=>assert.equal((await req('/users/'+adminId,{active:false},admin,'PUT')).status,400));
 await check('Editar nombre y usuario revoca sesión',async()=>{assert.equal((await req('/users/'+uid,{name:'Operador editado',username:'operador2'},admin,'PUT')).status,200);assert.equal((await req('/spaces',null,op)).status,401);});
 op=(await req('/login',{username:'operador2',password:pass})).cookie;
 await check('Cambio de rol aplica y revoca sesión',async()=>{assert.equal((await req('/users/'+uid,{role:'ADMINISTRADOR'},admin,'PUT')).status,200);assert.equal((await req('/spaces',null,op)).status,401);const a=(await req('/login',{username:'operador2',password:pass})).cookie;assert.equal((await req('/users',null,a)).status,200);await req('/users/'+uid,{role:'OPERADOR'},admin,'PUT');});
 op=(await req('/login',{username:'operador2',password:pass})).cookie;
 tid=(await req('/types',{name:'Carro',monthly_rate:120000,hourly_rate:5000},admin)).body.id;mtid=(await req('/types',{name:'Moto',monthly_rate:63000,hourly_rate:2500},admin)).body.id;
 await check('Crear celda',async()=>{const r=await req('/spaces',{code:'C01',type_id:tid},admin);assert.equal(r.status,201);sid=r.body.id;});
 await check('Código duplicado normalizado',async()=>assert.equal((await req('/spaces',{code:'c01',type_id:tid},admin)).status,409));
 await check('Tipo inexistente rechazado',async()=>assert.equal((await req('/spaces',{code:'X01',type_id:'f'.repeat(24)},admin)).status,404));
 await check('Celda inexistente devuelve 404',async()=>assert.equal((await req('/spaces/'+'f'.repeat(24),{active:false},admin,'PUT')).status,404));
 await check('Editar código y tipo',async()=>{assert.equal((await req('/spaces/'+sid,{code:'C02',type_id:mtid},admin,'PUT')).status,200);const x=(await req('/spaces',null,op)).body.find(x=>x.id===sid);assert.equal(x.code,'C02');assert.equal(x.type_id,mtid);await req('/spaces/'+sid,{type_id:tid},admin,'PUT');});
 vid=(await req('/visitors',{plate:'AAA123',type_id:tid},op)).body.id;
 await check('Celda inactiva no admite entrada',async()=>{await req('/spaces/'+sid,{active:false},admin,'PUT');assert.equal((await req('/entries',{plate:'AAA123',space_id:sid,mode:'HORA'},op)).status,400);});
 await check('Celda incompatible no admite entrada',async()=>{await req('/spaces/'+sid,{active:true,type_id:mtid},admin,'PUT');assert.equal((await req('/entries',{plate:'AAA123',space_id:sid,mode:'HORA'},op)).status,400);await req('/spaces/'+sid,{type_id:tid},admin,'PUT');});
 await check('Entrada conserva operador y ocupa celda',async()=>{const r=await req('/entries',{plate:'AAA123',space_id:sid,mode:'HORA'},op);assert.equal(r.status,201);mid=r.body.id;assert.equal((await req('/movements/'+mid,null,op)).body.entry_by,uid);assert.equal((await req('/spaces',null,op)).body.find(x=>x.id===sid).state,'OCUPADA');});
 await check('No desactiva ni edita celda ocupada',async()=>{for(const body of [{active:false},{code:'OTRA'},{type_id:mtid}])assert.equal((await req('/spaces/'+sid,body,admin,'PUT')).status,409);});
 await check('Entrada duplicada rechazada',async()=>assert.equal((await req('/entries',{plate:'AAA123',space_id:sid,mode:'HORA'},op)).status,409));
 await check('Tarifa histórica preservada',async()=>{await req('/types/'+tid,{monthly_rate:120000,hourly_rate:9000},admin,'PUT');assert.equal((await req('/exit-check/AAA123',null,op)).body.amount,5000);});
 await check('Importe incorrecto no libera celda',async()=>assert.equal((await req('/exits',{plate:'AAA123',expected_amount:1,method:'EFECTIVO'},op)).status,409));
 await check('Tarjeta sin referencia rechazada',async()=>assert.equal((await req('/exits',{plate:'AAA123',expected_amount:5000,method:'TARJETA'},op)).status,400));
 await check('Salida libera celda y mantiene comprobante',async()=>{assert.equal((await req('/exits',{plate:'AAA123',expected_amount:5000,method:'EFECTIVO'},op)).status,200);assert.equal((await req('/spaces',null,op)).body.find(x=>x.id===sid).state,'DISPONIBLE');assert.equal((await req('/movements/'+mid,null,op)).body.amount,5000);});
 await check('Salida duplicada rechazada',async()=>assert.equal((await req('/exits',{plate:'AAA123'},op)).status,409));
 await req('/visitors',{plate:'BBB123',type_id:tid},op);
 await check('Concurrencia: una sola entrada por celda',async()=>{const rr=await Promise.all(['AAA123','BBB123'].map(plate=>req('/entries',{plate,space_id:sid,mode:'HORA'},op)));assert.deepEqual(rr.map(r=>r.status).sort(),[201,409]);});
 await check('Desactivar usuario bloquea login y sesión sin borrar historial',async()=>{await req('/users/'+uid,{active:false},admin,'PUT');assert.equal((await req('/spaces',null,op)).status,401);assert.equal((await req('/login',{username:'operador2',password:pass})).status,401);assert.equal((await req('/movements/'+mid,null,admin)).body.entry_by,uid);});
 await check('Cambio de contraseña revoca sesión',async()=>{await req('/users/'+uid,{active:true},admin,'PUT');op=(await req('/login',{username:'operador2',password:pass})).cookie;await req('/users/'+uid,{password:randomBytes(24).toString('hex')},admin,'PUT');assert.equal((await req('/spaces',null,op)).status,401);});
 const cid=(await req('/clients',{name:'Cliente ficticio',document:'DEMO1',phone:'000'},admin)).body.id;
 const mv=(await req('/vehicles',{plate:'MMM12D',client_id:cid,type_id:mtid},admin)).body.id;
 const ms=(await req('/spaces',{code:'M01',type_id:mtid},admin)).body.id;
 const {bogotaDate}=await import('../server/domain.js');const per=bogotaDate().slice(0,7);
 await check('Mensualidad impaga bloquea ingreso',async()=>{assert.equal((await req('/entry-check/MMM12D?mode=MENSUALIDAD',null,admin)).status,400);});
 const membership=(await req('/memberships',{vehicle_id:mv,period:per},admin)).body.id;
 await check('Mensualidad duplicada rechazada',async()=>assert.equal((await req('/memberships',{vehicle_id:mv,period:per},admin)).status,409));
 await check('Pago único, ingreso mensual y salida sin recobro',async()=>{assert.equal((await req('/payments',{membership_id:membership,method:'EFECTIVO'},admin)).status,201);assert.equal((await req('/payments',{membership_id:membership,method:'EFECTIVO'},admin)).status,409);assert.equal((await req('/entries',{plate:'MMM12D',space_id:ms,mode:'MENSUALIDAD'},admin)).status,201);assert.equal((await req('/exits',{plate:'MMM12D'},admin)).status,200);});
 const payment=(await req('/payments',null,admin)).body.find(p=>p.kind==='MENSUALIDAD');
 await check('Comprobante mensual: acceso autenticado y datos consistentes',async()=>{
   assert.equal((await req('/payments/'+payment.id+'/receipt')).status,401);
   const r=await req('/payments/'+payment.id+'/receipt',null,admin);
   assert.equal(r.status,200);assert.equal(r.body.amount,payment.amount);
   assert.equal(r.body.period,per);assert.equal(r.body.plate,'MMM12D');
   assert.equal(r.body.kind,'MENSUALIDAD');assert.equal(r.body.status,'REGISTRADO');
   assert.equal(r.body.password_hash,undefined);
 });
 await check('Comprobante mensual: inexistente y malformado',async()=>{
   assert.equal((await req('/payments/000000000000000000000000/receipt',null,admin)).status,404);
   assert.equal((await req('/payments/invalid/receipt',null,admin)).status,400);
 });
 await check('Anulación mensual exige administrador y motivo; comprobante conserva trazabilidad',async()=>{
   op=(await req('/login',{username:'operador',password:pass})).cookie;
   // Se crea una cuenta independiente porque las pruebas previas cambian la anterior.
   await req('/users',{name:'Cajero prueba',username:'cajero',password:pass,role:'OPERADOR'},admin);
   const cashier=(await req('/login',{username:'cajero',password:pass})).cookie;
   assert.equal((await req('/payments/'+payment.id+'/void',{reason:'Prueba'},cashier)).status,403);
   assert.equal((await req('/payments/'+payment.id+'/void',{reason:''},admin)).status,400);
   assert.equal((await req('/payments/'+payment.id+'/void',{reason:'Corrección de prueba'},admin)).status,200);
   const r=await req('/payments/'+payment.id+'/receipt',null,admin);
   assert.equal(r.body.status,'ANULADO');assert.equal(r.body.void_reason,'Corrección de prueba');
   assert.equal(r.body.amount,payment.amount);
   assert.equal((await req('/payments/'+payment.id+'/void',{reason:'Duplicada'},admin)).status,409);
 });
 await check('Anulación horaria mantiene pago e historial',async()=>{await req('/movements/'+mid+'/void',{reason:'Prueba de trazabilidad'},admin);assert.equal((await req('/payments',null,admin)).body.find(x=>x.id===mid).status,'ANULADO');});
 await check('Campos secretos no salen en listado de usuarios',async()=>{for(const u of (await req('/users',null,admin)).body){assert.equal(u.password_hash,undefined);assert.equal(u.session_version,undefined);}});
 if(process.env.U3_BROWSER_MODULE){
  const {chromium}=await import(pathToFileURL(process.env.U3_BROWSER_MODULE));
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});
  try {await check('Navegador: comprobante mensual anulado visible e imprimible',async()=>{
   const page=await browser.newPage({viewport:{width:1440,height:1000}});
   await page.goto(base.replace('/api',''));
   await page.getByLabel('Usuario',{exact:true}).fill('admin');
   await page.getByLabel('Contraseña',{exact:true}).fill(pass);
   await page.getByRole('button',{name:'Iniciar sesión'}).click();
   await page.locator('nav').getByRole('button',{name:'Pagos',exact:true}).click();
   const row=page.getByRole('row').filter({hasText:'MENSUALIDAD'});
   await row.getByRole('button',{name:'Comprobante',exact:true}).click();
   await page.locator('.receipt').getByText('Corrección de prueba',{exact:true}).waitFor();
   await page.locator('.receipt').getByRole('button',{name:'Imprimir / guardar como PDF'}).waitFor();
   await page.screenshot({path:new URL('../docs/iteracion3/comprobante-mensual-verificado.png',import.meta.url).pathname,fullPage:true});
   await page.emulateMedia({media:'print'});await page.pdf({path:new URL('../docs/iteracion3/comprobante-prueba.pdf',import.meta.url).pathname,format:'A4'});
  });}finally{await browser.close();}
 }
 if(process.env.CAPTURE_MODULE){const {chromium}=await import(pathToFileURL(process.env.CAPTURE_MODULE));const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});try{const page=await browser.newPage({viewport:{width:1440,height:1000}});await page.goto(base.replace('/api',''));await page.getByLabel('Usuario',{exact:true}).fill('admin');await page.getByLabel('Contraseña',{exact:true}).fill(pass);await page.getByRole('button',{name:'Iniciar sesión'}).click();await page.getByRole('heading',{name:'Panel',exact:true}).waitFor();for(const name of ['Usuarios','Celdas']){await page.locator('nav').getByRole('button',{name,exact:true}).click();await page.screenshot({path:new URL('../docs/iteracion3/'+name+'.png',import.meta.url).pathname,fullPage:true});}await check('Navegador: editar celda y usuario',async()=>{await page.getByRole('button',{name:'Editar',exact:true}).first().click();await page.getByLabel('Código de celda').fill('M02');await page.getByRole('button',{name:'Guardar registro'}).click();await page.getByRole('status').waitFor();await page.locator('nav').getByRole('button',{name:'Usuarios',exact:true}).click();await page.getByRole('button',{name:'Editar',exact:true}).first().click();await page.getByLabel('Nombre',{exact:true}).fill('Nombre cambiado desde UI');await page.getByRole('button',{name:'Guardar registro'}).click();await page.getByText('Nombre cambiado desde UI',{exact:true}).waitFor();});await check('Navegador: búsqueda, formulario integrado y cancelación',async()=>{await page.getByLabel('Buscar por nombre o usuario').fill('Nombre cambiado desde UI');await page.getByText('Nombre cambiado desde UI',{exact:true}).waitFor();await page.getByRole('button',{name:'Editar',exact:true}).click();await page.locator('.inline-editor').waitFor();await page.getByRole('button',{name:'Cancelar',exact:true}).click();assert.equal(await page.locator('.inline-editor').count(),0);await page.getByLabel('Buscar por nombre o usuario').fill('');});await check('Navegador: confirmar desactivación y persistencia',async()=>{const row=page.getByRole('row').filter({hasText:'Nombre cambiado desde UI'});await row.getByRole('button',{name:'Desactivar',exact:true}).click();await page.getByRole('region',{name:'Confirmar cambio de estado'}).waitFor();await page.getByRole('button',{name:'Cancelar',exact:true}).click();await row.getByRole('button',{name:'Desactivar',exact:true}).waitFor();await row.getByRole('button',{name:'Desactivar',exact:true}).click();await page.getByRole('button',{name:'Confirmar',exact:true}).click();await row.getByRole('button',{name:'Activar',exact:true}).waitFor();await page.reload();await page.locator('nav').getByRole('button',{name:'Usuarios',exact:true}).click();await page.getByRole('row').filter({hasText:'Nombre cambiado desde UI'}).getByRole('button',{name:'Activar',exact:true}).waitFor();await page.screenshot({path:new URL('../docs/iteracion3/Usuarios-integrado.png',import.meta.url).pathname,fullPage:true});});}finally{await browser.close();}}
}finally{
 await fs.mkdir(new URL('../docs/iteracion3/',import.meta.url),{recursive:true});await fs.writeFile(new URL('../docs/iteracion3/resultados-integracion.json',import.meta.url),JSON.stringify({date:new Date().toISOString(),environment:'MongoDB replica set aislado; datos ficticios',results},null,2));
 if(server)await new Promise(r=>server.close(r));await client.close();if(repl)await repl.stop();
}
