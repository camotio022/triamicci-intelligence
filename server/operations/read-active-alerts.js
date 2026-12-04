// The previous rule was "anything except a terminal status", including old
// status strings. Firestore inequality doesn't necessarily match null/missing
// status fields, so verify completeness at the same read-only snapshot.
const ALERT_LIMIT=200;

async function readGroup(tx,collection,closed){
 const candidates=await tx.get(collection.where('status','not-in',closed).limit(ALERT_LIMIT+1));
 if(candidates.size>ALERT_LIMIT)return {tooLarge:true};
 const [all,terminal]=await Promise.all([
  tx.get(collection.count()),tx.get(collection.where('status','in',closed).count())
 ]);
 if(all.data().count===terminal.data().count+candidates.size){
  // Match the old collection-order tie-break (before sorting ETA in the API).
  return {docs:[...candidates.docs].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)};
 }
 // A legacy field could not participate in the index. Preserve the previous
 // semantics and safety cap for this collection instead of dropping an alert.
 const legacy=await tx.get(collection.limit(ALERT_LIMIT+1));
 if(legacy.size>ALERT_LIMIT)return {tooLarge:true};
 return {docs:legacy.docs.filter(d=>!closed.includes(d.data().status))};
}
export async function readActiveAlerts(db,signals,orders){
 // Keep both filtered results and coverage checks on the same DB snapshot.
 const [activeSignals,activeOrders]=await db.runTransaction(tx=>Promise.all([
  readGroup(tx,signals,['resolved']),readGroup(tx,orders,['received','cancelled'])
 ]),{readOnly:true});
 if(activeSignals.tooLarge||activeOrders.tooLarge)return {tooLarge:true};
 return {signals:activeSignals.docs,deliveries:activeOrders.docs};
}
