import bcrypt from 'bcryptjs';
import {setup,col,client,transaction} from './db.js';
import {requireValue} from './domain.js';
async function hiddenInput(label){
 requireValue(process.stdin.isTTY,'Ejecuta este comando en una terminal interactiva.');
 process.stdout.write(label);process.stdin.setRawMode(true);process.stdin.resume();
 return new Promise((resolve,reject)=>{let value='';const onData=b=>{for(const c of b.toString()){
 if(c==='\u0003'){cleanup();reject(new Error('Inicialización cancelada.'));return;}
 if(c==='\r'||c==='\n'){cleanup();resolve(value);return;}
 if(c==='\u007f'||c==='\b')value=value.slice(0,-1);else if(c>=' ')value+=c;
 }};function cleanup(){process.stdin.off('data',onData);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');}process.stdin.on('data',onData);});
}
try{
 await setup();
 if(!await col('users').countDocuments()){
 const password=await hiddenInput('Contraseña inicial de admin (12–72 bytes UTF-8): ');
 requireValue(password.length>=12&&Buffer.byteLength(password)<=72,'Contraseña fuera de límites.');
 requireValue(password===await hiddenInput('Repite la contraseña: '),'Las contraseñas no coinciden.');
 const hash=await bcrypt.hash(password,12);
 await transaction(async session=>{requireValue(!await col('users').countDocuments({},{session}),'Ya existe una cuenta.');await col('users').insertOne({name:'Administrador',username:'admin',role:'ADMINISTRADOR',password_hash:hash,active:true,session_version:1},{session});});
 }
 for(const [name,monthly_rate,hourly_rate,prefix,count] of [['Carro',120000,5000,'C',30],['Moto',63000,2500,'M',20]]){
 await col('vehicle_types').updateOne({name},{$setOnInsert:{monthly_rate,hourly_rate}},{upsert:true});
 const t=await col('vehicle_types').findOne({name});
 for(let n=1;n<=count;n++)await col('spaces').updateOne({code:prefix+String(n).padStart(2,'0')},{$setOnInsert:{type_id:String(t._id),active:true}},{upsert:true});
 }
 console.log('Base preparada. Usuario: admin. No se borraron registros existentes.');
}catch(e){console.error(e.status?e.message:'No se pudo inicializar MongoDB. Comprueba conexión y replica set.');process.exitCode=1;}finally{await client.close();}
