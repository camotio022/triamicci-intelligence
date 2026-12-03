import test from 'node:test';
import assert from 'node:assert/strict';
import {publishedDailySnapshot,publishedTeamToday,currentPublishedSchedule} from '../server/schedules/restaurant-today.js';
const day='2026-12-03';
const entries=[{uid:'a',date:day,type:'work'},{uid:'b',date:day,type:'off'},{uid:'c',date:day,type:'work',journey:{shift:'noite',start:'14:00',end:'22:20',breakStart:'15:00',breakEnd:'16:00'}}];
const staff=[{uid:'a',name:'A',shift:'manha',sector:'cozinha',availability:[{day:'qui',start:'08:00',end:'17:24',breakStart:'14:00',breakEnd:'15:00'}]},{uid:'c',shift:'manha',sector:'cozinha'}];
test('publicação fixa equipe, horários e turno por data; edição posterior da ficha não muda resultado',()=>{
 const schedule={status:'published',period:'2026-12',entries,dailyProgramme:publishedDailySnapshot(entries,staff)};
 const result=publishedTeamToday(schedule,day,'09:00',{},[{id:'a',shift:'noite',availability:[{day:'qui',start:'15:00',end:'22:00'}]}]);
 assert.equal(result.length,2);assert.equal(result[0].shift,'manha');assert.equal(result[0].start,'08:00');assert.equal(result[0].breakEnd,'15:00');assert.equal(result[1].shift,'noite');assert.equal(result[1].start,'14:00');
});
test('publicação legada não inventa horário a partir da ficha atual; rascunho não aparece',()=>{
 const schedule={status:'published',period:'2026-12',entries};
 assert.equal(publishedTeamToday(schedule,day,'09:00',{},staff)[0].start,null);
 assert.equal(publishedTeamToday({...schedule,status:'draft'},day,'09:00').length,0);
 assert.equal(currentPublishedSchedule([{...schedule,id:'a',revision:1},{...schedule,id:'b',revision:2}],day).id,'b');
});
