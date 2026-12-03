import React,{useMemo,useState,useId} from 'react';
import {AlertCircle,ArrowUpRight,CalendarDays,ChevronDown,ChevronLeft,ChevronRight,ClipboardList,Clock3,FileText,MoonStar,Sun,UsersRound} from 'lucide-react';
import {fiveTwoWeeks,shiftScheduleDate} from '../server/schedules/five-two.js';
import {publishedDailySnapshot} from '../server/schedules/restaurant-today.js';
import {evaluateOperationalDay} from '../server/coverage/operational.js';
import './schedule-week-focus.css';

const DAY=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const shiftInfo={manha:{label:'Manhã',icon:Sun},noite:{label:'Noite',icon:MoonStar},outros:{label:'Outros horários',icon:Clock3}};
const sectorName={cozinha:'Cozinha',frente:'Frente',caixa:'Caixa',apoio:'Apoio',gestao:'Gestão',gestão:'Gestão'};
const monthFormat=new Intl.DateTimeFormat('pt-BR',{month:'short',timeZone:'UTC'});
const longDate=new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const asDate=value=>new Date(value+'T12:00:00Z');
const titleDate=value=>{const formatted=longDate.format(asDate(value)).replace('-feira','');return formatted.charAt(0).toUpperCase()+formatted.slice(1);};
const shortDate=value=>value.slice(8)+'/'+value.slice(5,7);
const sameMonth=(a,b)=>a.slice(0,7)===b.slice(0,7);
const simpleMonth=value=>monthFormat.format(asDate(value));
const rangeLabel=(start,end)=>sameMonth(start,end)?start.slice(8)+'–'+end.slice(8)+' '+simpleMonth(end)+' '+end.slice(0,4):
 start.slice(8)+' '+simpleMonth(start)+'–'+end.slice(8)+' '+simpleMonth(end)+' '+end.slice(0,4);
const labelForMonth=period=>new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(asDate(period+'-01'));
const countLabel=n=>n===1?'1 pessoa':n+' pessoas';
const frozenStatus=new Set(['published','withdrawn','superseded']);
const uidOf=row=>row.uid||row.staffId;
const cleanNames=rows=>rows.slice(0,2).map(row=>row.name.split(' ')[0]).join(' · ');
const iconSize=18;

function projectedPeople(plan,entries,members,policy){
 if(!frozenStatus.has(plan?.status))return publishedDailySnapshot(entries,members,policy);
 const snapshot=plan.dailyProgramme||[];
 if(snapshot.length)return snapshot.map(row=>({...row,name:row.name||'Colaborador'}));
 const names=new Map(members.flatMap(p=>[[p.uid,p.name],...(p.accountUid?[[p.accountUid,p.name]]:[])]));
 // A historical plan without a frozen snapshot must not use today's staff hours.
 return entries.filter(e=>e.type==='work').map(e=>({...e,...e.journey,uid:e.uid,date:e.date,name:e.name||names.get(e.uid)||'Colaborador'}));
}
const validTime=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
function timeLabel(rows){
 const distinct=[...new Set(rows.flatMap(row=>validTime(row.start)&&validTime(row.end)?[row.start+'–'+row.end]:[]))];
 if(!distinct.length)return rows.length?'Horário a confirmar':'Sem pessoas previstas';
 if(distinct.length>1)return 'Horários por pessoa';
 return distinct[0]+(rows.some(row=>!validTime(row.start)||!validTime(row.end))?' · há horários pendentes':'');
}
function warningRows(plan,date,entries,members,requirements,policy){
 if(frozenStatus.has(plan?.status))return (plan.openCoverage||[]).filter(item=>item.date===date)
  .map(item=>({label:item.reason||'Cobertura em aberto',shift:item.shift,sector:item.sector}));
 if(!entries.length)return [];
 const result=evaluateOperationalDay({date,entries,people:members,requirements,policy});
 return result.shifts.filter(row=>row.shortage>0||row.uncertain).map(row=>{
  const sector=sectorName[row.sector]||'Equipe';
  const shift=shiftInfo[row.shift]?.label||'Turno';
  const label=row.roleGap?row.sector==='cozinha'?'Cozinheiro a confirmar':'Gestão a confirmar':
   row.skillGap?'Habilidades a revisar':row.headcountGap?row.headcountGap+' '+(row.headcountGap===1?'vaga':'vagas')+' a revisar':'Disponibilidade a conferir';
  return {label:sector+' · '+shift.toLowerCase()+': '+label.toLowerCase(),shift:row.shift,sector:row.sector};
 });
}

export default function ScheduleWeekFocus({period,currentMonth,today,plan,entries=[],members=[],requirements=[],policy={},onChangePeriod,onOpenCoverage,busy=false,error='',loading=false,onRetry}){
 const weeks=useMemo(()=>fiveTwoWeeks(period),[period]);
 const initial=today?.slice(0,7)===period?today:period+'-01';
 const [day,setDay]=useState(initial),[filter,setFilter]=useState('todos'),[expanded,setExpanded]=useState(null);
 const baseId=useId();
 const week=weeks.find(start=>day>=start&&day<=shiftScheduleDate(start,6))||weeks[0];
 const index=weeks.indexOf(week),effectiveDay=week&&day>=week&&day<=shiftScheduleDate(week,6)?day:initial;
 const days=useMemo(()=>week?DAY.map((label,i)=>({date:shiftScheduleDate(week,i),label})):[],[week]);
 const dayEnd=week?shiftScheduleDate(week,6):initial;
 const roster=useMemo(()=>projectedPeople(plan,entries,members,policy),[plan,entries,members,policy]);
 const summaries=useMemo(()=>{
  const warningByDate=new Map(), plannedByDate=new Map(), entriesByDate=new Map();
  for(const row of roster){if(!plannedByDate.has(row.date))plannedByDate.set(row.date,[]);plannedByDate.get(row.date).push(row);}
  for(const row of entries){if(!entriesByDate.has(row.date))entriesByDate.set(row.date,[]);entriesByDate.get(row.date).push(row);}
  for(const item of days){warningByDate.set(item.date,warningRows(plan,item.date,entriesByDate.get(item.date)||[],members,requirements,policy));}
  return {plannedByDate,warningByDate,entriesByDate};
 },[days,plan,roster,entries,members,requirements,policy]);
 const groupsFor=date=>{
  const grouped={manha:[],noite:[],outros:[]};
  for(const row of summaries.plannedByDate.get(date)||[]){
   const key=row.shift==='manha'||row.shift==='noite'?row.shift:'outros';
   grouped[key].push(row);
  }
  return grouped;
 };
 const displayShifts=filter==='todos'?['manha','noite']: [filter];
 const selectedGroups=groupsFor(effectiveDay);
 const warnings=summaries.warningByDate.get(effectiveDay)||[];
 const visibleWarnings=warnings.filter(row=>filter==='todos'||row.shift===filter);
 const monthOptions=useMemo(()=>{
  const date=asDate(currentMonth+'-01');
  const options=Array.from({length:13},(_,i)=>new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+i,1,12)).toISOString().slice(0,7));
  return options.includes(period)?options:[period,...options].sort();
 },[currentMonth,period]);
 const goTo=(date)=>{setDay(date);setExpanded(null);};
 const goToWeek=(i)=>{
  const start=weeks[i];if(!start)return;
  const candidates=DAY.map((_,n)=>shiftScheduleDate(start,n));
  goTo(candidates.find(value=>value===today)||candidates.find(value=>value.startsWith(period))||start);
 };
 const onDayLabel=(date,warn)=>titleDate(date)+(warn.length?', cobertura em atenção':'');
 const dayButtons=days.map(item=>{
  const attention=summaries.warningByDate.get(item.date)||[],hasEntries=summaries.entriesByDate.has(item.date);
  return <button type="button" key={item.date} aria-label={onDayLabel(item.date,attention)} aria-pressed={item.date===effectiveDay} onClick={()=>goTo(item.date)}>
   <span>{item.label}</span><strong>{item.date.slice(8)}</strong><i className={'tif-dot'+(attention.length?' tif-warn':hasEntries?' tif-ok':'')} aria-hidden="true"/>
  </button>;
 });
 if(loading||error)return <div className="tif-panel tif-state" role={error?'alert':'status'}>
  {error?<><strong>Não foi possível carregar a escala</strong><p>{error}</p><button type="button" onClick={onRetry}>Tentar novamente</button></>:<p>Carregando equipe e escalas…</p>}
 </div>;
 if(!week)return null;
 return <section className="tif-week" aria-label="Semana em foco">
  <div className="tif-controls">
   <div className="tif-range" aria-label="Selecionar semana">
    <button type="button" aria-label="Semana anterior" disabled={index===0||busy} onClick={()=>goToWeek(index-1)}><ChevronLeft size={iconSize}/></button>
    <strong aria-live="polite">{rangeLabel(week,dayEnd)}</strong>
    <button type="button" aria-label="Próxima semana" disabled={index===weeks.length-1||busy} onClick={()=>goToWeek(index+1)}><ChevronRight size={iconSize}/></button>
   </div>
   <div className="tif-month-wrap">
    <button className="tif-today" type="button" disabled={!today||today.slice(0,7)!==period} onClick={()=>goTo(today)}>Hoje</button>
    <label title="Mês da escala"><CalendarDays size={16}/><span className="tif-vh">Mês da visão semanal</span><select value={period} disabled={busy} onChange={e=>onChangePeriod(e.target.value)}>
     {monthOptions.map(option=><option value={option} key={option}>{labelForMonth(option)}</option>)}
    </select></label>
   </div>
   <div className="tif-switcher" role="group" aria-label="Filtrar turnos">
    {[['todos','Todos'],['manha','Manhã'],['noite','Noite']].map(([key,label])=><button type="button" key={key}
     aria-pressed={filter===key} onClick={()=>{setFilter(key);setExpanded(null);}}>{label}</button>)}
   </div>
  </div>
  <div className="tif-scene">
   <section className="tif-panel tif-board" aria-label="Visão da semana">
    <div className="tif-board-heading"><div><h2>Visão da semana</h2><p>Selecione um dia para ver quem trabalha.</p></div><span className="tif-legend"><i className="tif-dot tif-warn"/> Atenção</span></div>
    <div className="tif-grid" role="group" aria-label="Dias da semana">
     {days.map(item=>{
      const grouped=groupsFor(item.date),signals=summaries.warningByDate.get(item.date)||[];
      const hasEntries=summaries.entriesByDate.has(item.date);
      return <button type="button" className={'tif-day-col'+(filter==='todos'?'':' tif-day-one')} key={item.date}
       aria-label={onDayLabel(item.date,signals)} aria-pressed={item.date===effectiveDay} onClick={()=>goTo(item.date)}>
       <span className="tif-dayhead"><small>{item.label}</small><strong>{item.date.slice(8)}</strong>{signals.length>0&&<i className="tif-dot tif-warn" aria-hidden="true"/>}</span>
       {displayShifts.map(key=>{const {label,icon:Icon}=shiftInfo[key];const rows=grouped[key];const attention=signals.some(row=>row.shift===key);return <span className="tif-shift-cell" key={key}>
        <span className={'tif-shift-chip '+(key==='noite'?'tif-night ':'')+(attention&&item.date===effectiveDay?'tif-alert':'')}>
         <span className="tif-chip-top"><Icon aria-hidden="true" size={12}/>{label}</span>
         <strong>{hasEntries?countLabel(rows.length):'Sem lançamentos'}</strong>
         <small>{cleanNames(rows)||'Sem nomes previstos'}</small>
        </span></span>;})}
      </button>;
     })}
    </div>
    <div className="tif-miniweek" role="group" aria-label="Dias da semana">{dayButtons}</div>
   </section>
   <aside className="tif-focus-aside">
    <section className="tif-panel tif-focus" aria-label="Detalhes do dia selecionado">
     <div className="tif-kicker">Dia em foco</div><h2>{titleDate(effectiveDay)}</h2>
     <p className="tif-subtitle"><UsersRound aria-hidden="true" size={15}/>{summaries.entriesByDate.has(effectiveDay)?
      countLabel(Object.values(selectedGroups).reduce((n,rows)=>n+rows.length,0))+' na escala do dia':'Sem lançamentos para este dia'}</p>
     <div className="tif-shift-stack">
      {[...displayShifts,...(filter==='todos'&&selectedGroups.outros.length?['outros']:[])].map(key=>{
       const {label,icon:Icon}=shiftInfo[key],rows=selectedGroups[key],open=expanded===key,panel=baseId+key;
       return <React.Fragment key={key}>
        <button type="button" className="tif-shift-card" aria-expanded={open} aria-controls={panel} onClick={()=>setExpanded(open?null:key)}>
         <span className="tif-shift-icon"><Icon size={21} aria-hidden="true"/></span><span><strong>{label}</strong><small>{timeLabel(rows)}</small></span>
         <span className="tif-shift-count">{countLabel(rows.length)}<ChevronDown size={15} aria-hidden="true"/></span>
        </button>
        <div id={panel} hidden={!open} className="tif-shift-detail">
         {rows.length?rows.map(row=><div className="tif-people-row" key={uidOf(row)}>
          <span className="tif-avatar" aria-hidden="true">{row.name.slice(0,2).toLocaleUpperCase('pt-BR')}</span><div><strong>{row.name}</strong>
          <small>{sectorName[row.sector]||'Área não informada'}</small></div>
          <small>{validTime(row.start)&&validTime(row.end)?row.start+'–'+row.end:'A confirmar'}</small>
         </div>):<p>Ninguém previsto neste turno.</p>}
        </div>
       </React.Fragment>;
      })}
     </div>
     {visibleWarnings.length>0&&<div className="tif-notice"><strong><AlertCircle size={15} aria-hidden="true"/> Cobertura a conferir</strong>
      <p>{visibleWarnings[0].label}</p>
      {visibleWarnings.length>1&&<details className="tif-more-warnings">
       <summary>{visibleWarnings.length-1} {visibleWarnings.length===2?'outro ponto':'outros pontos'} a conferir</summary>
       <ul>{visibleWarnings.slice(1).map((row,i)=><li key={row.shift+'-'+row.sector+'-'+i}>{row.label}</li>)}</ul>
      </details>}
     </div>}
     {onOpenCoverage&&effectiveDay.startsWith(period)&&<button type="button" className="tif-sub-link" onClick={()=>onOpenCoverage(effectiveDay)}>Ver cobertura deste dia <ArrowUpRight size={16} aria-hidden="true"/></button>}
    </section>
   </aside>
  </div>
  <div className="tif-summary"><FileText size={17} aria-hidden="true"/><span><strong>{plan?.status==='published'?'Escala publicada.':'Planejamento da escala.'}</strong> As jornadas são previstas, não registros de presença.</span></div>
 </section>;
}

export function ScheduleFocusHeader({status,onPlan,onNew}){
 return <header className="tif-pagehead"><div><div className="tif-kicker tif-wine">Gestão de equipe</div><h1>Escalas</h1>
  <p>Sua semana de trabalho, com o dia que importa em foco.</p></div>
  <div className="tif-heading-actions">{onNew&&<button type="button" className="ap-desktop-action" onClick={onNew} aria-controls="tif-editor"><ClipboardList size={16} aria-hidden="true"/>Novo rascunho</button>}<span className={'tif-preview-status'+(onNew&&status==='Novo rascunho'?' ap-duplicate-draft-status':'')}><ClipboardList size={16} aria-hidden="true"/>{status}</span><button type="button" className="tif-plan-link" aria-label="Abrir planejamento da escala" aria-controls="tif-editor" onClick={onPlan}>Planejar <ArrowUpRight size={15} aria-hidden="true"/></button></div>
 </header>;
}
