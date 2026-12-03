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
