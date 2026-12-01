import React from 'react';
import {shiftScheduleDate} from '../server/schedules/five-two.js';
const weekdays=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const types={work:'Trabalho',off:'Folga',monthly_sunday:'Domingo de folga',leave:'Ausência'};
const short={work:'T',off:'F',monthly_sunday:'F',leave:'A'};
const format=date=>date.slice(8)+'/'+date.slice(5,7);
export default function WeeklyMiniature({title,week,uid,entries=[]}){
 const byDate=new Map(entries.filter(e=>e.uid===uid).map(e=>[e.date,e.type]));
 const dates=weekdays.map((day,i)=>{const date=shiftScheduleDate(week,i);return {day,date,type:byDate.get(date)}});
 const work=dates.filter(d=>d.type==='work').length;
 const off=dates.filter(d=>['off','monthly_sunday'].includes(d.type)).length;
 const absent=dates.filter(d=>d.type==='leave').length;
 const pending=7-work-off-absent;
 return <article className="roster-mini-week"><header><strong>{title}</strong><small>{format(week)} a {format(dates[6].date)}</small></header><div className="roster-mini-days">{dates.map(d=><div key={d.date} className="roster-mini-day" data-kind={d.type||'unknown'} aria-label={d.day+' '+format(d.date)+' · '+(types[d.type]||'Sem lançamento')}><span>{d.day}</span><b>{d.date.slice(8)}</b><small title={types[d.type]||'Sem lançamento'}>{short[d.type]||'–'}</small></div>)}</div><footer>{work} trabalho · {off} folga{absent?' · '+absent+' ausência':''}{pending?' · '+pending+' pendente':''}</footer></article>;
}
