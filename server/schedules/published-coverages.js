import {coverageNeedIdentity} from './coverage-contract.js';

// Public operational projection, not a payroll or attendance record.
const statuses=new Set(['approved','completed','paid']);
const time=value=>{
 if(typeof value?.toMillis==='function')return value.toMillis();
 if(value instanceof Date)return value.getTime();
 return typeof value==='string'?Date.parse(value):NaN;
};
const clock=x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
export function publishedCoverages(plan,proposals=[],alerts=[],names=new Map()){
 if(plan.status!=='published'||plan.archivedAt)return {coverageAssignments:[],openCoverage:[]};
 const unique=new Map();
 for(const p of proposals){
  if(!p.operational||!statuses.has(p.status)||p.planId!==plan.id||p.planRevision!==plan.revision||!p.legalReviewConfirmed||!p.consentVerified||!p.id||!p.staffId||!p.date?.startsWith(plan.period+'-')||!clock(p.second?.start)||!clock(p.second?.end)||p.second.start>=p.second.end)continue;
  const frozen=(plan.coverageReinforcements||[]).find(r=>r.id===p.id);
  // Pre-publication external approvals are displayed only if revalidated when
  // the roster was published. Later approvals have their own live validation.
  const publishedTime=time(plan.publishedAt),decisionTime=time(p.decidedAt);
  if(p.external===true&&Number.isFinite(publishedTime)&&!frozen&&
   (!Number.isFinite(decisionTime)||decisionTime<publishedTime))continue;
  const absentId=p.absentId||frozen?.absentId||null;
  const absent=absentId&&(plan.entries||[]).find(e=>e.uid===absentId&&e.date===p.date&&['off','monthly_sunday','leave'].includes(e.type));
  unique.set(p.id,{id:p.id,date:p.date,staffId:p.staffId,name:names.get(p.staffId)||p.name||'Colaborador',absentId:absent?absentId:null,coverageId:absent?coverageNeedIdentity({date:p.date,absentId}):null,absentName:absent?(names.get(absentId)||absent.name||'Colaborador'):null,shift:p.shift,sector:p.sector,status:p.status,...(p.external===true?{external:true}:{}),
   first:p.first?{start:p.first.start,end:p.first.end}:null,
   second:{start:p.second.start,end:p.second.end,breakStart:p.second.breakStart||null,breakEnd:p.second.breakEnd||null}});
 }
 // A remanejamento is part of the published ordinary programme, not extra work.
 for(const e of plan.entries||[]){
  if(e.type!=='work'||!e.journey?.recurringFor||!clock(e.journey.start)||!clock(e.journey.end))continue;
  const absent=(plan.entries||[]).find(r=>r.uid===e.journey.recurringFor&&r.date===e.date&&['off','monthly_sunday','leave'].includes(r.type));
  if(!absent)continue;
  const id='move:'+e.uid+':'+e.date;
  unique.set(id,{id,date:e.date,staffId:e.uid,name:names.get(e.uid)||e.name||'Colaborador',absentId:absent.uid,absentName:names.get(absent.uid)||absent.name||'Colaborador',shift:e.journey.shift,sector:(plan.dailyProgramme||[]).find(r=>r.uid===e.uid&&r.date===e.date)?.sector||null,status:'remanejamento',first:null,second:{start:e.journey.start,end:e.journey.end,breakStart:e.journey.breakStart||null,breakEnd:e.journey.breakEnd||null}});
 }
 for(const r of plan.fixedCoveragePlan||[]){if(r.status!=='fixed_planned'||r.planningState==='dismissed'||!r.second||[...unique.values()].some(p=>p.absentId&&coverageNeedIdentity(p)===coverageNeedIdentity(r)))continue;const publicSlot=h=>h?{start:h.start,end:h.end,breakStart:h.breakStart??null,breakEnd:h.breakEnd??null}:null;
  const {id,date,staffId,name,absentId,absentName,shift,sector,status,planningState}=r;
  unique.set(id,{id,date,staffId,name,absentId,absentName,shift,sector,status,coverageId:coverageNeedIdentity(r),...(planningState?{planningState}:{}),first:publicSlot(r.first),second:publicSlot(r.second)});
 }
 return {coverageAssignments:[...unique.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.name.localeCompare(b.name,'pt-BR')),openCoverage:alerts.filter(a=>a.planId===plan.id&&a.status==='open'&&a.date?.startsWith(plan.period+'-')).map(a=>({date:a.date,shift:a.shift,sector:a.sector,reason:a.reason}))};
}
