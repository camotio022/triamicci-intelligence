import {monthDates} from './rules.js';
import {validJourneyHours} from './planned-journey.js';
import {shiftsOperatingOn} from './operating-days.js';
import {rateRoleFor} from '../coverage/engine.js';

// Staffing eligibility only; actual hours, breaks and overtime remain operational checks.
export function essentialCoverageIssues({period,entries=[],people=[],operatingExceptions=[],reinforcements=[]}){
 const active=people.filter(p=>p.status==='active');
 const issues=[];
 for(const date of monthDates(period)){
  const shifts=shiftsOperatingOn(date,operatingExceptions);
  if(!shifts.length)continue;
  const assigned=new Map(entries.filter(e=>e.date===date).map(e=>[e.uid,e.type]));
  const working=active.filter(p=>{
   const own=assigned.get(p.uid), linked=assigned.get(p.accountUid);
   return own!=='leave'&&linked!=='leave'&&(own??linked)==='work';
  });
  const journeys=new Map(entries.filter(entry=>entry.date===date&&entry.type==='work'&&validJourneyHours(entry.journey))
   .map(entry=>[entry.uid,entry.journey]));
  for(const shift of shifts){
   if(!working.some(p=>{const profile=p.professional||p;return profile.sector==='cozinha'&&(journeys.get(p.uid)?.shift||journeys.get(p.accountUid)?.shift||profile.shift)===shift&&['cook','head_cook'].includes(rateRoleFor(p));})&&!reinforcements.some(r=>r.date===date&&r.shift===shift&&r.sector==='cozinha'&&(r.external===true&&r.roleConfirmed===true||working.some(p=>p.uid===r.staffId&&(p.professional||p).sector==='cozinha'&&['cook','head_cook'].includes(rateRoleFor(p))))))
    issues.push(date+' · Cozinha '+(shift==='manha'?'manhã':'noite')+' · Falta cozinheiro');
  }
  if(!working.some(p=>['manager','submanager'].includes(rateRoleFor(p)))&&!reinforcements.some(r=>r.date===date&&r.sector==='frente'&&r.external===true&&r.roleConfirmed===true))issues.push(date+' · Falta gerente ou subgerente responsável');
 }
 return issues;
}
