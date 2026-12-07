import test from 'node:test';
import assert from 'node:assert/strict';
import { createShiftReplyPilot } from '../server/whatsapp/shift-reply-pilot.js';

const linked='5500000000000', other='5500000000001', date='2027-01-01';
const binding={status:'active',unitId:'ficticia',accountUid:'u1',staffId:'p1',role:'cook'};
const entry={uid:'p1',date,type:'work',shift:'manha'};
const published={id:'publicada',period:'2027-01',status:'published',entries:[entry,{uid:'p2',date,type:'work',shift:'noite'}],
 dailyProgramme:[{uid:'p1',date,shift:'manha',start:'08:00',end:'16:20'},{uid:'p2',date,shift:'noite',start:'14:00',end:'22:20'}]};
function setup(schedules=[published], active=binding) {
 const reads=[];
 const reply=createShiftReplyPilot({now:()=>new Date('2027-01-01T01:30:00Z'),
  resolveActiveBinding:async phone=>phone===linked?active:null,
  loadPublishedSchedules:async scope=>{reads.push(scope);return schedules.filter(x=>!x.unitId||x.unitId===scope.unitId);}
 });
 return {reply,reads};
}
test('queries tomorrow in Curitiba at UTC year rollover and returns only the caller’s published shift',async()=>{
 const {reply,reads}=setup([published,{...published,id:'new-draft',status:'draft',revision:99,entries:[]}]);
 assert.equal(await reply({from:linked,body:'Qual é meu turno amanhã?'}),'Seu turno em 01/01: Manhã, 08:00 às 16:20.');
 assert.deepEqual(reads,[{unitId:'ficticia',period:'2027-01'}]);
});
test('blocks unknown and inactive senders before accessing schedules',async()=>{
 const {reply,reads}=setup([published],{...binding,status:'inactive'});
 for(const from of [linked,other]) assert.equal(await reply({from,body:'meu turno amanhã'}),null);
 assert.deepEqual(reads,[]);
});
test('does not query shifts for other people or process write commands',async()=>{
 const {reply,reads}=setup();
 for(const body of ['Qual é o turno de outra pessoa amanhã?','publique a escala','qual meu turno amanhã? apague a escala']){
  assert.match(await reply({from:linked,body}),/só consigo responder sobre o seu turno/);
 }
 assert.deepEqual(reads,[]);
});
test('never reads a draft or another unit as the official shift',async()=>{
 const {reply}=setup([{...published,status:'draft'},{...published,unitId:'outra'}]);
 assert.equal(await reply({from:linked,body:'eu trabalho amanhã?'}),'Ainda não encontrei uma escala publicada para 01/01.');
});
test('answers day off without revealing coworkers or an internal reason',async()=>{
 const {reply}=setup([{...published,entries:[{...entry,type:'monthly_sunday'},published.entries[1]]}]);
 assert.equal(await reply({from:linked,body:'meu turno amanhã'}),'Você está de folga em 01/01.');
});
test('fails closed on ambiguous identity or unpublished hours',async()=>{
 const two=setup([{...published,entries:[entry,{...entry,uid:'u1'}]}]);
 assert.match(await two.reply({from:linked,body:'meu turno amanhã'}),/Não consegui confirmar/);
 const legacy=setup([{...published,dailyProgramme:[]}]);
 assert.equal(await legacy.reply({from:linked,body:'meu turno amanhã'}),'Seu turno em 01/01: Manhã.');
});
