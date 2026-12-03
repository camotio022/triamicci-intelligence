import CoverageMiniatures from './CoverageMiniatures.jsx';
import React,{useMemo,useState} from 'react';
import {weeksForMonth,paperRoster,dayOf} from '../server/schedules/mural-view.js';
import './published-roster.css';
import {publishedSchedulePhase,restaurantDay,rosterToday} from '../server/schedules/restaurant-today.js';
const formatDate=date=>new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
const getWeeks=s=>weeksForMonth(s.period);
export default function PublishedRoster({schedule,presence={},showToday=true,today:asOf}){
 const weeks=useMemo(()=>getWeeks(schedule),[schedule.period]);
 const [weekIndex,setWeekIndex]=useState(()=>{const today=restaurantDay();return weeks.findIndex(days=>days.includes(today))>=0?weeks.findIndex(days=>days.includes(today)):0;});
 const index=Math.min(weekIndex,Math.max(0,weeks.length-1));
 const data=useMemo(()=>paperRoster(schedule,weeks[index]||[]),[schedule,index]);
 const allSundays=useMemo(()=>paperRoster(schedule,[]).sundays,[schedule]);
 const sundayDates=weeks[index]?.filter(d=>dayOf(d)===0)||[];
 const [mode,setMode]=useState('week');
 const partialFirst=(weeks[0]?.length||0)>7&&index===0;
 const visibleSundays=mode==='sundays'?allSundays:allSundays.filter(s=>sundayDates.includes(s.date));
 const [showDetails,setShowDetails]=useState(false);
 const [localDay,setLocalDay]=useState(()=>restaurantDay());
 const today=asOf||localDay;
 const phase=publishedSchedulePhase(schedule,today);
 React.useEffect(()=>{if(asOf)return;const refresh=()=>setLocalDay(restaurantDay());const timer=setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}},[asOf]);
 const todayPeople=useMemo(()=>rosterToday(schedule,today),[schedule,today]);
 return <div className="ti-roster" aria-label={'Folgas oficiais '+schedule.period}>
  {showToday&&phase==='current'&&<section className="ti-roster-today-summary" aria-label={'Equipe escalada para hoje '+today}>
   <strong>Escalados hoje · {formatDate(today)}</strong>
   <span>Presença registrada e escala são informações diferentes.</span>
   {todayPeople.filter(x=>x.operationalStatus==='scheduled_unconfirmed').length?
    <ul className="ti-roster-today-people">{todayPeople.filter(x=>x.operationalStatus==='scheduled_unconfirmed').map(x=><li key={x.uid}>
     <strong>{x.name||'Colaborador'}</strong><span>{({working:'Entrada declarada',on_break:'Intervalo declarado',finished:'Saída registrada',absent:'Ausência confirmada'})[presence[x.uid]]||'Presença não confirmada'}</span>
    </li>)}</ul>:<p>Ninguém escalado para trabalhar hoje nesta publicação.</p>}
  </section>}
  <div className="ti-roster-heading">
   <div><strong>Escala de folgas</strong><small>{new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(schedule.period+'-01T12:00:00Z'))} · {phase==='ended'?'Encerrada':phase==='upcoming'?'Publicação futura':'Publicada'}</small></div>
   <div className="ti-roster-switch" role="group" aria-label="Visualização da escala">
    <button type="button" className={mode==='week'?'active':''} onClick={()=>setMode('week')} aria-pressed={mode==='week'}>Semana</button>
    <button type="button" className={mode==='sundays'?'active':''} onClick={()=>setMode('sundays')} aria-pressed={mode==='sundays'}>Domingos</button>
   </div>
  </div>
  {mode==='week'&&<>
   <div className="ti-roster-nav"><button type="button" disabled={index===0} onClick={()=>setWeekIndex(n=>Math.max(0,n-1))} aria-label="Semana anterior">‹</button><strong>{weeks[index]?.length?formatDate(weeks[index][0])+' – '+formatDate(weeks[index].at(-1)):'Sem datas'}{partialFirst?' · início do mês':''}</strong><button type="button" disabled={index===weeks.length-1} onClick={()=>setWeekIndex(n=>n+1)} aria-label="Próxima semana">›</button></div>
   {partialFirst&&<p className="ti-roster-context">A primeira visualização reúne o começo do mês e a semana seguinte para facilitar a leitura da escala.</p>}
   <div className="ti-roster-days">
    {(weeks[index]||[]).map(date=>{const people=(schedule.entries||[]).filter(e=>e.date===date&&['off','monthly_sunday'].includes(e.type)).sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));return <section key={date} className={'ti-roster-day'+(date===today?' ti-roster-day-today':'')}><h4>{new Intl.DateTimeFormat('pt-BR',{weekday:'long',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'))} · {formatDate(date)}</h4>{people.length?<ul>{people.map(p=><li key={p.uid}>{p.name}</li>)}</ul>:<p>Nenhuma folga</p>}<CoverageMiniatures schedule={schedule} date={date}/></section>})}
   </div>
   {data.exceptions.some(p=>p.type==='leave')&&<div className="ti-roster-exceptions"><strong>Ausências e exceções</strong>{data.exceptions.filter(p=>p.type==='leave').map(p=><p key={p.uid+p.date}>{formatDate(p.date)} · {p.name} · {p.type==='leave'?'Ausência':'Folga excepcional'}</p>)}</div>}
  </>}
  {mode==='sundays'&&<section className="ti-roster-sundays"><h4>{mode==='sundays'?'Domingos do mês':'Domingo desta semana'}</h4><div className="ti-roster-sunday-grid">{visibleSundays.map(s=><div key={s.date}><strong>{formatDate(s.date)}</strong>{s.people.length?<ul>{s.people.map(p=><li key={p.uid}>{p.name}</li>)}</ul>:<small>Sem folga adicional registrada</small>}<CoverageMiniatures schedule={schedule} date={s.date}/></div>)}</div></section>}
  {!!(schedule.coverageAssignments||schedule.coverageReinforcements||[]).length&&<details className="ti-roster-details"><summary>Coberturas do mês · {(schedule.coverageAssignments||schedule.coverageReinforcements||[]).length}</summary><p>Previsão oficial de cobertura; não confirma presença nem pagamento.</p><CoverageMiniatures schedule={schedule} showDate/></details>}
  <details className="ti-roster-details" open={showDetails} onToggle={e=>setShowDetails(e.currentTarget.open)}>
   <summary>Ver lançamentos completos</summary><div className="ti-roster-detail-scroll"><table><thead><tr><th>Data</th><th>Funcionário</th><th>Situação</th></tr></thead><tbody>{(schedule.entries||[]).slice().sort((a,b)=>a.date.localeCompare(b.date)||String(a.name).localeCompare(String(b.name),'pt-BR')).map((e,i)=><tr key={e.uid+e.date+i}><td>{formatDate(e.date)}</td><td>{e.name||'Colaborador'}</td><td>{({work:'Trabalho',off:'Folga fixa',monthly_sunday:'Domingo adicional',leave:'Ausência'})[e.type]||'—'}</td></tr>)}</tbody></table></div>
  </details>
 </div>;
}
