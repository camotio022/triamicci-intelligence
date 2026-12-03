// A planning decision is not an invitation, a work authorization or a payment.
const legacyIdentity=({date,absentId,staffId,coverId})=>[date,absentId,staffId||coverId].join('|');
// A roster has one effective daily entry per worker. Its absent worker, not
// the chosen replacement, identifies the operational need inside that plan.
export const coverageNeedIdentity=({date,absentId})=>date&&absentId?date+'|'+absentId:null;
export const coverageIdentity=row=>coverageNeedIdentity(row)||legacyIdentity(row);
export const coverageFingerprint=row=>JSON.stringify([legacyIdentity(row),row.shift,row.sector,row.first,row.second,row.estimate]);
// A duplicate rule may nominate multiple people for one need. Keep a single
// planning card, retain eligible alternatives and never auto-confirm a conflict.
function canonicalRows(rows){
 const groups=new Map();
 for(const row of rows){
  const id=coverageIdentity(row),current=groups.get(id);
  if(!current){groups.set(id,row);continue;}
  const options=new Map();
  for(const entry of [current,row]){
   for(const alternative of entry.alternatives||[])if(alternative.staffId!==current.staffId)options.set(alternative.staffId,alternative);
  }
  groups.set(id,{...current,alternatives:[...options.values()],conflict:true,status:'fixed_unavailable',
   reason:'Mais de uma indicação para a mesma ausência. Escolha uma alternativa compatível.'});
 }
 return [...groups.values()];
}
const replacementFor=(row,staffId)=>row.alternatives?.find(a=>a.staffId===staffId&&a.eligible!==false);
const replacementFingerprint=(row,alternative)=>JSON.stringify([coverageFingerprint(row),alternative.staffId,alternative.first,alternative.estimate]);
export function reconcileCoverageDecisions(rows,decisions={}){
 const result={};
 rows=canonicalRows(rows);
 for(const row of rows){
  const id=coverageIdentity(row),old=decisions[id]??decisions[legacyIdentity(row)];
  if(old?.state==='replaced'){
   const alternative=replacementFor(row,old.staffId);
   if(alternative&&row.second&&old.fingerprint===replacementFingerprint(row,alternative))result[id]={state:'replaced',staffId:alternative.staffId,fingerprint:old.fingerprint};
  }else if(row.status==='fixed_planned'&&old?.fingerprint===coverageFingerprint(row)&&['confirmed','dismissed'].includes(old.state))result[id]={state:old.state,fingerprint:old.fingerprint};
 }
 // Never confirm the same person for two distinct responsibilities on one date.
 const claims=new Map();
 for(const row of rows){
  const id=coverageIdentity(row),decision=result[id];
  const staffId=decision?.state==='replaced'?decision.staffId:decision?.state==='confirmed'?row.staffId:null;
  if(!staffId)continue;
  const key=row.date+'|'+staffId;
  if(!claims.has(key))claims.set(key,[]);
  claims.get(key).push(id);
 }
 for(const ids of claims.values())if(ids.length>1)for(const id of ids)delete result[id];
 return result;
}
export function coverageDecisionChanges(before={},submitted={},after={}){
 const describe=decision=>decision?{state:decision.state,staffId:decision.staffId??null}:null;
 const changes=[];
 for(const id of new Set([...Object.keys(before),...Object.keys(submitted),...Object.keys(after)])){
  const previous=before[id],requested=submitted[id],current=after[id];
  const migrated=!current&&requested&&Object.entries(after).some(([key,value])=>id.startsWith(key+'|')&&
   requested.fingerprint===value.fingerprint&&requested.state===value.state&&requested.staffId===value.staffId);
  if(migrated)continue;
  const rejected=requested&&!current;
  if(!rejected&&JSON.stringify(previous)===JSON.stringify(current))continue;
  changes.push({id,previous:describe(previous),requested:describe(requested),current:describe(current),
   reason:rejected?'occurrence_no_longer_matches':current?'updated_by_manager':'reopened_by_manager'});
 }
 return changes;
}
export function coveragePlanningRows(rows,decisions={}){
 const valid=reconcileCoverageDecisions(rows,decisions);
 return canonicalRows(rows).map(row=>{
  const id=coverageIdentity(row),decision=valid[id];
  if(decision?.state==='replaced'){
   const alternative=replacementFor(row,decision.staffId);
   return {...row,...alternative,originalStaffId:row.staffId,coverageId:id,status:'fixed_planned',planningState:'confirmed',reason:'Substituto alterado para esta ocorrência; execução exige validação.'};
  }
  return {...row,coverageId:id,planningState:decision?.state||(row.status==='fixed_planned'?'proposed':'unavailable')};
 });
}
export function decideCoverage(rows,decisions,id,state){
 const row=canonicalRows(rows).find(r=>coverageIdentity(r)===id);
 if(!row||!['confirmed','dismissed','proposed'].includes(state)||state!=='proposed'&&row.status!=='fixed_planned')return null;
 const next=reconcileCoverageDecisions(rows,decisions);
 if(state==='proposed')delete next[id];else next[id]={state,fingerprint:coverageFingerprint(row)};
 const valid=reconcileCoverageDecisions(rows,next);
 return state==='proposed'||valid[id]?.state===state?valid:null;
}

export function replaceCoverage(rows,decisions,id,staffId){
 const row=canonicalRows(rows).find(r=>coverageIdentity(r)===id),alternative=row&&replacementFor(row,staffId);
 if(!alternative||!row.second)return null;
 const next={...reconcileCoverageDecisions(rows,decisions),[id]:{state:'replaced',staffId,fingerprint:replacementFingerprint(row,alternative)}};
 const valid=reconcileCoverageDecisions(rows,next);
 return valid[id]?.state==='replaced'?valid:null;
}

export function coverageFinancialSummary(rows=[],proposals=[],revision){
 const records=new Map();
 for(const row of rows){
  if(row.status!=='fixed_planned'||row.planningState==='dismissed')continue;
  records.set(coverageNeedIdentity(row)||coverageIdentity(row),{stage:'planned',amount:row.estimate??null});
 }
 const rank={planned:0,pending:1,committed:2,payable:3,paid:4};
 for(const p of proposals){
  if(!p.operational||(!['completed','paid'].includes(p.status)&&revision!=null&&p.planRevision!==revision))continue;
  const stage={pending_acceptance:'pending',pending_approval:'pending',approved:'committed',completed:'payable',paid:'paid'}[p.status];
  if(!stage)continue;
  const id=coverageNeedIdentity(p)||'proposal:'+p.id;
  const old=records.get(id);
  if(old&&rank[old.stage]>rank[stage])continue;
  records.set(id,{stage,amount:['completed','paid'].includes(p.status)?p.fee?.amount??null:p.practicePayment??null});
 }
 const result=Object.fromEntries(Object.keys(rank).map(k=>[k,{count:0,amount:0,unknown:0}]));
 for(const {stage,amount} of records.values()){const r=result[stage];r.count++;if(Number.isFinite(amount))r.amount+=amount;else r.unknown++;}
 return result;
}
