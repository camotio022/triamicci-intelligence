import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {publishedCoverages} from '../server/schedules/published-coverages.js';
import {readMuralSchedules} from '../server/workflows/schedules.js';

test('Mural: publicação vigente e cobertura por edição no Firestore local, sem varrer meses anteriores',{timeout:40000},async()=>{
 assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/,'Somente Firestore local.');
 const app=initializeApp({projectId:'demo-triamicci-v31'},'mural-reads-'+randomUUID());
 const db=getFirestore(app),unitId='qa-mural-reads-'+randomUUID(),unit=db.collection('units').doc(unitId),period='2026-12';
 const schedules=unit.collection('schedules'),proposals=unit.collection('coverageProposals'),alerts=unit.collection('coverageAlerts');
 const meter=[];
 const watch=ref=>({
  collection:(...args)=>watch(ref.collection(...args)),doc:(...args)=>watch(ref.doc(...args)),
  where:(...args)=>watch(ref.where(...args)),limit:(...args)=>watch(ref.limit(...args)),select:(...args)=>watch(ref.select(...args)),
  async get(){const s=await ref.get();meter.push(Math.max(1,s.size??1));return s;}
 });
 try{
  const batch=db.batch();
  for(let month=1;month<=12;month++){
   const monthPeriod='2026-'+String(month).padStart(2,'0'),date=monthPeriod+'-15';
   batch.set(schedules.doc(monthPeriod),{status:'published',period:monthPeriod,revision:1,entries:[],title:monthPeriod});
   for(let i=0;i<8;i++)batch.set(proposals.doc(monthPeriod+'-p'+i),{planId:monthPeriod,planRevision:1,operational:true,status:i===0?'approved':'draft',legalReviewConfirmed:true,consentVerified:true,staffId:'staff'+i,date,name:'Cobertura QA '+i,second:{start:'08:00',end:'16:20'}});
   for(let i=0;i<3;i++)batch.set(alerts.doc(monthPeriod+'-a'+i),{planId:monthPeriod,date,status:i===0?'open':'resolved',reason:'Cobertura QA'});
  }
  batch.set(unit.collection('schedulePublicationState').doc(period),{activeId:period});
  await batch.commit();
  const all=await watch(schedules).limit(120).get();
  const before=await Promise.all(all.docs.map(async d=>{
   const [p,a]=await Promise.all([
    watch(proposals).where('planId','==',d.id).get(),watch(alerts).where('planId','==',d.id).get()
   ]);
   return {id:d.id,...publishedCoverages({id:d.id,...d.data()},p.docs.map(x=>({id:x.id,...x.data()})),a.docs.map(x=>x.data()))};
  }));
  await watch(unit.collection('staffRegistry')).limit(200).get();
  const beforeReads=meter.reduce((n,x)=>n+x,0);meter.length=0;
  const response=await readMuralSchedules(db,watch(unit),{unitId,role:'cook'},{muralView:'month',period});
  assert.equal(response.schedules.length,1);
  const {id,coverageAssignments,openCoverage}=response.schedules[0];
  assert.deepEqual({id,coverageAssignments,openCoverage},before.find(r=>r.id===period));
  assert.equal(coverageAssignments.length,1);
  assert.equal(openCoverage.length,1);
  const afterReads=meter.reduce((n,x)=>n+x,0);
  assert.deepEqual([beforeReads,afterReads],[145,14],'Inclui consulta mínima ao diretório e, no novo fluxo, o ponteiro; não mede autorização ou índices.');
  assert.equal((await readMuralSchedules(db,watch(unit),{unitId,role:'cook'},{muralView:'catalog'})).schedules.length,12);
  const previous='2026-11';
  const old=await readMuralSchedules(db,watch(unit),{unitId,role:'cook'},{muralView:'month',period:previous,id:previous});
  assert.equal(old.schedules[0].coverageAssignments[0].date,'2026-11-15');
  await schedules.doc(previous).update({status:'withdrawn'});
  assert.deepEqual((await readMuralSchedules(db,watch(unit),{unitId,role:'cook'},{muralView:'month',period:previous,id:previous})).schedules,[]);
  console.log('Mural: 145 → 14, preservadas a publicação vigente, a cobertura, o alerta e a consulta a uma edição anterior.');
 } finally {await db.terminate();await deleteApp(app);}
});
