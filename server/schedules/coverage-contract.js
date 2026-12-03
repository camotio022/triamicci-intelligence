// A planning decision is not an invitation, a work authorization or a payment.
export const coverageIdentity=({date,absentId,staffId,coverId})=>[date,absentId,staffId||coverId].join('|');
export const coverageFingerprint=row=>JSON.stringify([coverageIdentity(row),row.shift,row.sector,row.first,row.second,row.estimate]);
export function reconcileCoverageDecisions(rows,decisions={}){
 const result={};
 for(const row of rows){
  const id=coverageIdentity(row),old=decisions[id];
  if(row.status==='fixed_planned'&&old?.fingerprint===coverageFingerprint(row)&&['confirmed','dismissed'].includes(old.state))result[id]={state:old.state,fingerprint:old.fingerprint};
 }
 return result;
}
export function coveragePlanningRows(rows,decisions={}){
 const valid=reconcileCoverageDecisions(rows,decisions);
 return rows.map(row=>({...row,coverageId:coverageIdentity(row),planningState:valid[coverageIdentity(row)]?.state||(row.status==='fixed_planned'?'proposed':'unavailable')}));
}
export function decideCoverage(rows,decisions,id,state){
 const row=rows.find(r=>coverageIdentity(r)===id);
 if(!row||row.status!=='fixed_planned'||!['confirmed','dismissed','proposed'].includes(state))return null;
 const next=reconcileCoverageDecisions(rows,decisions);
 if(state==='proposed')delete next[id];else next[id]={state,fingerprint:coverageFingerprint(row)};
 return next;
}

export function coverageFinancialSummary(rows=[],proposals=[],revision){
 const records=new Map();
 for(const row of rows){
  if(row.status!=='fixed_planned'||row.planningState==='dismissed')continue;
  records.set(coverageIdentity(row),{stage:'planned',amount:row.estimate??null});
 }
 const rank={planned:0,pending:1,committed:2,payable:3,paid:4};
 for(const p of proposals){
  if(!p.operational||(!['completed','paid'].includes(p.status)&&revision!=null&&p.planRevision!==revision))continue;
  const stage={pending_acceptance:'pending',pending_approval:'pending',approved:'committed',completed:'payable',paid:'paid'}[p.status];
  if(!stage)continue;
  const id=p.absentId?coverageIdentity(p):'proposal:'+p.id;
  const old=records.get(id);
  if(old&&rank[old.stage]>rank[stage])continue;
  records.set(id,{stage,amount:['completed','paid'].includes(p.status)?p.fee?.amount??null:p.practicePayment??null});
 }
 const result=Object.fromEntries(Object.keys(rank).map(k=>[k,{count:0,amount:0,unknown:0}]));
 for(const {stage,amount} of records.values()){const r=result[stage];r.count++;if(Number.isFinite(amount))r.amount+=amount;else r.unknown++;}
 return result;
}
