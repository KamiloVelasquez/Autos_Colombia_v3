import test from 'node:test';
import assert from 'node:assert/strict';
import {plate,monthEnd,bogotaDate,expiryWarning,positiveInteger} from '../server/domain.js';
test('placas normalizadas; rechaza formatos incorrectos',()=>{assert.equal(plate(' abc123 '),'ABC123');assert.equal(plate('abc12d'),'ABC12D');assert.throws(()=>plate('123'));});
test('mes calendario y año bisiesto',()=>{assert.equal(monthEnd('2028-02'),'2028-02-29');assert.equal(monthEnd('2026-02'),'2026-02-28');assert.equal(monthEnd('2026-12'),'2026-12-31');assert.throws(()=>monthEnd('2026-13'));});
test('fecha de Bogotá en cambio de día UTC',()=>{assert.equal(bogotaDate(new Date('2026-11-01T02:00:00Z')),'2026-10-31');});
test('alerta al quinto día y al vencimiento',()=>{assert.equal(expiryWarning('2026-10','2026-10-26').warning,true);assert.equal(expiryWarning('2026-10','2026-10-25').warning,false);assert.equal(expiryWarning('2026-10','2026-10-31').days,0);assert.equal(expiryWarning('2026-10','2026-11-01').warning,false);});
test('importes enteros positivos',()=>{assert.equal(positiveInteger('63000'),63000);for(const x of [-1,0,1.5,Infinity])assert.throws(()=>positiveInteger(x));});

import {hourlyCharge} from '../server/domain.js';
test('carro: mínimo una hora, hora exacta y fracción completa',()=>{
 const start='2026-10-24T10:00:00Z';
 for(const [end,hours,amount] of [['10:00:00',1,5000],['10:01:00',1,5000],['11:00:00',1,5000],['11:00:01',2,10000],['11:10:00',2,10000]])assert.deepEqual(hourlyCharge(start,`2026-10-24T${end}Z`,5000),{hours,amount});
});
test('moto: tarifa por hora y permanencia nocturna',()=>{
 assert.deepEqual(hourlyCharge('2026-10-24T23:30:00Z','2026-10-25T00:40:00Z',2500),{hours:2,amount:5000});
 assert.deepEqual(hourlyCharge('2026-10-24T00:00:00Z','2026-10-25T01:00:00Z',2500),{hours:25,amount:62500});
});
test('cobro rechaza fechas y tarifas inválidas',()=>{
 assert.throws(()=>hourlyCharge('incorrecta','2026-10-24',5000));
 assert.throws(()=>hourlyCharge('2026-10-25','2026-10-24',5000));
 assert.throws(()=>hourlyCharge('2026-10-24','2026-10-24',0));
});
