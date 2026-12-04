import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {readActiveAlerts} from '../server/operations/read-active-alerts.js';

test('v3Alerts keeps stock visibility and reads fewer Firestore documents', {timeout:40000}, async()=>{
 const host=process.env.FIRESTORE_EMULATOR_HOST;
 assert.match(host||'',/^127\.0\.0\.1:\d+$/,'run only against a local emulator');
 const app=initializeApp({projectId:'demo-triamicci-v31'},'stock-alerts-'+randomUUID());
 const db=getFirestore(app),unit=db.collection('units').doc('read-alerts-'+randomUUID());
 const signals=unit.collection('stockSignals'),orders=unit.collection('purchaseOrdersV3');
 try {
  const batch=db.batch();
  for(let i=0;i<100;i++)batch.set(signals.doc(String(i).padStart(3,'0')),{status:i<4?['reported','open','reported','reopened'][i]:'resolved'});
  for(let i=0;i<80;i++)batch.set(orders.doc(String(i).padStart(3,'0')),{status:i<3?['expected','requested','partially_received'][i]:i%2?'received':'cancelled'});
  await batch.commit();
  const [oldSignals,oldOrders]=await Promise.all([signals.limit(201).get(),orders.limit(201).get()]);
  const counts={documents:0,aggregations:0};
  const metered={runTransaction:(fn,options)=>db.runTransaction(tx=>fn({get:async query=>{
   const result=await tx.get(query);
   if(typeof result.size==='number')counts.documents+=result.size;
   else counts.aggregations++;
   return result;
  }}),options)};
  const fresh=await readActiveAlerts(metered,signals,orders);
  const ids=docs=>docs.map(d=>d.id);
  assert.deepEqual(ids(fresh.signals),ids(oldSignals.docs.filter(d=>d.data().status!=='resolved')));
  assert.deepEqual(ids(fresh.deliveries),ids(oldOrders.docs.filter(d=>!['received','cancelled'].includes(d.data().status))));
  assert.equal(oldSignals.size+oldOrders.size,180);
  assert.deepEqual(counts,{documents:7,aggregations:4});
  // Absent and null statuses still count as visible under the old policy.
  await signals.doc('legacy-missing').set({legacy:true});
  await orders.doc('legacy-null').set({status:null});
  const legacy=await readActiveAlerts(db,signals,orders);
  assert.ok(ids(legacy.signals).includes('legacy-missing'));
  assert.ok(ids(legacy.deliveries).includes('legacy-null'));
 } finally {await deleteApp(app);}
});
