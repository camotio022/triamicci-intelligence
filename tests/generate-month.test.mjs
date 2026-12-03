import test from 'node:test';
import assert from 'node:assert/strict';
import {generateMonth} from '../server/schedules/generate-month.js';
import {fiveTwoEntries,fiveTwoWeeks,validateFiveTwoRoster} from '../server/schedules/five-two.js';
import {checkDoubleShift} from '../server/coverage/engine.js';
const period='2026-12';
const people=['manha','noite'].flatMap(shift=>[0,1].map(i=>({uid:shift+i,name:shift+i,status:'active',shift,sector:'cozinha',jobTitle:'Cozinheiro',fixedWeekday:2})));
people.push({uid:'manager',status:'active',jobTitle:'Gerente',shift:'manha',sector:'gestao',fixedWeekday:1},{uid:'sub',status:'active',jobTitle:'Subgerente',shift:'noite',sector:'gestao',fixedWeekday:3});
test('gera pares e domingo mensal sem gravar ou alterar entrada',()=>{
 const roster={weekly:{},sundays:{},sundayFixed:{}};
 const result=generateMonth({period,roster,people,reconcile:r=>({entries:fiveTwoEntries({period,members:people,roster:r}),conflicts:[]})});
 assert.deepEqual(result.issues,[]);
 assert.deepEqual(validateFiveTwoRoster({period,roster:result.roster,members:people,complete:true}),[]);
 assert.deepEqual(roster,{weekly:{},sundays:{},sundayFixed:{}});
});
test('desconta pausa real e preserva limite e sobreposição na autorização',()=>{
 const first={start:'08:00',breakStart:'12:00',breakEnd:'13:00',end:'17:00'};
 const result=checkDoubleShift({first,second:{start:'17:00',end:'19:00'}});
 assert.equal(result.minutesWorked,600);assert.equal(result.state,'review');
 assert.equal(checkDoubleShift({first,second:{start:'17:00',end:'22:20'}}).state,'blocked');
});
