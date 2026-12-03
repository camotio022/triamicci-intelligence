import test from 'node:test';
import assert from 'node:assert/strict';
import {generateMonth} from '../server/schedules/generate-month.js';
import {fiveTwoEntries,fiveTwoWeeks} from '../server/schedules/five-two.js';
import {evaluateOperationalDay} from '../server/coverage/operational.js';

const period='2026-12',weeks=fiveTwoWeeks(period);
const days=['dom','seg','ter','qua','qui','sex','sab'];
const morning={start:'08:00',breakStart:'12:00',breakEnd:'13:00',end:'16:00'};
const night={start:'14:00',breakStart:'15:00',breakEnd:'16:00',end:'22:20'};
const worker=(uid,certifications=[],extra={})=>({uid,name:uid,status:'active',sector:'cozinha',shift:'manha',jobTitle:'Cozinheiro',fixedWeekday:1,
 certifications,availability:days.map(day=>({day,...(extra.shift==='noite'?night:morning)})),...extra});
const oneOpenDay=date=>[{start:period+'-01',end:period+'-03',shifts:[]},{start:date,end:date,shifts:['manha']},{start:period+'-05',end:period+'-31',shifts:[]}];
const baseRoster=people=>({weekly:Object.fromEntries(weeks.map(w=>[w,Object.fromEntries(people.map(p=>[p.uid,0]))])),
 sundays:Object.fromEntries(people.map(p=>[p.uid,'2026-12-06'])),sundayFixed:Object.fromEntries(people.map(p=>[p.uid,1])),lockedSundays:people.map(p=>p.uid)});
const reconcile=(people,options={})=>roster=>({entries:fiveTwoEntries({period,members:people,roster,...options}),conflicts:[]});

test('keeps two different workers for simultaneous holiday tasks, even when a multi-skilled cook is already working',()=>{
 const date='2026-12-04';
 const people=[worker('multi',['montagem','chapa']),worker('chapa',['chapa'],{fixedWeekday:5}),
  ...Array.from({length:5},(_,i)=>worker('aux'+i,[],{jobTitle:'Auxiliar de cozinha'})),
  worker('gestion',[],{jobTitle:'Gerente',sector:'gestao'})];
 const roster=baseRoster(people);
 for(const w of weeks)roster.weekly[w].chapa=4;
 const policy={holidays:[date],operatingExceptions:oneOpenDay(date),countManagement:false};
 const requirements=['montagem','chapa'].map(skill=>({weekday:0,sector:'cozinha',skill,minimum:1,start:'08:00',end:'12:00'}));
 const build=reconcile(people),proposal=generateMonth({period,people,roster,policy,requirements,reconcile:build});
 assert.equal(build(roster).entries.find(e=>e.uid==='chapa'&&e.date===date).type,'off');
 assert.equal(build(proposal.roster).entries.find(e=>e.uid==='chapa'&&e.date===date).type,'work');
 assert.ok(evaluateOperationalDay({date,entries:build(proposal.roster).entries,people,policy,requirements}).intervals.every(i=>i.deficit===0));
 assert.equal(proposal.essential.length,0);
});

test('never moves Sundays into a locked boundary week, scheduled journeys or approved absences',()=>{
 const people=[worker('a'),worker('b',[],{shift:'noite'}),worker('manager',[],{jobTitle:'Gerente',sector:'gestao'})];
 const roster={...baseRoster(people),sundays:{a:'2026-12-06',b:'2026-12-13'},lockedSundays:['b'],
  journeys:[{uid:'a',date:'2026-12-04',shift:'noite',...night,reviewed:true}]};
 const initial=structuredClone(roster),build=reconcile(people,{approvedLeaves:[{uid:'manager',date:'2026-12-04'}]});
 const result=generateMonth({period,people,roster,lockedWeeks:[weeks[0]],reconcile:build});
 assert.deepEqual(roster,initial);
 assert.deepEqual(result.roster.weekly[weeks[0]],initial.weekly[weeks[0]]);
 assert.equal(result.roster.sundays.a,'2026-12-06');
 assert.equal(result.roster.sundays.b,'2026-12-13');
 assert.notEqual(result.roster.sundays.manager,'2026-12-06');
 assert.deepEqual(result.roster.journeys,initial.journeys);
 const day=build(result.roster).entries.filter(e=>e.date==='2026-12-04');
 assert.equal(day.find(e=>e.uid==='a').journey.shift,'noite');
 assert.equal(day.find(e=>e.uid==='manager').type,'leave');
});

test('restaurant-sized month is deterministic with bounded evaluations', {timeout:15000},()=>{
 const people=Array.from({length:21},(_,i)=>worker('u'+i,i%2?['montagem']:['chapa'],{shift:i%2?'noite':'manha',
  ...(i===0?{jobTitle:'Gerente',sector:'gestao'}:i===1?{jobTitle:'Subgerente',sector:'gestao'}:{}),fixedWeekday:i%5+1}));
 let attempts=0;
 const build=roster=>{attempts++;return reconcile(people)(roster);};
 const roster={weekly:{},sundays:{},sundayFixed:{}};
 const options={period,roster,people,reconcile:build,
  policy:{strongPeaks:['2026-12-12'],recurring:[{absentId:'u2',coverId:'u3',planning:true,paid:true,mode:'smart'}]},rates:{cook:120}};
 const first=generateMonth(options);
 assert.equal(first.issues.length,0);
 assert.ok(attempts<50*people.length);
 assert.deepEqual(generateMonth({...options,reconcile:reconcile(people)}),first);
});

test('strong peak requires simultaneous kitchen skills on a weekday without implying a closed night shift',()=>{
 const date='2026-12-04';
 const people=[worker('a',['montagem']),worker('b',['montagem']),worker('third',['montagem'],{fixedWeekday:5}),
  ...Array.from({length:6},(_,i)=>worker('other'+i,[],{jobTitle:'Auxiliar de cozinha'})),
  worker('gestion',[],{jobTitle:'Gerente',sector:'gestao'})];
 const roster=baseRoster(people),build=reconcile(people);
 for(const w of weeks)roster.weekly[w].third=4;
 const policy={strongPeaks:[date],operatingExceptions:oneOpenDay(date)};
 const proposal=generateMonth({period,people,roster,policy,reconcile:build});
 assert.equal(build(proposal.roster).entries.find(e=>e.uid==='third'&&e.date===date).type,'work');
 assert.deepEqual(proposal.essential,[]);
});

test('planning a cook substitute does not remove the essential vacancy before the dated shift is approved',()=>{
 const date='2026-12-04';
 const people=[worker('absent'),worker('reserve',[],{shift:'noite'}),worker('backup',[],{shift:'noite'}),
  worker('gestion',[],{jobTitle:'Gerente',sector:'gestao'})];
 const roster=baseRoster(people),build=reconcile(people,{approvedLeaves:[{uid:'absent',date}]});
 const policy={recurring:[{absentId:'absent',coverId:'reserve',planning:true,paid:true,mode:'smart'}],
  operatingExceptions:oneOpenDay(date),operatingHours:{weekdays:{manha:morning,noite:night}}};
 const proposal=generateMonth({period,people,roster,policy,reconcile:build,rates:{cook:120}});
 assert.ok(proposal.essential.some(issue=>issue.includes(date)&&issue.includes('Falta cozinheiro')));
 assert.equal(proposal.roster.journeys,undefined);
});

test('invalid month reports an issue before touching a roster',()=>{
 const roster={sundays:{},weekly:{}};
 assert.deepEqual(generateMonth({period:'bad',roster,people:[],reconcile:()=>assert.fail('reconcile should not run')}),
  {roster,issues:['Mês inválido.'],essential:[]});
});
