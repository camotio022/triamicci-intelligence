import test from 'node:test';
import assert from 'node:assert/strict';
import {externalAvailabilityFor,externalCanCover,externalProfessionals,handleExternalCoverageRegistry,validateExternalProfessional} from '../server/coverage/external-registry.js';

const subject={
 name:' Pessoa de Teste ',jobTitle:'  Cozinheiro  ',sector:'cozinha',contact:'equipe@example.invalid',skills:['chapa','montagem'],
 certifications:['chapa'],availability:[{day:'qua',start:'08:00',end:'17:24',breakStart:'14:00',breakEnd:'15:00'}],
 accountUid:'do-not-save',shift:'manha',fixedWeekday:2
};
test('external registry normalizes professional data without creating a roster or account identity',()=>{
 const person=validateExternalProfessional(subject);
 assert.deepEqual({...person,availability:undefined},{name:'Pessoa de Teste',jobTitle:'Cozinheiro',sector:'cozinha',status:'active',
  contact:'equipe@example.invalid',skills:['chapa','montagem'],certifications:['chapa'],availability:undefined});
 assert.deepEqual(person.availability,subject.availability);
 assert.equal(validateExternalProfessional({...subject,certifications:['preparo']}),null);
 assert.equal(validateExternalProfessional({...subject,skills:['vendas'],certifications:[]}),null);
 assert.equal(validateExternalProfessional({...subject,availability:[...subject.availability,...subject.availability]}),null);
 assert.equal(validateExternalProfessional({...subject,availability:[{day:'qua',start:'08:00',end:'17:24',breakEnd:'15:00'}]}),null);
});

test('external coverage must fit the complete daily interval, with explicit availability and break',()=>{
 const person=validateExternalProfessional(subject),date='2026-12-02';
 assert.equal(externalAvailabilityFor(person,date).length,1);
 assert.equal(externalAvailabilityFor(person,'2026-12-03').length,0);
 assert.equal(externalAvailabilityFor(person,'2026-02-31').length,0);
 assert.equal(externalAvailabilityFor({...person,status:'inactive'},date).length,0);
 assert.equal(externalCanCover(person,date,{start:'08:00',end:'17:24',breakStart:'14:00',breakEnd:'15:00'}),true);
 assert.equal(externalCanCover(person,date,{start:'08:00',end:'17:30',breakStart:'14:00',breakEnd:'15:00'}),false);
 assert.equal(externalCanCover(person,date,{start:'08:00',end:'17:24',breakStart:'14:30',breakEnd:'15:00'}),false);
 assert.equal(externalCanCover(person,date,{start:'08:00',end:'12:00'}),true);
});

function fixture(){
 const records=new Map([
  ['memberships/manager',{unitId:'unitA',status:'active',role:'manager'}],
  ['memberships/collaborator',{unitId:'unitA',status:'active',role:'staff'}],
  ['memberships/other',{unitId:'unitB',status:'active',role:'manager'}],
 ]);
 let seed=0;
 const snapshot=path=>({id:path.split('/').at(-1),exists:records.has(path),data:()=>records.get(path)});
 const reference=path=>({path,id:path.split('/').at(-1),get:async()=>snapshot(path)});
 const collection=path=>({path,doc:(id='fake_'+(++seed))=>reference(path+'/'+id),
  limit:limit=>({get:async()=>{
   const docs=[...records.keys()].filter(key=>key.startsWith(path+'/')&&key.split('/').length===path.split('/').length+1).slice(0,limit).map(snapshot);
   return {size:docs.length,docs};
  }})});
 const db={doc:reference,collection,runTransaction:fn=>fn({
  get:ref=>ref.get(),
  create:(ref,data)=>{assert.equal(records.has(ref.path),false);records.set(ref.path,structuredClone(data));},
  update:(ref,data)=>{assert.equal(records.has(ref.path),true);records.set(ref.path,{...records.get(ref.path),...structuredClone(data)});}
 })};
 const hasRole=(doc,member)=>doc.exists&&doc.data().unitId===member.unitId&&doc.data().status==='active'&&doc.data().role==='manager';
 let signals=0;
 const call=(action,body={},uid='manager',unitId='unitA')=>handleExternalCoverageRegistry({action,body,db,
  unit:{id:unitId,collection:name=>collection('units/'+unitId+'/'+name)},actor:{uid},member:{unitId},hasRole,signalChange:()=>{signals++;}});
 return {records,call,collection,signals:()=>signals};
}

test('directory is writable only by the unit manager and retains inactive status in the audit trail',async()=>{
 const f=fixture();
 assert.equal((await f.call('externalList',{},'collaborator')).status,403);
 assert.equal((await f.call('externalCreate',{professional:subject},'other')).status,403);
 assert.equal((await f.call('externalCreate',{professional:subject},'collaborator')).status,403);
 const saved=await f.call('externalCreate',{professional:subject});
 assert.equal(saved.status,201);
 const {uid}=saved.data.professional;
 assert.equal((await f.call('externalUpdate',{id:uid,changes:{accountUid:'no-link'}})).status,400);
 assert.equal((await f.call('externalList',{},'other','unitB')).data.professionals.length,0);
 assert.equal((await f.call('externalUpdate',{id:uid,changes:{status:'inactive'}},'other','unitB')).status,404);
 const rejected=await f.call('externalUpdate',{id:uid,changes:{certifications:['preparo']}});
 assert.equal(rejected.status,400);
 assert.equal((await f.call('externalUpdate',{id:uid,changes:{status:'inactive'}})).status,200);
 const stored=(await f.call('externalList')).data.professionals[0];
 assert.equal(stored.status,'inactive');
 assert.equal('accountUid' in stored,false);
 assert.equal('updatedBy' in stored,false);
 const logs=[...f.records.entries()].filter(([path])=>path.startsWith('auditLogs/')).map(([,value])=>value);
 assert.equal(logs.length,2);
 assert.equal(f.signals(),2);
 assert.deepEqual(logs.map(({event,previousStatus,status})=>[event,previousStatus,status]),
  [['coverage.external_created',null,'active'],['coverage.external_updated','active','inactive']]);
 assert.deepEqual(externalProfessionals({collection:f.collection}).path,'coverageExternalProfessionals');
});
