import {journeyOnDate} from './planned-journey.js';
import {restaurantDay,RESTAURANT_TZ} from '../../shared/operation-day.js';
export {restaurantDay,RESTAURANT_TZ} from '../../shared/operation-day.js';
export function dayKind(day,today=restaurantDay()){
 if(day===today)return 'today';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return 'invalid';
 return day<today?'past':'future';
}
export function rosterToday(schedule,today=restaurantDay()){
 const entries=(schedule?.entries||[]).filter(e=>e.date===today);
 const byUid=new Map();
 for(const e of entries){if(!e.uid)continue;const prior=byUid.get(e.uid);if(!prior||e.type==='leave'||e.type==='off'||e.type==='monthly_sunday')byUid.set(e.uid,e);}
 return [...byUid.values()].map(e=>({...e,operationalStatus:e.type==='work'?'scheduled_unconfirmed':e.type==='leave'?'absence_recorded':'day_off'}));
}

/** Jornada prevista calculada sem gerar ponto real ou presumir presença física. */
export function liveShiftState({day,clock,employee={},attendance=null,entry=null}){
 const workDay=attendance?.day||day;
 const weekday=['dom','seg','ter','qua','qui','sex','sab'][new Date(workDay+'T12:00:00Z').getUTCDay()];
 const slot=journeyOnDate(entry?.date===workDay?entry:null,weekday,employee);
 const valid=x=>typeof x==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
 const start=valid(slot?.start)?slot.start:null,end=valid(slot?.end)?slot.end:null;
 const minute=x=>Number(x.slice(0,2))*60+Number(x.slice(3));
 const current=valid(clock)?minute(clock):null;
 const from=start?minute(start):null,to=end?minute(end):null;
 const daysApart=(Date.parse(day+'T12:00:00Z')-Date.parse(workDay+'T12:00:00Z'))/86400000;
 const absoluteCurrent=current===null?null:daysApart*1440+current;
 const scheduledEnd=to===null?null:to+(to<=from?1440:0);
 const ended=from!==null&&scheduledEnd!==null&&absoluteCurrent!==null&&absoluteCurrent>=scheduledEnd;
 const extensionDate=new Date(attendance?.extendedUntil||NaN);
 const extensionClock=Number.isFinite(extensionDate.getTime())?new Intl.DateTimeFormat('en-GB',{timeZone:RESTAURANT_TZ,hour:'2-digit',minute:'2-digit',hour12:false}).format(extensionDate):null;
 const extensionEnd=extensionClock?(Date.parse(restaurantDay(extensionDate)+'T12:00:00Z')-Date.parse(workDay+'T12:00:00Z'))/86400000*1440+minute(extensionClock):null;
 const extended=ended&&extensionEnd!==null&&absoluteCurrent<extensionEnd&&['working','on_break'].includes(attendance?.status);
 const pendingExit=ended&&!extended&&['working','on_break'].includes(attendance?.status);
 const due=from!==null&&scheduledEnd!==null&&absoluteCurrent!==null&&absoluteCurrent>=from&&absoluteCurrent<scheduledEnd;
 const actual=attendance?.status||null;
 const verified=Boolean(attendance?.lastAction==='correct'&&actual==='working');
 const source=verified?'management':actual?'employee':'system';
 const label=extended?'Prorrogação declarada pelo funcionário':pendingExit?'Turno previsto encerrado · saída não confirmada':actual==='finished'?'Saída registrada':actual==='absent'?'Ausência confirmada pela gestão':
  actual==='on_break'?'Intervalo declarado':actual==='working'?'Confirmado pelo funcionário':
  ended?'Jornada prevista encerrada':due?'Início previsto pelo sistema':start?'Entrada prevista às '+start:'Turno previsto · horário não informado';
 const active=!pendingExit&&(actual==='working'||actual==='on_break');
 const badge=extended?'Prorrogação declarada':pendingExit?'Saída não confirmada':actual==='finished'?'Saída registrada':actual==='absent'?'Ausência confirmada':actual==='on_break'?'Intervalo declarado':verified?'Presença validada':actual==='working'?'Entrada declarada':'Previsto';
 return {start,end,source,label,badge,active,pendingExit,extended,attendanceStatus:actual,declared:Boolean(actual&&actual!=='absent'),verified,due,ended,upcoming:!actual&&from!==null&&current!==null&&!due&&!ended};
}
