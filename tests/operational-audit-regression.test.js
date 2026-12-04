import test from 'node:test';
import assert from 'node:assert/strict';
import {receivingUnit,receivingLineError} from '../server/operations/receiving-input.js';
import {executionQuantity} from '../server/production/daily-task.js';
import {suggestedQuantity} from '../server/production/logic.js';
import {todayCountPage,todayCountCursor} from '../server/operations/today-count-page.js';
import {Timestamp} from 'firebase-admin/firestore';
import {counted,todayCountCollection} from './helpers/today-count-fixture.mjs';
test('embalagem descritiva não vira unidade comercial; peso e unidades físicas são independentes',()=>{
 const profile={receivingPresentation:'Saco grande',countUnit:'un',controlMode:'quantitative',locations:['giro']};
 assert.equal(receivingUnit(profile),'un');
 assert.equal(receivingLineError({commercialQuantity:1,commercialUnit:'Saco grande',stockQuantity:1,location:'giro'},profile),'Informe uma quantidade válida e uma unidade de medida para a entrega.');
 assert.equal(receivingLineError({commercialQuantity:2.5,commercialUnit:'kg',stockQuantity:1,location:'giro'},profile),null);
 assert.match(receivingLineError({commercialQuantity:2.5,commercialUnit:'kg',stockQuantity:1,location:'reserva'},profile),/destino/);
 assert.match(receivingLineError({commercialQuantity:2.5,commercialUnit:'kg',stockQuantity:1.5,location:'giro'},profile),/física/);
});
test('execução respeita meta e restante; escala ingredientes conforme rendimento',()=>{
 const recipe={yieldQuantity:50};
 const quantity=executionQuantity({plannedQuantity:1},recipe);
 assert.equal(quantity,1);assert.equal(suggestedQuantity(50,quantity,50),1);
 assert.equal(executionQuantity({plannedQuantity:10,completedQuantity:4},recipe),6);
 assert.equal(executionQuantity({plannedQuantity:null},recipe),50);
});
const range={start:new Date('2026-10-28T03:00:00Z'),end:new Date('2026-10-29T03:00:00Z')};
test('contagens do dia respeitam fuso, ignoram at ausente e não criam última página vazia',async()=>{
 const docs=[counted('a','2026-10-28T02:59:59Z'),counted('b','2026-10-28T03:00:00Z'),counted('c','2026-10-29T02:59:59Z'),counted('d','2026-10-29T03:00:00Z'),counted('e',null),counted('f',undefined)];
 const first=await todayCountPage(todayCountCollection(docs),{...range,pageSize:1});assert.deepEqual(first.selected.map(d=>d.id),['b']);
 const second=await todayCountPage(todayCountCollection(docs),{...range,before:first.nextCursor,pageSize:1});
 assert.deepEqual(second.selected.map(d=>d.id),['c']);assert.equal(second.nextCursor,null);
});
test('cursor mantém nanossegundos, desempate por ID e funciona sem reler o documento anterior',async()=>{
 const seconds=range.start.getTime()/1000;
 const docs=[counted('z',new Timestamp(seconds,1)),counted('a',new Timestamp(seconds,2)),counted('b',new Timestamp(seconds,2)),counted('c',new Timestamp(seconds,2))];
 const first=await todayCountPage(todayCountCollection(docs),{...range,pageSize:2});
 assert.deepEqual(first.selected.map(d=>d.id),['z','a']);
 const cursor=todayCountCursor(first.nextCursor,range);
 assert.equal(cursor.at.nanoseconds,2);assert.equal(cursor.id,'a');
 const second=await todayCountPage(todayCountCollection(docs.filter(d=>d.id!=='a')),{...range,before:first.nextCursor,pageSize:2});
 assert.deepEqual(second.selected.map(d=>d.id),['b','c']);assert.equal(second.nextCursor,null);
});
test('cursor antigo, vencido ou inválido não executa consulta',async()=>{
 const token=(s,n,id)=>'at1.'+Buffer.from(JSON.stringify([s,n,id])).toString('base64url');
 const sec=range.start.getTime()/1000;const never={where:()=>assert.fail('invalid cursor reached database')};
 for(const before of ['malformado',token(sec,1e9,'a'),token(sec,0,'a/b'),token(sec,1.2,'a'),token(Infinity,0,'a'),token(sec,0,'..')])
  await assert.rejects(todayCountPage(never,{...range,before}),{code:'TODAY_COUNTS_CURSOR_INVALID'});
 for(const before of ['a'.repeat(40),token(sec-1,0,'a'),token(range.end.getTime()/1000,0,'b')])
  await assert.rejects(todayCountPage(never,{...range,before}),{code:'TODAY_COUNTS_CURSOR_STALE'});
});

// Reproduz a forma do IncomingMessage usada pela Vercel, diferente dos mocks literais.
test('relatório interno preserva cabeçalhos herdados de IncomingMessage',async()=>{
 const {requestForReport}=await import('../server/operations/inventory-today.js');
 const headers={'content-type':'application/json',origin:'https://example.test',authorization:'Bearer test-token'};
 const req=Object.create({get headers(){return headers}});req.method='POST';
 assert.equal({...req}.headers,undefined);
 const forwarded=requestForReport(req,'a'.repeat(40));
 assert.equal(forwarded.headers,headers);assert.equal(forwarded.method,'POST');
 assert.deepEqual(forwarded.body,{action:'dailyReport',productId:'a'.repeat(40)});
});
