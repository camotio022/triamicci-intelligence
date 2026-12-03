import test from 'node:test';
import assert from 'node:assert/strict';
import {localTeam,resolveTeamDate} from '../server/ai/local-team.js';

const TODAY='2026-12-03', SUNDAY='2026-12-06', NOW=new Date('2026-12-03T21:30:00Z');
const manager={unitId:'barigui-qa',role:'manager',status:'active'};
const operator={...manager,role:'cook'};
const plan=(id,date,entries,dailyProgramme=[],extras={})=>({id,period:date.slice(0,7),status:'published',revision:1,entries:entries.map(e=>({date,...e})),dailyProgramme:dailyProgramme.map(e=>({date,...e})),...extras});
function mock(units){
 const accesses=[];
 const coll=(rows,steps=[],max=Infinity)=>({
  where:(field,op,value)=>{assert.equal(op,'==');return coll(rows,[...steps,[field,value]],max);},
  limit:max=>coll(rows,steps,max),
  get:async()=>{const selected=(rows||[]).filter(row=>steps.every(([key,v])=>row[key]===v)).slice(0,max);return {size:selected.length,docs:selected.map(({id,...row})=>({id,data:()=>row}))};}
 });
 return {accesses,collection(path){assert.equal(path,'units');return {doc(unit){return {collection(type){accesses.push([unit,type]);return coll(units[unit]?.[type]);}};}};}};
}
test('interpreta data explícita e relative com calendário da unidade; nega inválida/ambígua',()=>{
 for(const [input,expected] of [['domingo, 6 de dezembro de 2026',SUNDAY],['escala 06/12',SUNDAY],['escala 2026-12-06',SUNDAY],['no domingo',SUNDAY],['amanhã','2026-12-04'],['anteontem','2026-12-01'],['escala 30/02/2026',null],['domingo e segunda',null],['ontem e amanhã',null],['escala dia 7',null],['escala hoje',TODAY]]){
  assert.equal(resolveTeamDate(input,TODAY),expected,input);
 }
});
test('escala consulta o mês e dia explícitos, usa a versão publicada recente, preserva horário faltante',async()=>{
 const sun=[{uid:'s1',type:'work',name:'Nome QA1'},{uid:'s2',type:'work',name:'Nome QA2'},{uid:'s3',type:'off',name:'Nome em folga'}];
 const local=mock({'barigui-qa':{schedules:[plan('old',SUNDAY,[{uid:'old',type:'work'}]),plan('published',SUNDAY,sun,[{uid:'s1',start:'08:00',end:'16:20',shift:'manha'}],{revision:2}),plan('draft',SUNDAY,[{uid:'draft',type:'work'}],[],{revision:3,status:'approved'}),plan('archived',SUNDAY,[{uid:'archived',type:'work'}],[],{revision:4,archivedAt:'2026-12-03'})],staffRegistry:[]},'outra':{schedules:[plan('outra',SUNDAY,sun)]}});
 const a=await localTeam(local,manager,'Quem trabalha domingo, dia 6 de dezembro? Sem nomes.',{now:NOW});
 assert.equal(a.card.date,SUNDAY);assert.equal(a.card.scheduled,2);assert.equal(a.card.unconfirmedHours,1);assert.equal(a.card.people,undefined);
 assert.doesNotMatch(a.answer,/Nome QA/);
 const named=await localTeam(local,manager,'Quem está na escala domingo?',{now:NOW});
 assert.deepEqual(named.card.people,[{name:'Nome QA1',shift:'Manhã',start:'08:00',end:'16:20'},{name:'Nome QA2',shift:'Turno não informado',start:null,end:null}]);
 const denied=await localTeam(local,operator,'Quem está na escala domingo?',{now:NOW});
 assert.equal(denied.card.people,undefined);
 assert.equal(denied.card.scheduled,2);
 assert.ok(local.accesses.every(([u])=>u==='barigui-qa'));
 const noEntries=await localTeam(local,manager,'Escala dia 07/12',{now:NOW});assert.equal(noEntries.card,null);assert.match(noEntries.answer,/Não encontrei lançamentos/);
});
test('presença bate a escala, reconcilia vínculos, não cita nomes e não transforma ausência em folga',async()=>{
 const team=Array.from({length:6},(_,i)=>({id:'staff'+i,accountUid:'acc'+i,status:'active',name:'Nome Protegido '+i}));
 const sched=plan('pub',TODAY,team.map(p=>({uid:p.id,type:'work'})),team.map((p,i)=>({uid:p.id,name:p.name,shift:'noite',start:'12:56',end:i===5?'17:24':'22:20'})));
 const records=['working','on_break','absent','finished',null,'working'].flatMap((status,i)=>status?[{id:'pt'+i,day:TODAY,uid:'acc'+i,status}]:[]);
 const local=mock({'barigui-qa':{schedules:[sched],staffRegistry:team,attendanceV31:records}});
 const a=await localTeam(local,operator,'Quantos estão em serviço e quantos só previstos? Sem nomes.',{kind:'attendance',now:NOW});
 assert.deepEqual(a.card,{type:'attendance',title:'Presença registrada',date:TODAY,scheduled:6,working:1,onBreak:1,absent:1,predicted:1,pendingExit:1,finished:1,recordedOutsideSchedule:0,source:'Equipe de hoje'});
 assert.doesNotMatch(JSON.stringify(a),/Nome Protegido|acc\d|staff\d/);
});
test('falta de ponto fica não confirmado; ausência de escala não vira zero; bloqueia papel e vínculo inválidos',async()=>{
 const db=mock({'barigui-qa':{}});
 const a=await localTeam(db,operator,'Presença hoje',{kind:'attendance',now:NOW});
 assert.equal(a.card.scheduled,null);assert.equal(a.card.working,null);assert.match(a.answer,/Não encontrei registros de ponto/);
 const b=await localTeam(db,operator,'Presença em 06/12',{kind:'attendance',now:NOW});assert.equal(b.card,null);assert.match(b.answer,/data futura/);
 const n=db.accesses.length;
 assert.equal((await localTeam(db,{...operator,status:'inactive'},'Escala domingo',{now:NOW})).card,null);
 assert.equal((await localTeam(db,{...operator,role:'unknown'},'Escala domingo',{now:NOW})).card,null);
 assert.equal(db.accesses.length,n);
});

test('registro sem saída do dia anterior e sem horário não vira presença atual',async()=>{
 const sched=plan('pub',TODAY,[{uid:'s1',type:'work'}]);
 const db=mock({'barigui-qa':{schedules:[sched],staffRegistry:[],attendanceV31:[{id:'older',day:'2026-12-02',uid:'s1',status:'working'}]}});
 const a=await localTeam(db,manager,'Quem está com ponto registrado hoje?',{kind:'attendance',now:NOW});
 assert.equal(a.card.working,0);
 assert.equal(a.card.pendingExit,1);
});
