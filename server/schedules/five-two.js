import {validPlannedJourneys} from './planned-journey.js';
import {hasSpecialDayOff} from './operating-days.js';
import {monthDates, weekKey} from './rules.js';

export function sundayFixedWeekday(person) {
 return person.sundayFixedWeekday === undefined ? person.fixedWeekday : person.sundayFixedWeekday;
}

export const FIVE_TWO_PAIRS = ['Seg + Ter', 'Ter + Qua', 'Qua + Qui', 'Qui + Sex', 'Sex + Sáb'];

export function shiftScheduleDate(date, days) {
 const value = new Date(date + 'T12:00:00Z');
 value.setUTCDate(value.getUTCDate() + days);
 return value.toISOString().slice(0, 10);
}

export function fiveTwoWeeks(period) {
 return [...new Set(monthDates(period).map(weekKey))];
}

export function fiveTwoSundays(period) {
 return monthDates(period).filter(date => new Date(date + 'T12:00:00Z').getUTCDay() === 0);
}

export function fiveTwoPair(roster, week, uid) {
 return roster.weekly[week]?.[uid] ?? null;
}

export function fiveTwoEntries({period, members, roster, approvedLeaves = [], timeOffExceptions = [], dates = monthDates(period)}) {
 const journeys=new Map((roster.journeys||[]).map(value=>[value.uid+'|'+value.date,value]));
 const approved = new Set(approvedLeaves.map(leave => leave.uid + '|' + leave.date));
 return dates.flatMap(date => {
  const week = weekKey(date);
  const day = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
  return members.map(member => {
   const pair = fiveTwoPair(roster, week, member.uid);
   const sunday = roster.sundays[member.uid];
   const sundayWeek = roster.sundayPolicy === 'replacement' && sunday === shiftScheduleDate(week,6);
   const fixed = roster.sundayFixed?.[member.uid];
   const off = sundayWeek ? Number.isInteger(fixed)&&day===fixed-1 : pair !== null && (day === pair || day === pair + 1);
   const leave = approved.has(member.uid + '|' + date) || approved.has(member.accountUid + '|' + date);
   const type = leave ? 'leave' : date === roster.sundays[member.uid] ? 'monthly_sunday' : off || hasSpecialDayOff(member,date,timeOffExceptions) ? 'off' : 'work';
   const journey=type==='work'?journeys.get(member.uid+'|'+date):null;
   if(!journey)return {uid:member.uid,date,type};
   const {shift,start,breakStart,breakEnd,end}=journey;
   return {uid:member.uid,date,type,journey:{shift,start,breakStart,breakEnd,end,...(journey.recurringFor?{recurringFor:journey.recurringFor}:{})}};
  });
 });
}

const record = value => value && typeof value === 'object' && !Array.isArray(value);

export function validateFiveTwoRoster({period, roster, members, complete = false}) {
 if(!record(roster) || !record(roster.weekly) || !record(roster.sundays)) return ['Quadro 5×2 inválido.'];
 const weeks = fiveTwoWeeks(period), sundays = fiveTwoSundays(period);
 const ids = new Set(members.map(member => member.uid));
 for(const [week, pairs] of Object.entries(roster.weekly)){
  if(!weeks.includes(week) || !record(pairs) || Object.entries(pairs).some(([uid, pair]) =>
   !ids.has(uid) || !Number.isInteger(pair) || pair < 0 || pair >= FIVE_TWO_PAIRS.length
  )) return ['O quadro contém uma semana, um colaborador ou um par de folgas inválido.'];
 }
 for(const [uid, sunday] of Object.entries(roster.sundays)){
  if(!ids.has(uid) || !sundays.includes(sunday)) return ['O quadro contém um domingo ou colaborador inválido.'];
 }
 if(roster.lockedSundays!==undefined&&(!Array.isArray(roster.lockedSundays)||roster.lockedSundays.length>ids.size||roster.lockedSundays.some(uid=>!ids.has(uid)||!roster.sundays[uid])))return ['Travas de domingo inválidas.'];
 if(roster.sundayPolicy!==undefined&&!['replacement','additional'].includes(roster.sundayPolicy))return ['Política de domingo inválida.'];
 if(roster.sundayFixed!==undefined&&(!record(roster.sundayFixed)||Object.entries(roster.sundayFixed).some(([uid,day])=>!ids.has(uid)||!Number.isInteger(day)||day<1||day>6)))return ['Folga fixa da semana do domingo inválida.'];
 if(roster.journeys!==undefined&&!validPlannedJourneys(roster.journeys,period,members))return ['Confira horários, intervalos e revisão das jornadas planejadas.'];
 if(roster.coverageDecisions!==undefined&&(!record(roster.coverageDecisions)||Object.keys(roster.coverageDecisions).length>1000||Object.entries(roster.coverageDecisions).some(([id,d])=>id.length>300||!record(d)||!['confirmed','dismissed','replaced'].includes(d.state)||d.state==='replaced'&&(typeof d.staffId!=='string'||d.staffId.length>128)||typeof d.fingerprint!=='string'||d.fingerprint.length>2000)))return ['Decisões de cobertura inválidas.'];
 if(!complete) return [];
 return members.flatMap(member => {
  const missing = weeks.filter(week => fiveTwoPair(roster, week, member.uid) === null);
  const name = member.name || member.uid;
  return [
   ...missing.map(week => name + ' precisa de dois dias seguidos de folga na semana de ' + week + '.'),
   ...(!roster.sundays[member.uid] ? [name + ' precisa de um domingo mensal.'] : []),
   ...(roster.sundayPolicy==='replacement'&&!Number.isInteger(roster.sundayFixed?.[member.uid])?[name+' precisa de uma folga fixa na semana do domingo.']:[]),
  ];
 }).slice(0, 40);
}

export function sharedFiveTwoWeeks(period) {
 return fiveTwoWeeks(period).flatMap(week => {
  const dates = Array.from({length:7}, (_, index) => shiftScheduleDate(week,index));
  const adjacent = dates.find(date => !date.startsWith(period));
  return adjacent ? [{week, dates, period:adjacent.slice(0,7)}] : [];
 });
}

export function adjacentFiveTwoPlan(plans,period){
 const candidates=plans.filter(plan=>plan.period===period&&!plan.archivedAt);
 const official=candidates.filter(plan=>plan.status==='published').sort((a,b)=>(b.revision||0)-(a.revision||0))[0];
 if(official)return official;
 const drafts=candidates.filter(plan=>['draft','in_review','approved'].includes(plan.status)&&plan.roster);
 return drafts.length===1?drafts[0]:null;
}

export function inheritBoundaryPairs({period,roster,plans,members}){
 const weekly={...roster.weekly};
 const lockedWeeks=[];
 for(const {week,period:other} of sharedFiveTwoWeeks(period)){
  const adjacent=adjacentFiveTwoPlan(plans,other);
  const pairs=adjacent?.roster?.weekly?.[week];
  if(!pairs||adjacent.status!=='published'&&week.startsWith(period))continue;
  const inherited=Object.fromEntries(members.filter(({uid})=>pairs[uid]!==undefined).map(({uid})=>[uid,pairs[uid]]));
  if(!Object.keys(inherited).length)continue;
  weekly[week]={...weekly[week],...inherited};
  lockedWeeks.push(week);
 }
 return {roster:{...roster,weekly},lockedWeeks};
}

export function reconcileFiveTwo({period, roster, members, plans, approvedLeaves = [], timeOffExceptions = [], dates = monthDates(period)}) {
 const boundaries = new Map();
 const conflicts = [];
 for(const boundary of sharedFiveTwoWeeks(period)){
  const neighbour = adjacentFiveTwoPlan(plans,boundary.period);
  if(!neighbour)continue;
  const published = neighbour.status==='published';
  const {week,dates:weekDates} = boundary;
  const sunday = weekDates.at(-1);
  const ownedSunday = sunday.startsWith(period);
  const sundayOwner = ownedSunday ? roster : neighbour.roster;
  // Before publication the month containing Monday owns the habitual pair.
  const ownPairs=roster.weekly[week], neighbourPairs=neighbour.roster?.weekly?.[week];
  const pair=published||!week.startsWith(period)?{...ownPairs,...neighbourPairs}:{...neighbourPairs,...ownPairs};
  const weekly = {...roster.weekly,[week]:pair};
  const weekRoster = {...roster,weekly,sundays:sundayOwner?.sundays || {},
   sundayFixed:sundayOwner?.sundayFixed || {},sundayPolicy:sundayOwner?.sundayPolicy || 'additional'};
  const officialEntries = new Map((published?neighbour.entries||[]:[]).map(entry => [entry.uid+'|'+entry.date,entry]));
  const generated = [true,false].flatMap(inCurrentMonth=>fiveTwoEntries({
   period,members,roster:weekRoster,approvedLeaves,
   dates:weekDates.filter(date=>date.startsWith(period)===inCurrentMonth),
   timeOffExceptions:inCurrentMonth?timeOffExceptions:[...timeOffExceptions,...(neighbour.timeOffExceptions||[])],
  }));
  for(const entry of generated){
   const key = entry.uid+'|'+entry.date;
   if(entry.date.startsWith(period)||!published){
    boundaries.set(key,entry);
    continue;
   }
   const member = members.find(person => person.uid === entry.uid);
   const actual = officialEntries.get(key) || officialEntries.get(member?.accountUid+'|'+entry.date);
   if(!actual)continue;
   if(actual.type !== 'leave' && entry.type !== 'leave' && (actual.type === 'work') !== (entry.type === 'work')){
    conflicts.push(entry);
   }
   boundaries.set(key,{...actual,uid:entry.uid});
  }
 }
 const entries = fiveTwoEntries({period,members,roster,approvedLeaves,timeOffExceptions,dates}).map(entry =>
  boundaries.get(entry.uid+'|'+entry.date) || entry);
 return {entries,conflicts};
}

// Published weeks are the effective history. Keep shared boundary weeks intact
// and carry forward the latest known pair for each active person.
export function carryFiveTwoRoster(period, plans, members) {
 const official = plans.filter(plan => plan.period !== period && plan.status === 'published' && !plan.archivedAt && plan.roster)
  .sort((a,b) => b.period.localeCompare(a.period) || (b.revision || 0) - (a.revision || 0));
 const weekly = {};
 for(const week of fiveTwoWeeks(period)){
  const boundary = official.find(plan => plan.roster.weekly[week]);
  const pairs = {};
  for(const {uid} of members){
   let pair = boundary ? fiveTwoPair(boundary.roster,week,uid) : null;
   for(const plan of official){
    if(pair !== null)break;
    if(plan.period >= period)continue;
    for(const pastWeek of Object.keys(plan.roster.weekly).sort().reverse()){
     if(pastWeek > week)continue;
     pair = fiveTwoPair(plan.roster,pastWeek,uid);
     if(pair !== null)break;
    }
   }
   if(pair !== null)pairs[uid] = pair;
  }
  if(Object.keys(pairs).length)weekly[week] = pairs;
 }
 return {weekly,sundays:{},sundayPolicy:'replacement',sundayFixed:Object.fromEntries(members.flatMap(p=>{const day=sundayFixedWeekday(p);return Number.isInteger(day)&&day>=1&&day<=6?[[p.uid,day]]:[]}))};
}

export function effectiveFiveTwoPair(roster, period, week, uid, pair, lockedWeeks = []) {
 const weekly = {...roster.weekly};
 for(const next of fiveTwoWeeks(period)){
  if(next < week || lockedWeeks.includes(next))continue;
  weekly[next] = {...weekly[next],[uid]:pair};
 }
 return {...roster,weekly};
}

 // Editable drafts follow the active staff directory; official snapshots are never passed here.
export function reconcileDraftStaff(roster,members){
 const active=new Set(members.map(p=>p.uid));
 const keep=entries=>Object.fromEntries(Object.entries(entries||{}).filter(([uid])=>active.has(uid)));
 const sundays=keep(roster.sundays);
 return {...roster,weekly:Object.fromEntries(Object.entries(roster.weekly||{}).map(([week,pairs])=>[week,keep(pairs)])),sundays,sundayFixed:keep(roster.sundayFixed),lockedSundays:(roster.lockedSundays||[]).filter(uid=>active.has(uid)&&sundays[uid]),journeys:(roster.journeys||[]).filter(j=>active.has(j.uid)&&(!j.recurringFor||active.has(j.recurringFor)))};
}
