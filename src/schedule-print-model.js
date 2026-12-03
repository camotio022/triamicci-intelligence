import {FIVE_TWO_PAIRS,fiveTwoSundays} from '../server/schedules/five-two.js';
import {validDate,weekKey} from '../server/schedules/rules.js';
import {publishedDailySnapshot} from '../server/schedules/restaurant-today.js';

export const printWeekdays=['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'];
const short=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const dayIndex=date=>new Date(date+'T12:00:00Z').getUTCDay();
export const printDate=date=>validDate(date)?date.slice(8,10)+'/'+date.slice(5,7):'';
const compare=(a,b)=>a.localeCompare(b,'pt-BR');
const clock=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value)?value:null;
const clockKeys=['start','breakStart','breakEnd','end'];
const order={manha:0,intermediario:1,noite:2,variavel:3};
const groupLabel={manha:'Manhã',noite:'Noite',intermediario:'Intermediário',variavel:'Variável'};
const splitName=name=>String(name||'').trim().split(/\s+/);

export function buildSchedulePrint({plan,members=[],policy={}}){
 const {period}=plan;
 const entries=(plan.entries||[]).filter(e=>validDate(e.date)&&e.date.startsWith(period+'-'));
 const snapshot=plan.dailyProgramme||[];
 const names=new Map(members.filter(x=>x.uid&&x.name).map(x=>[x.uid,x.name]));
 for(const e of [...entries,...snapshot])if(e.name)names.set(e.uid,e.name);
 const uids=[...new Set(entries.map(e=>e.uid).filter(Boolean))];
 const full=uid=>names.get(uid)||'Colaborador sem nome';
 const count=new Map();
 for(const uid of uids){const first=splitName(full(uid))[0].toLocaleLowerCase('pt-BR');count.set(first,(count.get(first)||0)+1);}
 const ordered=uids.map(uid=>{const name=full(uid),first=splitName(name)[0];return {uid,name:count.get(first.toLocaleLowerCase('pt-BR'))===1?first:name};}).sort((a,b)=>compare(a.name,b.name));
 const regular=Array.from({length:7},()=>[]);
 const variableRest=[],missingSunday=[];
 const sundays=fiveTwoSundays(period).map(date=>({date,people:[]}));
 const byUid=new Map();
 for(const e of entries){if(!byUid.has(e.uid))byUid.set(e.uid,[]);byUid.get(e.uid).push(e);}
 const frozen=['published','withdrawn','superseded'].includes(plan.status);
 const completed=frozen?(snapshot.length?snapshot:entries.filter(e=>e.type==='work').map(e=>({...e,...e.journey}))):publishedDailySnapshot(entries,members,policy);
 const slotsByUid=new Map();
 for(const e of completed){if(!slotsByUid.has(e.uid))slotsByUid.set(e.uid,[]);slotsByUid.get(e.uid).push(e);}
 const groups=new Map(),variableHours=[],missingHours=[];
 for(const person of ordered){
  const es=byUid.get(person.uid)||[];
  const pairs=[...new Set(Object.values(plan.roster?.weekly||{}).map(w=>w[person.uid]).filter(v=>Number.isInteger(v)&&FIVE_TWO_PAIRS[v]))];
  if(pairs.length===1){regular[pairs[0]].push(person);regular[pairs[0]+1].push(person);}
  else variableRest.push(person);
  const monthly=es.find(e=>e.type==='monthly_sunday')?.date;
  const sun=sundays.find(item=>item.date===monthly);
  if(sun){
   const extra=es.filter(e=>e.type==='off'&&weekKey(e.date)===weekKey(sun.date)&&e.date!==sun.date).sort((a,b)=>a.date.localeCompare(b.date));
   // Don't infer the other day from today's directory or a neighbouring rascunho.
   sun.people.push({...person,extra:extra.map(e=>short[dayIndex(e.date)]+' '+printDate(e.date)),additional:plan.roster?.sundayPolicy==='additional'});
  }else missingSunday.push(person);

  const fullWeek=(slotsByUid.get(person.uid)||[]).filter(e=>validDate(e.date)&&dayIndex(e.date)!==0);
  const possibilities=new Map();
  for(const e of fullWeek){
   const clocks=Object.fromEntries(clockKeys.map(key=>[key,clock(e[key])]));
   if(!clocks.start||!clocks.end)continue;
   const shift=groupLabel[e.shift]?e.shift:'variavel', key=[shift,...Object.values(clocks)].join('|');
   const item=possibilities.get(key)||{key,shift,...clocks,frequency:0};
   item.frequency++;
   possibilities.set(key,item);
  }
  const ranked=[...possibilities.values()].sort((a,b)=>b.frequency-a.frequency);
  if(!ranked.length){missingHours.push(person);continue;}
  if(ranked[1]?.frequency===ranked[0].frequency){variableHours.push(person);continue;}
  const pick=ranked[0];
  if(ranked.length>1||fullWeek.some(e=>!clock(e.start)||!clock(e.end)))variableHours.push(person);
  if(!groups.has(pick.key))groups.set(pick.key,{...pick,label:groupLabel[pick.shift],people:[]});
  groups.get(pick.key).people.push(person);
 }
 const sortedGroups=[...groups.values()].sort((a,b)=>order[a.shift]-order[b.shift]||a.start.localeCompare(b.start));
 // Compact mural: show up to four typical journeys; never imply an extra
 // journey uses one of those windows. Names in smaller patterns go in a note.
 const byFrequency=[...sortedGroups].sort((a,b)=>b.people.length-a.people.length).slice(0,4);
 const shown=sortedGroups.filter(g=>byFrequency.includes(g));
 const omitted=sortedGroups.filter(g=>!shown.includes(g)).flatMap(g=>g.people);
 const specials=(plan.operatingExceptions||[]).slice(0,3).map(x=>{
  if(!validDate(x.start)||!validDate(x.end))return '';
  const label=x.start===x.end?printDate(x.start):printDate(x.start)+' a '+printDate(x.end);
  const shifts=(x.shifts||[]).map(v=>groupLabel[v]).filter(Boolean);
  return label+': '+(shifts.length?shifts.join(' e ')+' aberto':'fechado');
 }).filter(Boolean);
 return {size:ordered.length,regular,groups:shown,sundays,variableRest,missingSunday,variableHours,missingHours,omitted,specials,moreSpecials:(plan.operatingExceptions||[]).length>3};
}
