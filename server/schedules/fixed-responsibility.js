import {rateRoleFor} from '../coverage/engine.js';
import {validJourneyHours} from './planned-journey.js';
import {shiftsOperatingOn} from './operating-days.js';
import {recurringDayMatches} from './recurring-coverage.js';
const profile=p=>p.professional||p;
const away=e=>['off','monthly_sunday','leave'].includes(e?.type);
const manager=p=>['manager','submanager'].includes(rateRoleFor(p));
const cook=p=>['cook','head_cook'].includes(rateRoleFor(p));
const compatible=(a,b)=>manager(a)?manager(b):cook(a)?cook(b)&&profile(b).sector==='cozinha':profile(a).sector===profile(b).sector&&rateRoleFor(a)===rateRoleFor(b);
const slot=h=>({start:h.start,end:h.end,breakStart:h.breakStart??null,breakEnd:h.breakEnd??null});
export function fixedResponsibilities({period,entries=[],people=[],policy={},rates={},individualRates={}}){
 const active=people.filter(p=>p.status==='active'), rules=[...(policy.recurring||[]).filter(r=>r.planning===true)];
 const managers=active.filter(p=>rateRoleFor(p)==='manager'), deputies=active.filter(p=>rateRoleFor(p)==='submanager');
 if(managers.length===1&&deputies.length===1)for(const [a,b] of [[managers[0],deputies[0]],[deputies[0],managers[0]]])if(!rules.some(r=>r.absentId===a.uid&&r.coverId===b.uid))rules.push({absentId:a.uid,coverId:b.uid,paid:policy.managementPaid??null});
 const find=(p,date)=>entries.find(e=>(e.uid===p.uid||e.uid===p.accountUid)&&e.date===date&&e.type==='leave')||entries.find(e=>(e.uid===p.uid||e.uid===p.accountUid)&&e.date===date);
 const dates=[...new Set(entries.filter(e=>e.date.startsWith(period+'-')).map(e=>e.date))].sort(),rows=[];
 for(const date of dates)for(const rule of rules){
  const a=active.find(p=>p.uid===rule.absentId),b=active.find(p=>p.uid===rule.coverId);
  if(!a||!away(find(a,date))||!recurringDayMatches(rule,date)||!shiftsOperatingOn(date,policy.operatingExceptions).includes(profile(a).shift))continue;
  const weekday=new Date(date+'T12:00:00Z').getUTCDay(),special=weekday===0||(policy.holidays||[]).includes(date),day=special?'dom':['dom','seg','ter','qua','qui','sex','sab'][weekday];
  const target=policy.operatingHours?.[special?'sunday':'weekdays']?.[profile(a).shift]||profile(a).availability?.find(h=>h.day===day);
  const hoursFor=p=>find(p,date)?.journey||profile(p).availability?.find(h=>h.day===day);
  const e=b&&find(b,date),habitual=b&&hoursFor(b);
  const alternatives=active.filter(p=>p.uid!==a.uid&&p.uid!==rule.coverId&&compatible(a,p)&&find(p,date)?.type==='work'&&validJourneyHours(hoursFor(p))).map(p=>({staffId:p.uid,name:p.name||p.uid,first:slot(hoursFor(p)),estimate:rule.paid===false?0:rule.paid===true?individualRates[p.uid]?.amount??rates[rateRoleFor(p)]??null:null})).sort((x,y)=>(x.estimate??Infinity)-(y.estimate??Infinity)||x.name.localeCompare(y.name,'pt-BR'));
  const reason=!b?'Substituto inativo ou não cadastrado':!compatible(a,b)?'Função incompatível':e?.type!=='work'?'Substituto em folga, afastado ou não escalado':!validJourneyHours(target)||!validJourneyHours(habitual)?'Horários ou intervalos não confirmados':null;
  const id='fixed:'+date+':'+a.uid+':'+rule.coverId;
  if(rows.some(r=>r.id===id))continue;
  rows.push({id,date,alternatives,staffId:rule.coverId,name:b?.name||'Substituto indisponível',absentId:a.uid,absentName:a.name||a.uid,shift:profile(a).shift||null,sector:profile(a).sector||null,status:reason?'fixed_unavailable':'fixed_planned',reason:reason||'Responsabilidade prevista; execução exige validação de jornada e aceite.',first:validJourneyHours(habitual)?slot(habitual):null,second:validJourneyHours(target)?slot(target):null,estimate:rule.paid===false?0:rule.paid===true&&b?individualRates[b.uid]?.amount??rates[rateRoleFor(b)]??null:null});
 }
 for(const row of rows.filter(r=>r.status==='fixed_planned'))if(rows.filter(r=>r.status==='fixed_planned'&&r.date===row.date&&(r.staffId===row.staffId||r.absentId===row.absentId)).length>1){row.conflict=true;}
 return rows.map(r=>r.conflict?{...r,status:'fixed_unavailable',reason:'Mais de uma indicação para o mesmo colaborador ou ausência; escolha uma responsabilidade.'}:r);
}
