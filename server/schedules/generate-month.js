import {recurringCoverageForecast} from './recurring-coverage.js';
import {fixedResponsibilities} from './fixed-responsibility.js';
import {fiveTwoWeeks,fiveTwoSundays,shiftScheduleDate,validateFiveTwoRoster} from './five-two.js';
import {essentialCoverageIssues} from './essential-coverage.js';
import {evaluateOperationalDay} from '../coverage/operational.js';
import {minutes,rateRoleFor} from '../coverage/engine.js';
import {monthDates,weekKey} from './rules.js';
import {validJourneyHours} from './planned-journey.js';
import {shiftsOperatingOn} from './operating-days.js';

const profile=p=>p.professional||p;
const manager=p=>['manager','submanager'].includes(rateRoleFor(p));
const cook=p=>['cook','head_cook'].includes(rateRoleFor(p));
const weekday=date=>new Date(date+'T12:00:00Z').getUTCDay();
const duration=(start,end)=>{const a=minutes(start),b=minutes(end);return a==null||b==null?0:(b-a+1440)%1440;};
const keyOf=e=>e.uid+'|'+e.date;
const teamKey=p=>{
 const {sector,shift}=profile(p);
 if(!['manha','noite'].includes(shift))return null;
 if(sector==='cozinha')return shift+'|cozinha';
 if(['frente','atendimento','caixa','apoio','gestao'].includes(sector))return shift+'|frente';
 return null;
};
const ZERO_DAY={essential:0,worstShift:0,operational:0,blocked:0,unknownRates:0,fees:0,minimumGaps:[]};

function headcountGap(row,target,eligible){
 const a=minutes(target?.start), length=duration(target?.start,target?.end);
 const people=row.people.filter(eligible);
 if(!length)return Math.max(0,target.minimum-people.length)*60;
 const end=a+length;
 const spans=people.flatMap(person=>{
  const h=person.hours,start=minutes(h?.start), span=duration(h?.start,h?.end);
  if(start===null||!span)return [];
  const pause=minutes(h?.breakStart),pauseLength=duration(h?.breakStart,h?.breakEnd);
  return [-1440,0,1440].flatMap(offset=>{
   const from=start+offset,to=from+span;
   if(to<=a||from>=end)return [];
   if(pause!==null&&pauseLength){
    const breakStart=from+(pause-start+1440)%1440;
    if(from<breakStart&&breakStart<to&&breakStart+pauseLength<=to)return [[from,breakStart],[breakStart+pauseLength,to]];
   }
   return [[from,to]];
  });
 });
 const points=[a,...new Set(spans.flat().filter(t=>t>a&&t<end)),end].sort((x,y)=>x-y);
 return points.slice(1).reduce((gap,to,index)=>{
  const from=points[index],count=spans.filter(([start,end])=>start<=from&&end>=to).length;
  return gap+(to-from)*Math.max(0,target.minimum-count);
 },0);
}

// Score a plan, not a payroll commitment: a fixed nomination that cannot be
// executed must not make either shift look staffed in a generated roster.
function makeDayScorer({period,people,policy,requirements,rates,individualRates,plans}){
 const byId=new Map(people.map(p=>[p.uid,p]));
 const managers=new Set(people.filter(manager).map(p=>p.uid));
 const cooks=new Set(people.filter(cook).map(p=>p.uid));
 const dates=monthDates(period);
 const dateRules=new Map(dates.map(date=>{
  const holiday=(policy.holidays||[]).includes(date);
  const dow=weekday(date);
  const strong=(policy.strongPeaks||[]).includes(date);
  const busy=strong||holiday||dow===0||dow===6||(policy.peakPeriods||[]).some(p=>p.start<=date&&date<=p.end);
  const open=shiftsOperatingOn(date,policy.operatingExceptions);
  const fixedRules=(policy.recurring||[]).filter(rule=>rule.planning===true&&(!rule.weekdays||rule.weekdays.includes(dow)));
  return [date,{holiday,busy,strong,open,prev:shiftScheduleDate(date,-1),next:shiftScheduleDate(date,1),
   hours:policy.operatingHours?.[holiday||dow===0?'sunday':'weekdays']||{},
   fixedRules,canHaveFixed:fixedRules.length>0||managers.size===2,cache:new Map(),operationalCache:new Map()}];
 }));
 const adjacentDates=[shiftScheduleDate(dates[0],-1),shiftScheduleDate(dates.at(-1),1)];
 const adjacentEntries=new Map();
 for(const date of adjacentDates){
  const official=plans.filter(p=>p.period===date.slice(0,7)&&p.status==='published'&&!p.archivedAt)
   .sort((a,b)=>(b.revision||0)-(a.revision||0))[0];
  adjacentEntries.set(date,(official?.entries||[]).filter(e=>e.date===date));
 }
 const empty=[];
 const forDate=(date,groups)=>(date.startsWith(period)?groups.get(date):adjacentEntries.get(date))||empty;
 const signatures=new WeakMap();
 const signature=entries=>{
  if(!signatures.has(entries))signatures.set(entries,JSON.stringify(entries.map(e=>[e.uid,e.type,e.journey?.shift,e.journey?.start,e.journey?.end,e.journey?.breakStart,e.journey?.breakEnd,e.journey?.recurringFor])));
  return signatures.get(entries);
 };
 return (date,groups)=>{
  const context=dateRules.get(date);
  if(!context.open.length)return ZERO_DAY;
  const entries=forDate(date,groups),dayKey=signature(entries);
  const cacheKey=context.fixedRules.length>0?[context.prev,date,context.next].map(d=>signature(forDate(d,groups))).join('|'):dayKey;
  if(context.cache.has(cacheKey))return context.cache.get(cacheKey);
  const byWorker=new Map();
  for(const e of entries)if(e.type==='leave'||!byWorker.has(e.uid))byWorker.set(e.uid,e);
  const entry=p=>[byWorker.get(p.uid),byWorker.get(p.accountUid)].find(e=>e?.type==='leave')||byWorker.get(p.uid)||byWorker.get(p.accountUid);
  const work=people.filter(p=>entry(p)?.type==='work');
  const onShift=(p,shift)=>{const h=entry(p)?.journey;return (validJourneyHours(h)?h.shift:profile(p).shift)===shift;};
  const occupied=(p,slot)=>p.hours?.start<=slot.start&&p.hours?.end>=slot.end;
  const kitchenOn=shift=>work.some(p=>onShift(p,shift)&&profile(p).sector==='cozinha'&&cooks.has(p.uid));
  const missingEssential=context.open.filter(shift=>!kitchenOn(shift)).length+(work.some(p=>managers.has(p.uid))?0:1);
  let dayScore=context.operationalCache.get(dayKey);
  if(!dayScore){
   const evaluation=evaluateOperationalDay({date,entries,people,policy,requirements});
   let operational=0,worstShift=0;
   const minimumGaps=[];
   for(const row of evaluation.shifts){
    const minimum=row.sector==='cozinha'?(context.busy?4:3):context.busy?3:policy.frontWeekdayMinimum??0;
    const target={...(context.hours[row.shift]||row.window),minimum};
    const gap=headcountGap(row,target,p=>row.sector!=='frente'||policy.countManagement!==false||!managers.has(p.uid));
    const severity=gap/60 + row.roleGap*4 + row.missingHours;
    operational+=severity;
    worstShift=Math.max(worstShift,severity);
    if(gap>0)minimumGaps.push({date,shift:row.shift,sector:row.sector,minimum});
   }
   for(const interval of evaluation.intervals){
    // Headcount above uses the configured operating window, including breaks.
    if(interval.kind==='headcount')continue;
    operational+=interval.deficit*duration(interval.start,interval.end)/60*(interval.skill?3:1);
   }
   if(context.strong){
    const dow=context.holiday?0:weekday(date);
    const inDay=rule=>rule.weekday===dow&&rule.sector==='cozinha'&&rule.skill==='montagem';
    const explicit=requirements.filter(inDay);
    const windows=evaluation.shifts.filter(row=>row.sector==='cozinha').map(row=>context.hours[row.shift]||row.window)
     .filter(h=>h?.start<h?.end);
    if(windows.length){
     const points=[...new Set([...explicit,...windows].flatMap(h=>[h.start,h.end]))].sort();
     const rules=points.slice(1).flatMap((end,i)=>{
      const start=points[i];
      const minimum=Math.max(...explicit.filter(r=>r.start<=start&&r.end>=end).map(r=>r.minimum),
       windows.some(h=>h.start<=start&&h.end>=end)?3:0);
      return minimum?[{weekday:dow,sector:'cozinha',skill:'montagem',start,end,minimum}]:[];
     });
     const peak=evaluateOperationalDay({date,entries,people,policy,requirements:[...requirements.filter(r=>!inDay(r)),...rules]});
     const montageCost=result=>result.intervals.filter(i=>i.sector==='cozinha'&&i.skill==='montagem')
      .reduce((sum,i)=>sum+i.deficit*duration(i.start,i.end)/60*3,0);
     operational+=montageCost(peak)-montageCost(evaluation);
    }else operational+=6;
   }
   dayScore={shifts:evaluation.shifts.map(({shift,sector,people})=>({shift,sector,people})),operational,worstShift,minimumGaps};
   context.operationalCache.set(dayKey,dayScore);
  }
  let blocked=0,unknownRates=0,fees=0;
  const coveredStaff=new Set();
  const fixed=context.canHaveFixed?fixedResponsibilities({period,entries,people,policy,rates,individualRates}):[];
  const rows=[...new Map(fixed.map(row=>[row.absentId,row])).values()];
  for(const row of rows){
   const team=dayScore.shifts.find(r=>r.shift===row.shift&&r.sector===(row.sector==='cozinha'?'cozinha':'frente'));
   if(row.sector==='cozinha'&&row.second&&team?.people.some(p=>cooks.has(p.uid)&&occupied(p,row.second)))continue;
   const options=[...(row.status==='fixed_planned'?[row]:[]),...(row.alternatives||[])];
   const viable=options.find(option=>{
    const p=byId.get(option.staffId), first=option.first,target=row.second;
    if(!p||!first||!target||coveredStaff.has(p.uid))return false;
    const same=onShift(p,row.shift);
    if(same&&first.start<=target.start&&first.end>=target.end)return true;
    if(!cooks.has(p.uid)||row.sector!=='cozinha')return false;
    // Reuse the configured mode, origin staffing and neighboring-rest guards.
    const rule=context.fixedRules.find(rule=>rule.absentId===row.absentId&&rule.coverId===row.staffId);
    if(!rule)return false;
    const forecast=recurringCoverageForecast({period,entries:[...forDate(context.prev,groups),...entries,...forDate(context.next,groups)],
     people,plans,policy:{...policy,recurring:[{...rule,coverId:p.uid,weekdays:[weekday(date)]}]},rates,individualRates,today:date});
    return forecast.some(f=>f.date===date&&['ready','extra_review','scheduled','covered'].includes(f.state));
   });
   if(!viable){
    blocked++;
    // An unavailable execution may still be a meaningful named responsibility.
    if(row.status!=='fixed_planned')blocked++;
   }
   if(viable||row.status==='fixed_planned'){
    if(viable)coveredStaff.add(viable.staffId);
    const amount=(viable||row).estimate;
    if(amount==null)unknownRates++;
    else fees+=amount;
   }
  }
  const score={essential:missingEssential,operational:dayScore.operational,worstShift:dayScore.worstShift,minimumGaps:dayScore.minimumGaps,blocked,unknownRates,fees};
  context.cache.set(cacheKey,score);
  return score;
 };
}

const better=(a,b)=>a.some((value,index)=>value!==b[index]&&value<b[index]&&a.slice(0,index).every((v,i)=>v===b[i]));
const preferred=p=>{const d=p.fixedWeekday;return Number.isInteger(d)&&d>=1&&d<=6?Math.min(4,d-1):null;};

// Fill missing choices first, then improve unlocked choices. Never change published
// boundary weeks, approved absences, explicitly locked Sundays or existing journeys.
export function generateMonth({period,roster,people,lockedWeeks=[],policy={},reconcile,rates={},individualRates={},requirements=[],plans=[]}){
 const active=people.filter(p=>p.status==='active');
 const days=monthDates(period);
 if(!days.length)return {roster,issues:['Mês inválido.'],essential:[]};
 const weeks=fiveTwoWeeks(period),sundays=fiveTwoSundays(period);
 let next={...roster,sundayPolicy:'replacement',weekly:Object.fromEntries(weeks.map(w=>[w,{...roster.weekly?.[w]}])),sundays:{...roster.sundays},sundayFixed:{...roster.sundayFixed}};
 const locked=new Set(lockedWeeks),lockedSunday=new Set(roster.lockedSundays||[]);
 const scoreDay=makeDayScorer({period,people:active,policy,requirements,rates,individualRates,plans});
 const groupEntries=result=>{
  const groups=new Map();
  for(const e of result.entries){
   if(!e.date.startsWith(period))continue;
   const group=groups.get(e.date)||[];
   group.push(e);groups.set(e.date,group);
  }
  return groups;
 };
 const score=r=>{
  const result=reconcile(r),groups=groupEntries(result);
  const work=new Set(result.entries.filter(e=>e.type==='work').map(keyOf));
  const lost=(roster.journeys||[]).filter(j=>!work.has(keyOf(j))).length;
  let essential=0,worstShift=0,operational=0,blocked=0,unknownRates=0,fees=0;
  for(const date of days){
   const d=scoreDay(date,groups);
   essential+=d.essential;worstShift=Math.max(worstShift,d.worstShift);
   operational+=d.operational;blocked+=d.blocked;unknownRates+=d.unknownRates;fees+=d.fees;
  }
  // Count pairs of coworkers assigned a monthly Sunday off on the same open shift.
  // Preference only: never reject an otherwise viable roster or sacrifice coverage.
  let collisions=0;
  const counts=new Map();
  for(const p of active){
   const date=r.sundays[p.uid],team=teamKey(p);
   if(!date||!team||!shiftsOperatingOn(date,policy.operatingExceptions).includes(profile(p).shift))continue;
   const key=date+'|'+team,n=counts.get(key)||0;
   collisions+=n;counts.set(key,n+1);
  }
  let preferences=0;
  for(const p of active){const pair=preferred(p);if(pair!==null)for(const w of weeks)if(r.weekly[w]?.[p.uid]!==pair)preferences++;}
  return [result.conflicts.length,lost,essential,worstShift,operational,blocked,collisions,unknownRates,fees,preferences];
 };
 const choose=options=>{
  if(!options.length)return;
  let best=options[0],bestScore=score(best);
  for(const r of options.slice(1)){const value=score(r);if(better(value,bestScore)){best=r;bestScore=value;}}
  next=best;
 };
 const ordered=[...active].sort((a,b)=>Number(cook(b)||manager(b))-Number(cook(a)||manager(a))||a.uid.localeCompare(b.uid));
 for(const p of ordered){
  for(const w of weeks){if(locked.has(w)||Number.isInteger(next.weekly[w][p.uid]))continue;next.weekly[w][p.uid]=preferred(p)??0;}
  if(!Number.isInteger(next.sundayFixed[p.uid]))next.sundayFixed[p.uid]=[p.sundayFixedWeekday,p.fixedWeekday,1].find(d=>Number.isInteger(d)&&d>=1&&d<=6);
 }
 const sundayOptions=p=>sundays.filter(date=>date!==next.sundays[p.uid]&&!locked.has(weekKey(date)))
  .map(date=>({...next,sundays:{...next.sundays,[p.uid]:date}}));
 const editableSunday=p=>!lockedSunday.has(p.uid)&&(!next.sundays[p.uid]||!locked.has(weekKey(next.sundays[p.uid])));
 for(const p of ordered)if(!next.sundays[p.uid]&&editableSunday(p))choose(sundayOptions(p));
 // Two bounded deterministic passes; unchanged days reuse cache entries.
 for(let pass=0;pass<2;pass++){
  const previous=next;
  for(const p of ordered){
   if(editableSunday(p)&&next.sundays[p.uid])choose([next,...sundayOptions(p)]);
   const choices=[0,1,2,3,4].filter(pair=>weeks.some(w=>!locked.has(w)&&next.weekly[w][p.uid]!==pair));
   if(choices.length)choose([next,...choices.map(pair=>({...next,weekly:Object.fromEntries(weeks.map(w=>[w,locked.has(w)?next.weekly[w]:{...next.weekly[w],[p.uid]:pair}]))}))]);
  }
  if(previous===next)break;
 }
 // A single move may worsen its destination even when a two-person swap helps.
 // Bound the extra work, try operationally relevant pairs first, and retain exact ties.
 const swapBudget=160;
 for(let pass=0;pass<2;pass++){
  const candidates=ordered.filter(p=>next.sundays[p.uid]&&editableSunday(p));
  const pairs=[];
  for(const [i,a] of candidates.entries())for(const b of candidates.slice(i+1)){
   if(next.sundays[a.uid]===next.sundays[b.uid])continue;
   const priority=Number(teamKey(a)!==teamKey(b))+Number(cook(a)||cook(b)||manager(a)||manager(b));
   pairs.push({a,b,priority});
  }
  pairs.sort((a,b)=>b.priority-a.priority);
  const previous=next;
  const options=pairs.slice(0,swapBudget).map(({a,b})=>({...next,sundays:{...next.sundays,[a.uid]:next.sundays[b.uid],[b.uid]:next.sundays[a.uid]}}));
  choose([next,...options]);
  if(previous===next)break;
 }
 const result=reconcile(next);
 const issues=validateFiveTwoRoster({period,roster:next,members:active,complete:true});
 if(result.conflicts.length)issues.push('Conflito com uma semana compartilhada.');
 const work=new Set(result.entries.filter(e=>e.type==='work').map(keyOf));
 if((roster.journeys||[]).some(j=>!work.has(keyOf(j))))issues.push('Uma jornada planejada ficaria em dia de folga.');
 const groups=groupEntries(result);
 const minimumGaps=sundays.flatMap(date=>scoreDay(date,groups).minimumGaps);
 return {roster:next,issues,essential:essentialCoverageIssues({period,entries:result.entries,people:active,operatingExceptions:policy.operatingExceptions}),minimumGaps};
}
