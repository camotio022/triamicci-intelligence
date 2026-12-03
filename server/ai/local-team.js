import {can,isManagement} from '../permissions/v31-policy.js';
import {validDate} from '../schedules/rules.js';
import {currentPublishedSchedule,publishedTeamToday,restaurantDay,RESTAURANT_TZ} from '../schedules/restaurant-today.js';

const months='janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ');
const weekdays='domingo segunda terca quarta quinta sexta sabado'.split(' ');
const shiftText={manha:'Manhã',intermediario:'Intermediário',tarde:'Tarde',noite:'Noite',variavel:'Variável'};
const normalize=text=>String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const addDays=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+86400000*n).toISOString().slice(0,10);
const dateLabel=date=>date.split('-').reverse().join('/');
const clockAt=now=>new Intl.DateTimeFormat('en-GB',{timeZone:RESTAURANT_TZ,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
const ageStatus=new Set(['working','on_break','finished','absent']);
const timestamp=v=>v?.toDate?.()?.toISOString?.()||(v instanceof Date?v.toISOString():typeof v==='string'?v:'');
const list=(snap)=>snap.docs.map(d=>({id:d.id,...d.data()}));
const safeName=v=>typeof v==='string'?v.trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,90):'';
const clarify=answer=>({answer,card:null});

export function resolveTeamDate(message,today){
 let q=normalize(message), dates=[];
 const add=x=>{dates.push(x);return ' ';};
 const br=(day,month,year)=>[year?year.length===2?'20'+year:year:today.slice(0,4),String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-');
 q=q.replace(/\b(\d{4}-\d{2}-\d{2})\b/g,(_,day)=>add(day));
 q=q.replace(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}|\d{2}))?\b/g,(_,d,m,y)=>add(br(d,m,y)));
 q=q.replace(new RegExp('\\b(\\d{1,2})\\s+(?:de\\s+)?('+months.join('|')+')(?:\\s+(?:de\\s+)?(\\d{4}))?\\b','g'),(_,d,m,y)=>add(br(d,months.indexOf(m)+1,y)));
 if(/\b(esta semana|nessa semana|proxima semana|semana que vem|fim de semana|este mes|neste mes|mes que vem)\b/.test(q)&&!dates.length)return null;
 const relative=[[/\bdepois de amanha\b/g,2],[/\banteontem\b/g,-2],[/\bamanha\b/g,1],[/\bontem\b/g,-1],[/\bhoje\b/g,0]];
 for(const [rx,n] of relative)q=q.replace(rx,()=>add(addDays(today,n)));
 if(dates.length){
  // A weekday attached to an explicit date is a hint, not another date.
  return dates.every(d=>validDate(d)&&d===dates[0])?dates[0]:null;
 }
 const matches=[...q.matchAll(/\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira)?\b/g)];
 if(matches.length!==0){
  if(matches.length!==1||/\b(passad[oa]|anterior)\b/.test(q))return null;
  const i=weekdays.indexOf(matches[0][1]), weekday=new Date(today+'T12:00:00Z').getUTCDay();
  const delta=(i-weekday+7)%7;
  return addDays(today,delta||(/\b(proxim[oa]|que vem)\b/.test(q)?7:0));
 }
 if(/\b(\d{4}-\d{1,2}(?:-\d{1,2})?|\d{1,2}\s*\/|dia\s+\d{1,2})\b/.test(q))return null;
 return today;
}

function summarizePresence(people,entries,{hasSchedule,live}){
 const stats={scheduled:hasSchedule?people.length:null,working:0,onBreak:0,absent:0,predicted:hasSchedule?0:null,pendingExit:0,finished:0,recordedOutsideSchedule:hasSchedule?0:null};
 const byKey=new Map(people.map(p=>[p.uid,p]));
 for(const p of people){
  if(!ageStatus.has(p.attendanceStatus)){stats.predicted++;continue;}
  if(live&&(p.pendingExit||p.overnightUnconfirmed)){stats.pendingExit++;continue;}
  if(p.attendanceStatus==='working')stats.working++;
  if(p.attendanceStatus==='on_break')stats.onBreak++;
  if(p.attendanceStatus==='absent')stats.absent++;
  if(p.attendanceStatus==='finished')stats.finished++;
 }
 for(const entry of entries){
  if(byKey.has(entry.uid)||!ageStatus.has(entry.status))continue;
  // An unmatched prior-date entry is not evidence of work now.
  if(entry.overnight)continue;
  if(hasSchedule)stats.recordedOutsideSchedule++;
  if(entry.status==='working')stats.working++;
  if(entry.status==='on_break')stats.onBreak++;
  if(entry.status==='absent')stats.absent++;
  if(entry.status==='finished')stats.finished++;
 }
 return stats;
}

export async function localTeam(db,member,message,{kind='schedule',now=new Date()}={}){
 const attendance=kind==='attendance';
 if(!member?.unitId||member.status!=='active'||!can(member.role,attendance?'attendance.self':'schedule.view'))return clarify('A sua conta não tem acesso a esta consulta.');
 const today=restaurantDay(now),date=resolveTeamDate(message,today);
 if(!date)return clarify('Qual data você quer consultar? Informe um único dia no formato DD/MM/AAAA.');
 if(attendance&&date>today)return clarify('Não existe ponto confirmado para uma data futura. Posso consultar a escala publicada desse dia.');
 const unit=db.collection('units').doc(member.unitId);
 const q=normalize(message);
 const wantsNames=!attendance&&isManagement(member.role)&&/\b(quem|nomes?|listar (?:a equipe|as pessoas)|quais (?:sao )?(?:as )?pessoas)\b/.test(q)&&!(/\b((sem|omita|nao (?:cite|mostre|inclua)) (?:os )?nomes|anonim[oa]s?)\b/.test(q));
 const previous=addDays(date,-1),live=today===date;
 const records=(day)=>unit.collection('attendanceV31').where('day','==',day).limit(201).get();
 const [schedules,staff,currentRecords,previousRecords]=await Promise.all([
  unit.collection('schedules').where('period','==',date.slice(0,7)).where('status','==','published').limit(121).get(),
  (attendance||wantsNames)?unit.collection('staffRegistry').limit(201).get():null,
  attendance?records(date):null,attendance&&live?records(previous):null
 ]);
 if(schedules.size>120||staff?.size>200||currentRecords?.size>200||previousRecords?.size>200)return clarify('A consulta não trouxe todos os registros. Confira o módulo da operação para não usar um total incompleto.');
 const schedule=currentPublishedSchedule(list(schedules).map(r=>({...r,publishedAt:timestamp(r.publishedAt)})),date);
 // A published partial period may have no records for one date. That is unknown, not zero.
 const hasSchedule=Boolean(schedule?.entries?.some(e=>e.date===date&&e.uid&&['work','off','leave','monthly_sunday'].includes(e.type)));
 const directory=staff?list(staff).filter(p=>p.status==='active'):[],clock=live?clockAt(now):'00:00';
 if(!attendance){
  if(!hasSchedule)return clarify('Não encontrei lançamentos de escala publicada para '+dateLabel(date)+'. Não dá para confirmar o total desse dia.');
  const people=publishedTeamToday(schedule,date,clock,{},directory);
  const scheduled=people.length,unconfirmedHours=people.filter(p=>!p.start||!p.end).length;
  const card={type:'schedule',title:'Escala publicada',date,scheduled,unconfirmedHours,source:'Mural da equipe'};
  if(wantsNames)card.people=people.map(p=>({name:safeName(p.name)||'Nome não confirmado',shift:shiftText[p.shift]||'Turno não informado',start:p.start,end:p.end}));
  return {answer:'Em '+dateLabel(date)+', a escala publicada tem '+scheduled+' '+(scheduled===1?'pessoa escalada':'pessoas escaladas')+' para trabalhar.'+(unconfirmedHours?' Horário não confirmado para '+unconfirmedHours+'.':'')+' Escala é previsão, não presença registrada.',card};
 }
 const identity=new Map();
 for(const p of directory){identity.set(p.id,p.id);if(p.accountUid)identity.set(p.accountUid,p.id);}
 const decode=(d,overnight=false)=>({uid:d.uid,day:d.day,status:d.status,extendedUntil:timestamp(d.extendedUntil)||null,lastAction:d.events?.at(-1)?.action||null,updatedAt:timestamp(d.updatedAt),overnight});
 const current=list(currentRecords).filter(r=>r.uid).map(d=>decode(d));
 const prior=previousRecords?list(previousRecords).filter(d=>d.uid&&['working','on_break'].includes(d.status)).map(d=>decode(d,true)):[];
 const key=r=>identity.get(r.uid)||r.uid;
 if(new Set(current.map(key)).size!==current.length||new Set(prior.map(key)).size!==prior.length)return clarify('Há registros de ponto conflitantes para a mesma pessoa. Não consegui confirmar os totais; confira Equipe de hoje.');
 const byIdentity=new Map();
 for(const r of [...prior,...current])byIdentity.set(key(r),r);
 const presence=Object.create(null);
 for(const r of byIdentity.values())presence[r.uid]=r;
 for(const [id,idKey] of identity)if(byIdentity.has(idKey))presence[id]=byIdentity.get(idKey);
 const people=hasSchedule?publishedTeamToday(schedule,date,clock,presence,directory).map(p=>({
  ...p,overnightUnconfirmed:!p.extended&&Boolean(presence[p.uid]?.overnight)&&(!p.start||!p.end)
 })):[];
 const rosterIdentity=new Set(people.map(key));
 const outside=[...byIdentity.values()].filter(r=>!rosterIdentity.has(key(r)));
 const stats=summarizePresence(people,outside,{hasSchedule,live});
 const card={type:'attendance',title:'Presença registrada',date,...stats,source:'Equipe de hoje'};
 const scale=hasSchedule?'Escala publicada: '+stats.scheduled+' escalados, '+stats.predicted+' só previstos.':'Não há escala publicada confirmada para esse dia.';
 const point=current.length||people.some(p=>p.attendanceStatus)?[
  'Ponto: '+stats.working+' em serviço, '+stats.onBreak+' em intervalo, '+stats.absent+' ausências confirmadas e '+stats.finished+' saídas registradas.',
  stats.pendingExit?stats.pendingExit+' com saída a confirmar.':'',
  stats.recordedOutsideSchedule?stats.recordedOutsideSchedule+' com ponto registrado fora da lista de escalados.':'',
 ].filter(Boolean).join(' '):'Não encontrei registros de ponto para essa consulta. Isso não confirma que ninguém trabalhou.';
 if(!current.length&&!people.some(p=>p.attendanceStatus)){
  for(const field of ['working','onBreak','absent','pendingExit','finished','recordedOutsideSchedule'])card[field]=null;
 }
 return {answer:dateLabel(date)+'. '+scale+' '+point,card};
}
