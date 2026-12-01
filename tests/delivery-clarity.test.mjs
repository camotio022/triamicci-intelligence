import test from 'node:test';
import assert from 'node:assert/strict';
import {liveShiftState} from '../server/schedules/restaurant-today.js';
import {noticeExpired,noticeHistorical,validNoticeDate} from '../server/workflows/notice-policy.js';
const employee={availability:[{day:'sex',start:'08:00',end:'16:20'}]};
const state=attendance=>liveShiftState({day:'2026-10-30',clock:'11:42',employee,attendance});
test('horário em curso não declara entrada nem presença',()=>{const x=state(null);assert.equal(x.due,true);assert.equal(x.active,false);assert.equal(x.declared,false);assert.equal(x.badge,'Previsto')});
test('entrada antecipada não muda horário previsto e conta apenas como jornada declarada',()=>{const x=liveShiftState({day:'2026-10-30',clock:'11:42',employee:{availability:[{day:'sex',start:'14:00',end:'22:20'}]},attendance:{status:'working'}});assert.equal(x.due,false);assert.equal(x.active,true);assert.equal(x.badge,'Entrada declarada');assert.equal(x.start,'14:00')});
test('saída e ausência não permanecem em andamento dentro do horário previsto',()=>{for(const status of ['finished','absent'])assert.equal(state({status}).active,false);assert.equal(state({status:'finished'}).badge,'Saída registrada');assert.equal(state({status:'absent'}).declared,false)});
test('intervalo declarado e presença validada têm rótulos distintos',()=>{assert.equal(state({status:'on_break'}).badge,'Intervalo declarado');assert.equal(state({status:'on_break'}).active,true);assert.equal(state({status:'working',lastAction:'correct'}).badge,'Presença validada');assert.equal(state({status:'working',lastAction:'correct'}).verified,true)});
test('aviso antigo sem validade explícita não é expirado por inferência',()=>{const n={publishedAt:'2026-10-01T12:00:00Z',status:'published'};assert.equal(noticeHistorical(n,'2026-10-30'),false)});
test('aviso vale até o final da data da unidade e depois fica no histórico',()=>{const n={expiresOn:'2026-10-30',status:'published'};assert.equal(noticeExpired(n,'2026-10-30'),false);assert.equal(noticeHistorical(n,'2026-10-31'),true);assert.equal(noticeHistorical({status:'archived'},'2026-10-30'),true)});
test('validade rejeita dias inexistentes e formatos ambíguos',()=>{for(const d of ['2026-02-30','30/10/2026','2026-13-01',''])assert.equal(validNoticeDate(d),false);assert.equal(validNoticeDate('2028-02-29'),true)});

import {shipmentTransaction} from '../server/operations/shipment-transaction.js';
import {operationalBalances} from '../server/operations/shared-balance.js';
test('transação fechada por contenção reinicia em uma nova transação',async()=>{let calls=0;const db={async runTransaction(update){calls++;if(calls===1)throw Object.assign(new Error('3 INVALID_ARGUMENT: Transaction is invalid or closed.'),{code:3});return update({id:'fresh'})}};assert.equal(await shipmentTransaction(db,tx=>tx.id),'fresh');assert.equal(calls,2)});
test('retry é limitado e não mascara quota, permissão nem argumentos inválidos',async()=>{for(const error of [Object.assign(Error('quota'),{code:8}),Object.assign(Error('permission'),{code:7}),Object.assign(Error('invalid document'),{code:3})]){let calls=0;await assert.rejects(shipmentTransaction({runTransaction(){calls++;throw error}},()=>{}),e=>e===error);assert.equal(calls,1)}let calls=0;await assert.rejects(shipmentTransaction({runTransaction(){calls++;throw Object.assign(Error('Transaction is invalid or closed.'),{code:3})}},()=>{}));assert.equal(calls,3)});
test('leitura de saldo em lote só busca fallback para os ausentes',async()=>{const snap=(id,data)=>({id,exists:!!data,data:()=>data}),refs=['a','b'].map(id=>({id,parent:{parent:{collection:()=>({doc:id=>({id,legacy:true})})}}}));const calls=[];const tx={async getAll(...asked){calls.push(asked);return asked.map(r=>snap(r.id,r.legacy?{reserva:2,giro:1,total:3}:r.id==='a'?{reserve:4,rotation:1,total:5}:null))}};const balances=await operationalBalances(tx,refs);assert.deepEqual(balances.map(x=>x.data().total),[5,3]);assert.deepEqual(calls.map(x=>x.length),[2,1]);assert.equal(balances[0].data().reserva,4)});

test('jornada publicada por data prevalece sobre horários habituais sem criar ponto',()=>{
 const day='2026-12-04';
 const entry={date:day,type:'work',journey:{shift:'noite',start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'}};
 const employee={availability:[{day:'sex',start:'08:00',end:'17:24'}]};
 const planned=liveShiftState({day,clock:'13:00',employee,entry});
 assert.equal(planned.start,'12:56');
 assert.equal(planned.due,true);
 assert.equal(planned.declared,false);
 assert.equal(planned.active,false);
 const actual=liveShiftState({day,clock:'13:00',employee,entry,attendance:{day,status:'working'}});
 assert.equal(actual.start,'12:56');
 assert.equal(actual.declared,true);
});
