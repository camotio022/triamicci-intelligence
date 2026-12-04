import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore,Timestamp} from 'firebase-admin/firestore';
import {todayCountPage} from '../server/operations/today-count-page.js';

test('Inventário de hoje: consulta real do SDK no emulador, sem ler saldos antigos',{timeout:30000},async()=>{
 assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^127\.0\.0\.1:\d+$/,'This test never connects to a non-local Firestore');
 const app=initializeApp({projectId:'demo-triamicci-v31'},'inventory-'+randomUUID());
 const db=getFirestore(app);
 const balances=db.collection('units').doc('qa-inventory-'+randomUUID()).collection('physicalBalances');
 const start=new Date('2026-12-04T03:00:00Z'),end=new Date('2026-12-05T03:00:00Z');
 const nowAt=new Timestamp(start.getTime()/1000,123456789);
 const id=i=>i.toString(16).padStart(40,'0');
 let counters;
 const counted=q=>({
  where:(...args)=>counted(q.where(...args)),orderBy:(...args)=>counted(q.orderBy(...args)),
  limit:(...args)=>counted(q.limit(...args)),startAfter:(...args)=>counted(q.startAfter(...args)),
  async get(){const s=await q.get();counters.calls++;counters.docs+=s.size;counters.estimatedReads+=Math.max(1,s.size);return s;}
 });
 const compareCurrent=async before=>{
  counters={calls:0,docs:0,estimatedReads:0};
  const page=await todayCountPage(counted(balances),{start,end,before});
  return {page,cost:counters};
 };
 const comparePrevious=async(pageSize=12)=>{
  counters={calls:0,docs:0,estimatedReads:0};
  const matching=[];let cursor;
  while(matching.length<pageSize){
   let query=counted(balances.orderBy('__name__'));
   if(cursor)query=query.startAfter(cursor);
   const limit=pageSize-matching.length;
   const snap=await query.limit(limit).get();
   for(const doc of snap.docs){
    const at=doc.data().at?.toMillis();cursor=doc.id;
    if(at>=start.getTime()&&at<end.getTime())matching.push(doc.id);
   }
   if(snap.size<limit)break;
  }
  return {matching,cost:counters};
 };
 try {
  const batch=db.batch();
  for(let i=0;i<200;i++)batch.set(balances.doc(id(i)),{at:new Date(start.getTime()-1)});
  await batch.commit();
  const emptyBefore=await comparePrevious(),emptyAfter=await compareCurrent();
  assert.equal(emptyBefore.cost.estimatedReads,200);
  assert.deepEqual(emptyAfter.page,{selected:[],nextCursor:null});
  assert.deepEqual(emptyAfter.cost,{calls:1,docs:0,estimatedReads:1});
  const counts=db.batch();
  for(let i=182;i<200;i++)counts.set(balances.doc(id(i)),{at:nowAt});
  counts.set(balances.doc(id(200)),{at:end});counts.set(balances.doc(id(201)),{total:1});
  await counts.commit();
  const old=await comparePrevious(),first=await compareCurrent();
  assert.equal(old.cost.estimatedReads,194);
  assert.deepEqual(first.page.selected.map(d=>d.id),old.matching);
  assert.deepEqual(first.cost,{calls:1,docs:13,estimatedReads:13});
  const next=await compareCurrent(first.page.nextCursor);
  assert.deepEqual(next.page.selected.map(d=>d.id),[194,195,196,197,198,199].map(id));
  assert.equal(next.page.nextCursor,null);
  await balances.doc(id(193)).delete();
  const deletedCursor=await compareCurrent(first.page.nextCursor);
  assert.deepEqual(deletedCursor.page.selected.map(d=>d.id),next.page.selected.map(d=>d.id));
  console.log('Inventário: 200 → 1 vazio; 194 → 13 na primeira página com resultados iguais; 18/18 contagens preservadas.');
 } finally {await db.terminate();await deleteApp(app);}
});
