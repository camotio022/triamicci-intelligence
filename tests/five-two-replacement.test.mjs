import test from 'node:test';
import assert from 'node:assert/strict';
import {fiveTwoEntries,fiveTwoWeeks,shiftScheduleDate,validateFiveTwoRoster,reconcileFiveTwo,carryFiveTwoRoster,reconcileDraftStaff} from '../server/schedules/five-two.js';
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

test('virada do ano herda a semana do domingo publicado',()=>{
 const period='2026-12', january='2027-01', week='2026-12-28';
 const janRoster={...roster,weekly:{[week]:{a:2}},sundays:{a:'2027-01-03'}};
 const official={period:january,status:'published',roster:janRoster,
  entries:fiveTwoEntries({period:january,members,roster:janRoster})};
 const result=reconcileFiveTwo({period,roster,members,plans:[official]});
 assert.equal(result.conflicts.length,0);
 const lastWeek=result.entries.filter(entry=>entry.date>=week);
 assert.deepEqual(lastWeek.filter(entry=>entry.type==='off').map(entry=>entry.date),['2026-12-29']);
});

test('virada protege lançamentos oficiais mesmo quando o quadro não existe',()=>{
 const official={period:'2026-11',status:'published',entries:[{uid:'a',date:'2026-11-30',type:'work'}]};
 const conflict=reconcileFiveTwo({period,roster:{...roster,sundayFixed:{a:1}},members,plans:[official]});
 assert.deepEqual(conflict.conflicts.map(entry=>entry.date),['2026-11-30']);
 const safe=reconcileFiveTwo({period,roster,members,plans:[official],approvedLeaves:[{uid:'a',date:'2026-12-01'}]});
 assert.equal(safe.conflicts.length,0);
 assert.equal(safe.entries.find(entry=>entry.date==='2026-12-01').type,'leave');
});

test('folga cadastrada para domingo é independente da folga habitual',()=>{
 const team=[
  {uid:'a',fixedWeekday:3,sundayFixedWeekday:2},
  {uid:'b',fixedWeekday:3},
  {uid:'c',fixedWeekday:3,sundayFixedWeekday:null},
 ];
 assert.deepEqual(carryFiveTwoRoster(period,[],team).sundayFixed,{a:2,b:3});
});

test('folga especial por turno atravessa o ano e respeita ausência aprovada',()=>{
 const team=[{uid:'a',shift:'manha'},{uid:'b',shift:'noite'}];
 const timeOffExceptions=[
  {start:'2026-12-31',end:'2027-01-01',target:'shift',value:'manha'},
  {start:'2027-01-01',end:'2027-01-01',target:'person',value:'b'},
 ];
 const dates=['2026-12-31','2027-01-01'];
 const result=fiveTwoEntries({period,roster:{weekly:{},sundays:{}},members:team,dates,timeOffExceptions,
  approvedLeaves:[{uid:'a',date:'2027-01-01'}]});
 assert.deepEqual(result.map(entry=>entry.type),['off','work','leave','off']);
});

test('jornada por data exige revisão e é omitida em ausência aprovada',()=>{
 const date='2026-12-04';
 const journey={uid:'a',date,shift:'noite',start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'};
 assert.equal(validateFiveTwoRoster({period,members,roster:{...roster,journeys:[journey]}}).length,1);
 const planned={...roster,journeys:[{...journey,reviewed:true}]};
 assert.equal(validateFiveTwoRoster({period,members,roster:planned}).length,0);
 assert.equal(fiveTwoEntries({period,members,roster:planned,dates:[date]})[0].journey.end,'22:20');
 assert.equal(fiveTwoEntries({period,members,roster:planned,dates:[date],approvedLeaves:[{uid:'a',date}]})[0].journey,undefined);
});

test('rascunhos vizinhos usam o par do mês da segunda e o domingo do mês de destino',()=>{
 const week='2026-12-28';
 const january='2027-01';
 const december={period,status:'draft',roster:{...roster,weekly:{[week]:{a:2}}}};
 const januaryRoster={...roster,weekly:{[week]:{a:0}},sundays:{a:'2027-01-03'}};
 const next={period:january,status:'draft',roster:januaryRoster};
 const fromDecember=reconcileFiveTwo({period,roster:december.roster,members,plans:[next]});
 const fromJanuary=reconcileFiveTwo({period:january,roster:januaryRoster,members,plans:[december]});
 const rest=[...fromDecember.entries,...fromJanuary.entries].filter(entry=>entry.date>=week&&entry.date<='2027-01-03'&&entry.type!=='work');
 assert.deepEqual(rest.map(x=>x.date),['2026-12-29','2027-01-03']);
 const ambiguous=reconcileFiveTwo({period,roster:december.roster,members,plans:[next,{...next,id:'other'}]});
 assert.deepEqual(ambiguous.entries.filter(entry=>entry.date>=week&&entry.type==='off').map(x=>x.date),
  ['2026-12-30','2026-12-31']);
});

test('rascunho retira configurações de inativos sem alterar o quadro anterior',()=>{
 const original={...roster,weekly:{[weeks[0]]:{a:2,b:1}},sundays:{a:'2026-12-06',b:'2026-12-13'},sundayFixed:{a:2,b:3},lockedSundays:['b'],journeys:[{uid:'b',date:'2026-12-01'}]};
 const next=reconcileDraftStaff(original,[{uid:'a'},{uid:'new'}]);
 assert.deepEqual(next.weekly[weeks[0]],{a:2});assert.deepEqual(next.sundays,{a:'2026-12-06'});assert.deepEqual(next.sundayFixed,{a:2});assert.deepEqual(next.journeys,[]);assert.deepEqual(next.lockedSundays,[]);
 assert.equal(original.weekly[weeks[0]].b,1);
 assert.equal(fiveTwoEntries({period,members:[{uid:'a'},{uid:'new'}],roster:next}).some(e=>e.uid==='new'),true);
});
