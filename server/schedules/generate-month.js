import {fixedResponsibilities} from './fixed-responsibility.js';
import {fiveTwoWeeks,fiveTwoSundays,validateFiveTwoRoster} from './five-two.js';
import {essentialCoverageIssues} from './essential-coverage.js';
import {rateRoleFor} from '../coverage/engine.js';
import {shiftsOperatingOn} from './operating-days.js';

// Fill missing choices first, then improve unlocked choices. Never change published
// boundary weeks, approved absences, explicitly locked Sundays or existing journeys.
export function generateMonth({period,roster,people,lockedWeeks=[],policy={},reconcile,rates={},individualRates={},requirements=[]}){
 const active=people.filter(p=>p.status==='active');
 const weeks=fiveTwoWeeks(period),sundays=fiveTwoSundays(period);
 let next={...roster,sundayPolicy:'replacement',weekly:Object.fromEntries(weeks.map(w=>[w,{...roster.weekly?.[w]}])),sundays:{...roster.sundays},sundayFixed:{...roster.sundayFixed}};
 const locked=new Set(lockedWeeks),lockedSunday=new Set(roster.lockedSundays||[]);
 const profile=p=>p.professional||p;
 const preferred=p=>{const d=p.fixedWeekday;return Number.isInteger(d)&&d>=1&&d<=6?Math.min(4,d-1):null;};
 const score=r=>{
  const result=reconcile(r);
  const entries=result.entries.filter(e=>e.date.startsWith(period));
  const critical=essentialCoverageIssues({period,entries,people:active,operatingExceptions:policy.operatingExceptions}).length;
  let cost=0;
  const map=new Map(active.map(p=>[p.uid,p]));
  const days=new Map(),workersByDay=new Map();
  for(const e of entries){if(e.type!=='work')continue;const p=map.get(e.uid);if(!p)continue;const key=e.date+'|'+(e.journey?.shift||profile(p).shift)+'|'+(profile(p).sector==='cozinha'?'cozinha':'frente');days.set(key,(days.get(key)||0)+1);const workers=workersByDay.get(e.date)||[];workers.push({person:p,shift:e.journey?.shift||profile(p).shift});workersByDay.set(e.date,workers);}
  for(const date of [...new Set(entries.map(e=>e.date))]){
   const weekday=new Date(date+'T12:00:00Z').getUTCDay();
   for(const rule of requirements.filter(rule=>rule.weekday===weekday&&rule.skill)){
    const shifts=shiftsOperatingOn(date,policy.operatingExceptions);
    if(!shifts.length)continue;
    const qualified=(workersByDay.get(date)||[]).filter(({person,shift})=>shifts.includes(shift)&&profile(person).sector===rule.sector&&(profile(person).certifications||[]).includes(rule.skill));
    cost+=Math.max(0,rule.minimum-qualified.length)*5;
   }
   const peak=weekday===0||weekday===6||(policy.holidays||[]).includes(date)||(policy.peakPeriods||[]).some(p=>p.start<=date&&date<=p.end);
   for(const shift of shiftsOperatingOn(date,policy.operatingExceptions))for(const sector of ['cozinha','frente']){
    const min=sector==='cozinha'?(peak?4:3):(peak?3:policy.frontWeekdayMinimum??0);
    cost+=Math.max(0,min-(days.get(date+'|'+shift+'|'+sector)||0));
   }
  }
  let preferences=0;
  for(const p of active){const pair=preferred(p);if(pair!==null)for(const w of weeks)if(next.weekly[w]?.[p.uid]!==undefined&&r.weekly[w]?.[p.uid]!==pair)preferences++;}
  // Avoid moving an existing reviewed journey onto a day off.
  const work=new Set(result.entries.filter(e=>e.type==='work').map(e=>e.uid+'|'+e.date));
  const lost=(roster.journeys||[]).filter(j=>!work.has(j.uid+'|'+j.date)).length;
  const fixed=fixedResponsibilities({period,entries,people:active,policy,rates,individualRates});
  const unavailable=fixed.filter(r=>r.status==='fixed_unavailable').length;
  const fees=fixed.filter(r=>r.status==='fixed_planned').reduce((sum,r)=>sum+(r.estimate??0),0);
  return result.conflicts.length*1000000+lost*1000000+critical*10000+unavailable*100+cost*20+Math.min(fees/100,99)+preferences;
 };
 const choose=options=>{let best=next,bestScore=Infinity;for(const r of options){const value=score(r);if(value<bestScore){best=r;bestScore=value;}}next=best;};
 const ordered=[...active].sort((a,b)=>Number(['cook','head_cook','manager','submanager'].includes(rateRoleFor(b)))-Number(['cook','head_cook','manager','submanager'].includes(rateRoleFor(a)))||a.uid.localeCompare(b.uid));
 for(const p of ordered){
  for(const w of weeks){if(locked.has(w)||Number.isInteger(next.weekly[w][p.uid]))continue;const pref=preferred(p);next.weekly[w][p.uid]=pref??0;}
  if(!Number.isInteger(next.sundayFixed[p.uid]))next.sundayFixed[p.uid]=[p.sundayFixedWeekday,p.fixedWeekday,1].find(d=>Number.isInteger(d)&&d>=1&&d<=6);
  if(!next.sundays[p.uid]&&!lockedSunday.has(p.uid)&&sundays.length)choose(sundays.map(date=>({...next,sundays:{...next.sundays,[p.uid]:date}})));
 }
 // Two bounded passes; deterministic and fast enough for a restaurant-sized team.
 for(let pass=0;pass<2;pass++)for(const p of ordered){
  if(!lockedSunday.has(p.uid))choose([next,...sundays.map(date=>({...next,sundays:{...next.sundays,[p.uid]:date}}))]);
  // Keep the regular pair consistent across the month; leave locked boundary weeks alone.
  choose([next,...[0,1,2,3,4].map(pair=>({...next,weekly:Object.fromEntries(weeks.map(w=>[w,locked.has(w)?next.weekly[w]:{...next.weekly[w],[p.uid]:pair}]))}))]);
 }
 const result=reconcile(next);
 const issues=validateFiveTwoRoster({period,roster:next,members:active,complete:true});
 if(result.conflicts.length)issues.push('Conflito com uma semana compartilhada.');
 const work=new Set(result.entries.filter(e=>e.type==='work').map(e=>e.uid+'|'+e.date));
 if((roster.journeys||[]).some(j=>!work.has(j.uid+'|'+j.date)))issues.push('Uma jornada planejada ficaria em dia de folga.');
 return {roster:next,issues,essential:essentialCoverageIssues({period,entries:result.entries,people:active,operatingExceptions:policy.operatingExceptions})};
}
