import dotenv from 'dotenv';
import {fileURLToPath} from 'node:url';
import {MongoClient,ObjectId} from 'mongodb';
import {requireValue} from './domain.js';

dotenv.config({path:fileURLToPath(new URL('./.env',import.meta.url))});
const uri=process.env.MONGODB_URI?.trim();
if(!uri)throw new Error('Falta MONGODB_URI. Configura la conexión en server/.env.');
if(!/^mongodb(?:\+srv)?:\/\//i.test(uri))throw new Error('MONGODB_URI debe comenzar con mongodb:// o mongodb+srv://.');
export const client=new MongoClient(uri,{serverSelectionTimeoutMS:10000});
export const db=client.db(process.env.MONGODB_DB||'autos_colombia_v2');
export const col=n=>db.collection(n);
export function id(v){requireValue(typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v),'Identificador inválido.');return new ObjectId(v);}
export function dto(v){if(!v)return null;const {_id,...rest}=v;return {id:String(_id),...rest};}
// A shared transactional write serializes dependent business mutations.
// MongoDB retries transient write conflicts; unique indexes remain the last guard.
export async function transaction(fn){const session=client.startSession();try{return await session.withTransaction(async()=>{await col('_locks').updateOne({_id:'operations'},{$inc:{version:1}},{session});return fn(session);});}finally{await session.endSession();}}
export async function setup(){
 await client.connect();const hello=await db.admin().command({hello:1});requireValue(hello.setName||hello.msg==='isdbgrid','MongoDB requiere replica set o Atlas para transacciones.');
 const names=['users','clients','vehicle_types','vehicles','spaces','memberships','payments','movements','_locks'];
 for(const n of names)if(!(await db.listCollections({name:n}).toArray()).length)await db.createCollection(n);
 await col('_locks').updateOne({_id:'operations'},{$setOnInsert:{version:0}},{upsert:true});
 for(const [n,key] of [['users','username'],['clients','document'],['vehicle_types','name'],['vehicles','plate'],['spaces','code']])await col(n).createIndex({[key]:1},{unique:true});
 await col('memberships').createIndex({vehicle_id:1,period:1},{unique:true});
 for(const key of ['vehicle_id','space_id'])await col('movements').createIndex({[key]:1},{unique:true,partialFilterExpression:{status:'EN_CURSO'}});
 await col('movements').createIndex({entry_at:-1});
}
