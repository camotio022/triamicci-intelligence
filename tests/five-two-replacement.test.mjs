import test from 'node:test';
import assert from 'node:assert/strict';
import {fiveTwoEntries,fiveTwoWeeks,shiftScheduleDate,validateFiveTwoRoster,fiveTwoBoundaryConflict} from '../server/schedules/five-two.js';
const period='2026-12',members=[{uid:'a',name:'Teste',fixedWeekday:2}];
const weeks=fiveTwoWeeks(period);
const roster={weekly:Object.fromEntries(weeks.map(w=>[w,{a:2}])),sundays:{a:'2026-12-06'},sundayPolicy:'replacement',sundayFixed:{a:2}};
const entries=(r,w,approvedLeaves=[])=>fiveTwoEntries({period,members,roster:r,approvedLeaves,dates:Array.from({length:7},(_,i)=>shiftScheduleDate(w,i))});
test('domingo substitui par habitual por terça e domingo',()=>{
 const e=entries(roster,'2026-11-30');
 assert.equal(e.filter(x=>x.type==='work').length,5);
 assert.deepEqual(e.filter(x=>x.type!=='work').map(x=>x.date),['2026-12-01','2026-12-06']);
});
test('mover domingo restaura par da semana original',()=>{
 const r={...roster,sundays:{a:'2026-12-13'}};
 assert.deepEqual(entries(r,'2026-11-30').filter(x=>x.type==='off').map(x=>x.date),['2026-12-02','2026-12-03']);
 assert.deepEqual(entries(r,'2026-12-07').filter(x=>x.type!=='work').map(x=>x.date),['2026-12-08','2026-12-13']);
});
test('sem política explícita mantém comportamento histórico',()=>{
 const {sundayPolicy,...old}=roster;
 assert.equal(entries(old,'2026-11-30').filter(x=>x.type!=='work').length,3);
});
test('folga fixa obrigatória para concluir e ausência aprovada preservada',()=>{
 assert.equal(validateFiveTwoRoster({period,members,roster,complete:true}).length,0);
 assert.ok(validateFiveTwoRoster({period,members,roster:{...roster,sundayFixed:{}},complete:true}).length);
 assert.equal(entries(roster,'2026-11-30',[{uid:'a',date:'2026-12-02'}]).find(x=>x.date==='2026-12-02').type,'leave');
});

test('semana compartilhada protege padrão publicado',()=>{
 const week='2026-11-30';
 const other={...roster,sundays:{a:'2026-11-22'}};
 assert.equal(fiveTwoBoundaryConflict({roster,otherRoster:other,week,members}),true);
 assert.equal(fiveTwoBoundaryConflict({roster:other,otherRoster:other,week,members}),false);
});
