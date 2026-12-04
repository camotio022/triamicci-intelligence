import assert from 'node:assert/strict';
import {Timestamp} from 'firebase-admin/firestore';

export const counted=(id,date)=>({id,data:()=>({at:typeof date==='string'?Timestamp.fromDate(new Date(date)):date})});
const compare=(a,b)=>a.seconds-b.seconds||a.nanoseconds-b.nanoseconds;

// Fake query returns only what the Firestore range/cursor would return, and counts
// all documents returned (including the one extra document used for hasMore).
export function todayCountCollection(docs,counter={calls:0,documents:0,estimatedReads:0}){
 const clauses=[],ordering=[];
 let cursor=null,limit=Infinity;
 return {
  where(field,cmp,value){assert.equal(field,'at');assert.ok(cmp==='>='||cmp==='<');clauses.push([cmp,Timestamp.fromDate(value)]);return this},
  orderBy(field){ordering.push(field);return this},
  startAfter(at,id){assert.ok(at instanceof Timestamp);assert.equal(typeof id,'string');cursor={at,id};return this},
  limit(value){limit=value;return this},
  async get(){
   assert.deepEqual(ordering,['at','__name__']);assert.equal(clauses.length,2);
   const page=docs.filter(d=>d.data().at instanceof Timestamp&&clauses.every(([op,at])=>op==='>='?compare(d.data().at,at)>=0:compare(d.data().at,at)<0))
    .sort((a,b)=>compare(a.data().at,b.data().at)||a.id.localeCompare(b.id))
    .filter(d=>!cursor||compare(d.data().at,cursor.at)>0||compare(d.data().at,cursor.at)===0&&d.id>cursor.id)
    .slice(0,limit);
   counter.calls++;counter.documents+=page.length;counter.estimatedReads+=Math.max(1,page.length);
   return {docs:page,size:page.length};
  }
 };
}
