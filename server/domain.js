/** Reglas puras: se prueban sin servidor ni base de datos. */
export function requireValue(condition,message,status=400){if(!condition)throw Object.assign(new Error(message),{status});}
export function plate(value){const p=String(value??'').trim().toUpperCase();requireValue(/^[A-Z]{3}[0-9]{2}[A-Z0-9]$/.test(p),'Placa inválida. Ejemplos: ABC123 o ABC12D.');return p;}
export function bogotaDate(date=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);}
export function period(value){requireValue(/^\d{4}-(0[1-9]|1[0-2])$/.test(String(value)),'El periodo debe tener formato AAAA-MM.');requireValue(Number(value.slice(0,4))>=2020&&Number(value.slice(0,4))<=2100,'Año fuera del rango permitido.');return value;}
export function monthEnd(value){period(value);const[y,m]=value.split('-').map(Number);return `${value}-${new Date(Date.UTC(y,m,0)).getUTCDate()}`;}
export function expiryWarning(value,today=bogotaDate()){const days=Math.round((Date.parse(monthEnd(value)+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);return {days,warning:days>=0&&days<=5};}
export function positiveInteger(value,label='Valor'){const n=Number(value);requireValue(Number.isSafeInteger(n)&&n>0&&n<=1000000000,`${label} debe ser un entero positivo.`);return n;}
export function text(value,label,max=120){const r=String(value??'').trim();requireValue(r.length>0&&r.length<=max,`${label}: escribe entre 1 y ${max} caracteres.`);return r;}

/** Cada hora iniciada se cobra completa; estancia mínima: una hora. */
export function hourlyCharge(entry,exit,rate){
 const start=new Date(entry).getTime(),end=new Date(exit).getTime();
 requireValue(Number.isFinite(start)&&Number.isFinite(end)&&end>=start,'Intervalo de permanencia inválido.');
 const hours=Math.max(1,Math.ceil((end-start)/3600000));
 const amount=hours*positiveInteger(rate,'Tarifa por hora');
 requireValue(Number.isSafeInteger(amount)&&amount<=1000000000,'Importe fuera del rango permitido.');
 return {hours,amount};
}
