import {Timestamp} from 'firebase-admin/firestore';

const LEGACY_ID=/^[a-f0-9]{40}$/;
const fail=code=>Object.assign(new Error(code),{code});
const validId=id=>typeof id==='string'&&id.length>0&&Buffer.byteLength(id)<=1500&&!id.includes('/')&&id!=='.'&&id!=='..';
const pack=(at,id)=>'at1.'+Buffer.from(JSON.stringify([at.seconds,at.nanoseconds,id])).toString('base64url');

export function todayCountCursor(value,{start,end}){
 if(value===undefined||value===null)return null;
 // A cursor generated before the ordering changed cannot locate all remaining rows.
 // Tell old clients to refresh and never guess a position in the new ordering.
 if(typeof value==='string'&&LEGACY_ID.test(value))throw fail('TODAY_COUNTS_CURSOR_STALE');
 if(typeof value!=='string'||value.length>4096||!/^at1\.[A-Za-z0-9_-]+$/.test(value))throw fail('TODAY_COUNTS_CURSOR_INVALID');
 let tuple;try{tuple=JSON.parse(Buffer.from(value.slice(4),'base64url').toString('utf8'))}catch{throw fail('TODAY_COUNTS_CURSOR_INVALID')}
 if(!Array.isArray(tuple)||tuple.length!==3)throw fail('TODAY_COUNTS_CURSOR_INVALID');
 const [seconds,nanos,id]=tuple;
 if(!Number.isInteger(seconds)||seconds < -62135596800||seconds > 253402300799||!Number.isInteger(nanos)||nanos<0||nanos>999999999||!validId(id))
  throw fail('TODAY_COUNTS_CURSOR_INVALID');
 const at=new Timestamp(seconds,nanos);
 if(pack(at,id)!==value)throw fail('TODAY_COUNTS_CURSOR_INVALID');
 if(at.toMillis()<start.getTime()||at.toMillis()>=end.getTime())throw fail('TODAY_COUNTS_CURSOR_STALE');
 return {at,id};
}

// Filter on the Firestore index instead of scanning past balances. __name__ follows
// the same ASC ordering as the implicit suffix of the automatic single-field index.
export async function todayCountPage(collection,{before,start,end,pageSize=12}={}){
 const cursor=todayCountCursor(before,{start,end});
 let query=collection.where('at','>=',start).where('at','<',end).orderBy('at').orderBy('__name__');
 if(cursor)query=query.startAfter(cursor.at,cursor.id);
 const {docs}=await query.limit(pageSize+1).get();
 const selected=docs.slice(0,pageSize);
 if(docs.length<=pageSize)return {selected,nextCursor:null};
 const last=selected.at(-1),value=last.data().at;
 const at=value instanceof Date?Timestamp.fromDate(value):value;
 return {selected,nextCursor:pack(at,last.id)};
}
