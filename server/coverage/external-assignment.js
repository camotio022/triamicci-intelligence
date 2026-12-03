import {minutes,rateRoleFor} from './engine.js';
import {reviewCoverageAssignment,wholeTurnAssignment} from './operational.js';
import {externalCanCover} from './external-registry.js';
import {validJourneyHours} from '../schedules/planned-journey.js';

const front=new Set(['frente','caixa','apoio','gestao']);
const cook=new Set(['cook','head_cook']);
const management=new Set(['manager','submanager']);
const fitsGap=(row,candidate)=>Boolean(row.roleGap&&candidate.matchesRole||row.skillGap&&candidate.skillConfirmed||row.headcountGap&&candidate.countsForMinimum);
export function hasFullInternalOption(row){
 return Boolean(row?.candidates.some(candidate=>{
  const assignment=wholeTurnAssignment(row,candidate);
  if(!assignment||!fitsGap(row,candidate)||assignment.second.start!==(row.coverageWindow??row.window)?.start)return false;
  if(!assignment.first){
   // Staff on a day off are only a preferred option when their stated time is known.
   return candidate.hours?.start<=assignment.second.start&&candidate.hours?.end>=assignment.second.end;
  }
  return reviewCoverageAssignment(assignment).state!=='blocked';
 }));
}

export function externalAssignment({row,person,date,policy={},holiday=false,requireInternalExhausted=true}){
 if(!row||person?.status!=='active'||!['cozinha','frente'].includes(row.sector))return null;
 if(requireInternalExhausted&&hasFullInternalOption(row))return null;
 if(row.sector==='cozinha'?person.sector!=='cozinha':!front.has(person.sector))return null;
 const weekday=new Date(date+'T12:00:00Z').getUTCDay();
 const target=policy.operatingHours?.[holiday||weekday===0?'sunday':'weekdays']?.[row.shift];
 if(!validJourneyHours(target))return null;
 const {start,breakStart,breakEnd,end}=target;
 if(!externalCanCover(person,date,target))return null;
 const role=rateRoleFor(person);
 const candidate={uid:person.uid,name:person.name,jobTitle:person.jobTitle,sector:person.sector,certifications:person.certifications||[],
  matchesRole:row.sector==='cozinha'?cook.has(role):management.has(role),
  countsForMinimum:!(row.sector==='frente'&&policy.countManagement!==true&&management.has(role)),
  skillConfirmed:!row.skill||(person.certifications||[]).includes(row.skill)};
 if(!fitsGap(row,candidate))return null;
 // Published credit never changes timekeeping or effective staff membership.
 return {candidate,first:null,second:{start,breakStart,breakEnd,end},window:{start,end},
  workedMinutes:minutes(end)-minutes(start)-(minutes(breakEnd)-minutes(breakStart)),
  reviewReasons:['Conferir jornada, intervalo, obrigações e aceite documentado antes da aprovação.']};
}
