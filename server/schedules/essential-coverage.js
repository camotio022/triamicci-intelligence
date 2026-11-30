import {monthDates} from './rules.js';
import {rateRoleFor} from '../coverage/engine.js';

// Staffing eligibility only; actual hours, breaks and overtime remain operational checks.
export function essentialCoverageIssues({period,entries=[],people=[]}){
 const active=people.filter(p=>p.status==='active');
 const issues=[];
 for(const date of monthDates(period)){
  const assigned=new Map(entries.filter(e=>e.date===date).map(e=>[e.uid,e.type]));
  const working=active.filter(p=>{
   const own=assigned.get(p.uid), linked=assigned.get(p.accountUid);
   return own!=='leave'&&linked!=='leave'&&(own??linked)==='work';
  });
  for(const shift of ['manha','noite']){
   if(!working.some(p=>{const profile=p.professional||p;return profile.sector==='cozinha'&&profile.shift===shift&&['cook','head_cook'].includes(rateRoleFor(p));}))
    issues.push(date+' · Cozinha '+(shift==='manha'?'manhã':'noite')+' · Falta cozinheiro');
  }
  if(!working.some(p=>['manager','submanager'].includes(rateRoleFor(p))))issues.push(date+' · Falta gerente ou subgerente responsável');
 }
 return issues;
}
