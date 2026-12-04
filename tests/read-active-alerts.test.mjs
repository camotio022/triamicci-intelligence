import test from 'node:test';
import assert from 'node:assert/strict';
import {readActiveAlerts} from '../server/operations/read-active-alerts.js';

const document=(id,status)=>({id,data:()=>status===undefined?{}:{status}});
function fixture(){const metrics={reads:0,unfilteredScans:0};
 class Query{
  constructor(docs,{op,states,cap,aggregate=false}={}){Object.assign(this,{docs,op,states,cap,aggregate});}
  where(field,op,states){assert.equal(field,'status');return new Query(this.docs,{...this,op,states});}
  limit(cap){return new Query(this.docs,{...this,cap});}
  count(){return new Query(this.docs,{...this,aggregate:true});}
  snapshot(){
   const docs=this.docs.filter(({data})=>{
    const s=data().status;
    if(this.op==='not-in')return s!==undefined&&s!==null&&!this.states.includes(s);
    if(this.op==='in')return this.states.includes(s);
    return true;
   }).slice(0,this.cap??this.docs.length);
   if(this.aggregate){
    metrics.reads+=Math.max(1,Math.ceil(docs.length/1000));
    return {data:()=>({count:docs.length})};
   }
   if(!this.op)metrics.unfilteredScans++;
   metrics.reads+=Math.max(1,docs.length);
   return {docs,size:docs.length};
  }
 }
 return {metrics,collection:docs=>new Query(docs),db:{runTransaction(fn,options){
  assert.deepEqual(options,{readOnly:true});return fn({get:async query=>query.snapshot()});
 }}};
}

test('stock bell only returns active entries, including unknown legacy statuses, and avoids closed reads',async()=>{
 const {metrics,collection,db}=fixture();
 const signalDocs=[...['reported','unknown','open','reported'].map((s,i)=>document('active'+i,s)),...Array.from({length:96},(_,i)=>document('closed'+i,'resolved'))];
 const orderDocs=[...['expected','partially_received','confirmed'].map((s,i)=>document('active'+i,s)),...Array.from({length:77},(_,i)=>document('closed'+i,i%2?'received':'cancelled'))];
 const result=await readActiveAlerts(db,collection(signalDocs),collection(orderDocs));
 assert.deepEqual(result.signals,signalDocs.slice(0,4));
 assert.deepEqual(result.deliveries,orderDocs.slice(0,3));
 assert.equal(metrics.unfilteredScans,0);
 assert.equal(metrics.reads,11,'7 documents and 4 aggregation minimum charges; excludes index billing');
});
test('completeness guard preserves null/missing status via legacy read only for the affected collection',async()=>{
 const {metrics,collection,db}=fixture();
 const missing=document('a');const active=document('b','reported');const nul=document('c',null);
 const result=await readActiveAlerts(db,collection([missing,active,nul,document('d','resolved')]),collection([document('x','cancelled')]));
 assert.deepEqual(result.signals,[missing,active,nul]);
 assert.deepEqual(result.deliveries,[]);
 assert.equal(metrics.unfilteredScans,1);
});
test('large closed history does not block visible alerts, but active overflow is explicit',async()=>{
 const {collection,db}=fixture();
 const closed=Array.from({length:250},(_,i)=>document('closed'+i,'resolved'));
 const orders=collection([]);
 assert.equal((await readActiveAlerts(db,collection([...closed,document('now','reported')]),orders)).signals.length,1);
 const active=Array.from({length:201},(_,i)=>document('active'+i,'reported'));
 assert.deepEqual(await readActiveAlerts(db,collection(active),orders),{tooLarge:true});
});
test('query failures are not misrepresented as an empty result',async()=>{
 const {collection}=fixture();const failure=Object.assign(new Error('quota'),{code:8});
 const db={runTransaction:fn=>fn({get:async()=>{throw failure}})};
 await assert.rejects(readActiveAlerts(db,collection([]),collection([])),err=>err===failure);
});
