import {minutes,rateRoleFor,checkDoubleShift} from '../coverage/engine.js';
import {validJourneyHours} from './planned-journey.js';
import {shiftsOperatingOn} from './operating-days.js';

const days=['dom','seg','ter','qua','qui','sex','sab'];
const weekday=date=>new Date(date+'T12:00:00Z').getUTCDay();
const profile=p=>p.professional||p;
const cook=p=>p.status==='active'&&profile(p).sector==='cozinha'&&['cook','head_cook'].includes(rateRoleFor(p));
const away=e=>['off','monthly_sunday','leave'].includes(e?.type);
const nextDate=(date,offset)=>new Date(Date.parse(date+'T12:00:00Z')+offset*86400000).toISOString().slice(0,10);
export const recurringDayMatches=(rule,date)=>rule.weekdays===undefined||rule.weekdays.includes(weekday(date));
export function validRecurringOptions(rule){
 return (rule.mode===undefined||['move','additional','smart'].includes(rule.mode))&& (rule.planning===undefined||typeof rule.planning==='boolean')&&
 (rule.weekdays===undefined||Array.isArray(rule.weekdays)&&rule.weekdays.length>0&&rule.weekdays.length<=7&&new Set(rule.weekdays).size===rule.weekdays.length&&rule.weekdays.every(d=>Number.isInteger(d)&&d>=0&&d<=6));
}
function entryFor(entries,p,date){
 const own=entries.find(e=>e.uid===p.uid&&e.date===date&&e.type==='leave')||entries.find(e=>e.uid===p.uid&&e.date===date);
 const linked=p.accountUid&&(entries.find(e=>e.uid===p.accountUid&&e.date===date&&e.type==='leave')||entries.find(e=>e.uid===p.accountUid&&e.date===date));
 return linked?.type==='leave'?linked:own||linked;
}
function hoursFor(p,date,policy){
 const day=days[(policy.holidays||[]).includes(date)?0:weekday(date)];
 return profile(p).availability?.find(s=>s.day===day);
}
function effectiveShift(p,e){return e?.journey?.shift||profile(p).shift;}
function effectiveHours(p,e,date,policy){return e?.journey||hoursFor(p,date,policy);}
function contains(slot,window){
 return validJourneyHours(slot)&&validJourneyHours(window)&&minutes(slot.start)<=minutes(window.start)&&minutes(slot.end)>=minutes(window.end);
}
function shiftHours(p,date,policy){
 const kind=weekday(date)===0||(policy.holidays||[]).includes(date)?'sunday':'weekdays';
 return policy.operatingHours?.[kind]?.[profile(p).shift]||hoursFor(p,date,policy);
}
function describeHours(p,date,policy){
 const kind=weekday(date)===0||(policy.holidays||[]).includes(date)?'sunday':'weekdays';
 const configured=policy.operatingHours?.[kind]?.[profile(p).shift];
 const slot=configured||hoursFor(p,date,policy);
 const source=configured?'Funcionamento':'Ficha de '+(p.name||'colaborador');
 if(!slot)return source+' · horário não cadastrado.';
 return source+' · '+['start','breakStart','breakEnd','end'].map(k=>slot[k]||'não informado').join(' / ')+' (entrada, início e fim da pausa, saída).';
}
function checkRest({cover,date,hours,entries,plans,policy,period}){
 for(const offset of [-1,1]){
  const other=nextDate(date,offset);
  const source=other.startsWith(period)?entries:(plans||[]).find(p=>p.period===other.slice(0,7)&&p.status==='published'&&!p.archivedAt)?.entries||[];
  const e=entryFor(source,cover,other);
  if(!e)return 'Confira a jornada do dia vizinho na escala oficial.';
  if(away(e))continue;
  const h=effectiveHours(cover,e,other,policy);
  if(e.type!=='work'||!validJourneyHours(h))return 'Horário de descanso do dia vizinho não confirmado.';
  const rest=offset<0?1440-minutes(h.end)+minutes(hours.start):1440-minutes(hours.end)+minutes(h.start);
  if(rest<660)return 'Descanso entre jornadas inferior a 11 horas.';
 }
 return null;
}
function assessMode({rule,date,period,entries,people,plans,policy,skipRest=false}){
 const absent=people.find(p=>p.uid===rule.absentId),cover=people.find(p=>p.uid===rule.coverId);
 if(!absent||absent.status!=='active'||!away(entryFor(entries,absent,date))||!recurringDayMatches(rule,date))return null;
 const shift=profile(absent).shift;
 const open=shiftsOperatingOn(date,policy.operatingExceptions);
 if(!open.includes(shift))return null;
 const target=shiftHours(absent,date,policy);
 const sector=profile(absent).sector==='cozinha'?'cozinha':'frente';
 const info={date,sector,mode:rule.mode||'move',absentId:absent.uid,absentName:absent.name||absent.uid,coverId:rule.coverId,coverName:cover?.name||'Colaborador indisponível',shift,paid:rule.paid??null};
 const blocked=reason=>({...info,state:'blocked',reason});
 if(!cover||cover.status!=='active'||!['manha','noite'].includes(shift))return blocked('Substituto indisponível ou turno não definido.');
 if(rule.mode==='additional'){
  if(profile(cover).sector!==profile(absent).sector&&!(sector==='frente'&&['frente','caixa','apoio','gestao'].includes(profile(cover).sector)))return blocked('Confira se o substituto atua no setor de destino.');
  if(cook(absent)&&!cook(cover))return blocked('O substituto não tem a função de cozinheiro.');
  const entry=entryFor(entries,cover,date);
  if(entry?.type!=='work')return blocked('Substituto em folga ou afastado. Não alteramos a folga automaticamente.');
  if(!validJourneyHours(target))return blocked('Confirme os horários e intervalos do turno de destino. '+describeHours(absent,date,policy));
  const first=effectiveHours(cover,entry,date,policy);
  if(!validJourneyHours(first))return blocked('Confirme a jornada habitual do substituto. '+describeHours(cover,date,policy));
  if(effectiveShift(cover,entry)===shift)return blocked('Substituto já está no turno de destino; confira a falta no quadro.');
  // Only propose a non-overlapping extension. Never credit both overlapping turns.
  const second=first.end>=target.start&&first.end<target.end&&first.start<=target.start?{start:first.end,end:target.end}:
   first.start>=target.start&&first.start<=target.end&&first.end>=target.end&&first.start>target.start?{start:target.start,end:first.start}:null;
  if(!second)return blocked('Não há extensão compatível com os dois turnos.');
  const whole=second.start===target.start&&second.end===target.end;
  const habitualMinutes=minutes(first.end)-minutes(first.start)-(minutes(first.breakEnd)-minutes(first.breakStart));
  const extraMinutes=minutes(second.end)-minutes(second.start)-(whole?minutes(target.breakEnd)-minutes(target.breakStart):0);
  const extra={first:{start:first.start,end:first.end},second,coveredStartRequired:second.start>target.start,
   target:{start:target.start,end:target.end},habitualMinutes,extraMinutes,totalMinutes:habitualMinutes+extraMinutes};
  const extraSlot=whole?{...second,breakStart:target.breakStart,breakEnd:target.breakEnd}:second;
  const review=first.start<second.start?checkDoubleShift({first,second:extraSlot}):checkDoubleShift({first:extraSlot,second:first});
  if(review.state==='blocked')return {...blocked(review.reasons[0]+'. Jornada habitual '+first.start+'–'+first.end+'; reforço '+second.start+'–'+second.end+'.'),extra,planningOnly:true};
  const rest=checkRest({cover,date,hours:{start:second.start<first.start?second.start:first.start,end:second.end>first.end?second.end:first.end},entries,plans,policy,period});
  if(rest)return {...blocked(rest),extra,planningOnly:true};
  return {...info,state:'extra_review',reason:'Reforço adicional a revisar no quadro. Não altera a jornada habitual nem confirma a cobertura automaticamente.',extra};
 }
 if(!cook(absent)||!cook(cover))return blocked('Revisão manual: o remanejamento automático está restrito a cozinheiros ativos.');
 const e=entryFor(entries,cover,date);
 if(e?.type!=='work')return blocked('Substituto em folga, afastado ou não escalado. Procure outro cozinheiro.');
 const otherCooks=people.filter(p=>cook(p)&&p.uid!==cover.uid&&p.uid!==absent.uid);
 const covers=(p,which,window)=>{
  const record=entryFor(entries,p,date);
  return record?.type==='work'&&effectiveShift(p,record)===which&&contains(effectiveHours(p,record,date,policy),window);
 };
 if(!validJourneyHours(target))return blocked('Confirme os horários e intervalos do turno de destino. '+describeHours(absent,date,policy));
 if(otherCooks.some(p=>covers(p,shift,target)))return {...info,state:'covered',reason:'Outro cozinheiro já cobre o turno.'};
 if(effectiveShift(cover,e)===shift&&contains(effectiveHours(cover,e,date,policy),target)){
  return {...info,state:e.journey?.recurringFor===absent.uid?'scheduled':'covered',reason:'Jornada já prevista no turno de destino.'};
 }
 if(e.journey)return blocked('Já existe uma jornada planejada diferente. Revise manualmente.');
 const origin=profile(cover).shift;
 const originHours=shiftHours(cover,date,policy);
 if(!['manha','noite'].includes(origin)||origin===shift||!validJourneyHours(originHours))return blocked('Confira o turno e os horários habituais do substituto. '+describeHours(cover,date,policy));
 if(open.includes(origin)&&!otherCooks.some(p=>covers(p,origin,originHours)))return blocked('Remanejar deixaria o turno de origem sem cozinheiro. Dobra integral exige revisão; não é confirmada automaticamente.');
 const rest=skipRest?null:checkRest({cover,date,hours:target,entries,plans,policy,period});
 if(rest)return blocked(rest);
 return {...info,state:'ready',reason:'Remanejamento possível, sem dupla contagem de jornada.',journey:{uid:cover.uid,date,shift,start:target.start,breakStart:target.breakStart,breakEnd:target.breakEnd,end:target.end,reviewed:true,recurringFor:absent.uid}};
}
function assess(input){
 if(input.rule.mode!=='smart')return assessMode(input);
 const move=assessMode({...input,rule:{...input.rule,mode:'move'}});
 if(!move)return null;
 if(move.state!=='blocked')return {...move,mode:'smart',selectedMode:'move'};
 const extra=assessMode({...input,rule:{...input.rule,mode:'additional'}});
 if(extra?.state==='extra_review')return {...extra,mode:'smart',selectedMode:'additional',moveReason:move.reason};
 return {...move,mode:'smart',selectedMode:null,moveReason:move.reason,additionalReason:extra?.reason||'Reforço não disponível.',...(extra?.extra?{extra:extra.extra}:{})};
}

export function recurringCoverageForecast({period,entries=[],people=[],plans=[],policy={},rates={},individualRates={},today=''}){
 const result=[];
 const dates=[...new Set(entries.filter(e=>e.date.startsWith(period)&&e.date>=today).map(e=>e.date))].sort();
 for(const date of dates)for(const rule of policy.recurring||[]){
  if(rule.planning!==true)continue;
  const row=assess({rule,date,period,entries,people,plans,policy,skipRest:true});
  if(!row)continue;
  const person=people.find(p=>p.uid===rule.coverId);
  const estimate=row.paid===false?0:row.paid===true&&person?individualRates[rule.coverId]?.amount??rates[rateRoleFor(person)]??null:null;
  result.push({...row,estimate});
 }
 // Review consecutive recurring days together, then prune any candidate that
 // fails against the remaining effective schedule. Never invent adjacent shifts.
 const key=r=>r.coverId+'|'+r.date;
 const ready=result.filter(r=>r.state==='ready'||r.state==='extra_review');
 const conflicts=new Map();
 for(const row of ready)conflicts.set(key(row),(conflicts.get(key(row))||0)+1);
 for(const row of ready)if(conflicts.get(key(row))>1){row.state='blocked';row.reason='Duas regras disputam a mesma jornada. Escolha uma cobertura.';delete row.journey;delete row.extra;}
 let changed;
 do{
  changed=false;
  const candidates=new Map(result.filter(r=>r.state==='ready').map(r=>[key(r),r.journey]));
  const projected=entries.map(e=>candidates.has(e.uid+'|'+e.date)?{...e,journey:candidates.get(e.uid+'|'+e.date)}:e);
  for(const row of result.filter(r=>r.state==='ready')){
   const cover=people.find(p=>p.uid===row.coverId);
   const rest=checkRest({cover,date:row.date,hours:row.journey,entries:projected,plans,policy,period});
   if(rest){const rule=(policy.recurring||[]).find(r=>r.planning===true&&r.mode==='smart'&&r.coverId===row.coverId&&r.absentId===row.absentId&&recurringDayMatches(r,row.date));const alternative=rule&&assessMode({rule:{...rule,mode:'additional'},date:row.date,period,entries:projected,people,plans,policy});row.state=alternative?.state==='extra_review'?'extra_review':'blocked';row.reason=row.state==='extra_review'?alternative.reason:rest;row.moveReason=rest;if(alternative){row.additionalReason=alternative.reason;if(alternative.extra)row.extra=alternative.extra;}delete row.journey;changed=true;}
  }
 }while(changed);
 for(const row of result.filter(r=>r.state==='blocked')){
  const original=(policy.recurring||[]).find(r=>r.absentId===row.absentId&&r.coverId===row.coverId&&r.planning===true&&(r.mode||'move')===row.mode&&recurringDayMatches(r,row.date));
  row.alternatives=people.filter(p=>cook(p)&&p.uid!==row.absentId&&p.uid!==row.coverId).filter(p=>
   ['ready','extra_review'].includes(assess({rule:{...original,coverId:p.uid},date:row.date,period,entries,people,plans,policy})?.state)
  ).map(p=>p.name||p.uid);
  row.offDayAlternatives=people.filter(p=>cook(p)&&p.uid!==row.absentId&&p.uid!==row.coverId&&['off','monthly_sunday'].includes(entryFor(entries,p,row.date)?.type)).map(p=>p.name||p.uid);
 }
 return result;
}
// Reevaluate each generated journey against current rules and all OTHER planned journeys.
export function recurringJourneyIssues({period,roster,entries,people,plans,policy}){
 const issues=[];
 for(const j of roster.journeys||[]){
  if(!j.recurringFor)continue;
  const rule=(policy.recurring||[]).find(r=>r.planning===true&&r.mode!=='additional'&&r.absentId===j.recurringFor&&r.coverId===j.uid&&recurringDayMatches(r,j.date));
  const base=entries.map(e=>e.uid===j.uid&&e.date===j.date?{...e,journey:undefined}:e);
  const row=rule&&assess({rule,date:j.date,period,entries:base,people,plans,policy});
  if(row?.state!=='ready'||!['shift','start','breakStart','breakEnd','end'].every(k=>row.journey[k]===j[k]))issues.push(j.date+' · Cobertura fixa precisa ser revista.');
 }
 return issues;
}

// A published reinforcement is a snapshot of an independently approved proposal.
// Only whole, non-overlapping destination shifts may satisfy the essential staffing gate.
export function verifiedRecurringReinforcements({plan,people=[],plans=[],policy={},proposals=[],approvedLeaves=[]}){
 if(!plan?.id||!Number.isInteger(plan.revision))return [];
 const entries=[...(plan.entries||[]),...approvedLeaves.map(r=>({uid:r.uid,date:r.date,type:'leave'}))];
 const all=proposals.filter(p=>p.operational&&p.status==='approved'&&p.planId===plan.id&&p.planRevision===plan.revision);
 const candidates=[];
 for(const p of all){
  if(typeof p.id!=='string'||typeof p.date!=='string'||!p.date.startsWith(plan.period+'-')||!p.first||!p.second||p.sector!=='cozinha'||!p.legalReviewConfirmed||!p.consentVerified||!p.decidedBy||p.decidedBy===p.createdBy||(!p.acceptedAt&&(!p.consentPending||String(p.consentEvidence||'').trim().length<10)))continue;
  const cover=people.find(person=>person.uid===p.staffId);
  if(!cover||!cook(cover)||(cover.accountUid||null)!==(p.accountUid||null))continue;
  if(all.filter(other=>other.staffId===p.staffId&&other.date===p.date).length!==1)continue;
  if(entries.some(e=>e.date===p.date&&e.type==='leave'&&(e.uid===cover.uid||e.uid===cover.accountUid)))continue;
  const rules=(policy.recurring||[]).filter(rule=>rule.planning===true&&['additional','smart'].includes(rule.mode)&&rule.coverId===p.staffId&&recurringDayMatches(rule,p.date));
  for(const rule of rules){
   const absent=people.find(person=>person.uid===rule.absentId);
   if(!absent||!cook(absent)||profile(absent).shift!==p.shift)continue;
   const row=assessMode({rule:{...rule,mode:'additional'},date:p.date,period:plan.period,entries,people,plans,policy});
   if(row?.state!=='extra_review'||row.extra.coveredStartRequired||row.extra.second.start!==row.extra.target.start||row.extra.second.end!==row.extra.target.end)continue;
   if(!['start','end'].every(key=>row.extra.first[key]===p.first[key]&&row.extra.second[key]===p.second[key]))continue;
   const target=shiftHours(absent,p.date,policy);
   if(p.second.breakStart!==target.breakStart||p.second.breakEnd!==target.breakEnd)continue;
   candidates.push({id:p.id,date:p.date,staffId:p.staffId,name:cover.name||cover.uid,absentId:absent.uid,shift:p.shift,
    sector:p.sector,first:row.extra.first,second:{...row.extra.second,breakStart:target.breakStart,breakEnd:target.breakEnd}});
   break;
  }
 }
 // Compare the adjacent day's full span, including other approved additional work.
 // An unresolved adjacent approval is treated conservatively, not ignored.
 return candidates.filter(r=>{
  const cover=people.find(p=>p.uid===r.staffId);
  const start=[r.first.start,r.second.start].sort()[0],end=[r.first.end,r.second.end].sort().at(-1);
  for(const offset of [-1,1]){
   const other=nextDate(r.date,offset);
   const neighbouring=other.startsWith(plan.period)?plan:plans.find(p=>p.period===other.slice(0,7)&&p.status==='published'&&!p.archivedAt);
   const base=entryFor(neighbouring===plan?entries:neighbouring?.entries||[],cover,other);
   if(!base)return false;
   const additions=neighbouring===plan?all.filter(p=>p.staffId===r.staffId&&p.date===other): (neighbouring?.coverageReinforcements||[]).filter(p=>p.staffId===r.staffId&&p.date===other);
   const hours=away(base)?null:effectiveHours(cover,base,other,policy);
   if(!away(base)&&!validJourneyHours(hours))return false;
   if(!hours&&!additions.length)continue;
   const starts=[...(hours?[hours.start]:[]),...additions.map(p=>p.second?.start)],ends=[...(hours?[hours.end]:[]),...additions.map(p=>p.second?.end)];
   if([...starts,...ends].some(v=>minutes(v)===null))return false;
   const otherStart=starts.sort()[0],otherEnd=ends.sort().at(-1);
   if((offset<0?1440-minutes(otherEnd)+minutes(start):1440-minutes(end)+minutes(otherStart))<660)return false;
  }
  return true;
 });
}
