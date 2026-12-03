import React, {useEffect, useId, useMemo, useRef, useState} from 'react';
import {weekdayOf} from '../server/schedules/generator.js';
import {effectiveFiveTwoPair, FIVE_TWO_PAIRS, fiveTwoPair, fiveTwoSundays, fiveTwoWeeks, shiftScheduleDate} from '../server/schedules/five-two.js';
import {evaluateOperationalDay,suggestSundayMove} from '../server/coverage/operational.js';
import PageHeading from './ui/PageHeading.jsx';
import {AlertCircle, ArrowUpRight, CalendarDays, ChevronDown, Clock3, MoonStar, Sun, UsersRound} from 'lucide-react';
import './kitchen.css';
import './triamicci-history.css';
import './roster-board.css';
import './schedule-board-compact.css';
import WeeklyMiniature from './WeeklyMiniature.jsx';

const shortDate = date => date.slice(8) + '/' + date.slice(5, 7);
const formatMonth = new Intl.DateTimeFormat('pt-BR', {month:'long', year:'numeric', timeZone:'UTC'});
const formatDay = new Intl.DateTimeFormat('pt-BR', {weekday:'long', timeZone:'UTC'});
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);
const weekLabel = date => shortDate(date) + ' a ' + shortDate(shiftScheduleDate(date, 6));
const nameOf = person => person.name || person.email || 'Colaborador';
const tones = ['#f7e5e3','#e8e4f5','#e9f0de','#f7e9d9','#f0e6f9','#e2eeeb','#fae6e1','#e6edf7'];
const sectors = {cozinha:'Cozinha', frente:'Frente', caixa:'Caixa', apoio:'Apoio', gestao:'Gestão'};
const shifts = {manha:'Manhã', noite:'Noite', intermediario:'Intermediário', variavel:'Variável', unknown:'Turno a definir'};
const scheduleDays = ['dom','seg','ter','qua','qui','sex','sab'];
const nameOrder = new Intl.Collator('pt-BR');
const shiftIcons = {manha:Sun,noite:MoonStar,intermediario:Clock3,variavel:Clock3,unknown:Clock3};
const weekDays = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const metricsLabel = {
 attention:'Dias em atenção',
 fees:'Taxas fixas previstas',
 extra:'Possíveis reforços',
};
const queryForm=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').trim();

function WeekNavigator({weeks,week,signalFor,setWeek}){
 return <nav className="rb-week-nav" aria-label="Semanas do mês">
  {weeks.map(item=>{
   const signals=weekDays.map((_,index)=>signalFor(shiftScheduleDate(item,index)));
   const flagged=signals.filter(signal=>signal==='attention').length;
   return <button type="button" key={item} aria-pressed={item===week}
    aria-label={'Semana de '+weekLabel(item)+(flagged?' · '+flagged+' em atenção':'')} onClick={()=>setWeek(item)}>
    <strong>{shortDate(item)}–{shortDate(shiftScheduleDate(item,6))}</strong>
    <span className="rb-week-dots" aria-hidden="true">{signals.map((signal,index)=><span key={index} data-signal={signal}/>)}</span>
   </button>;
  })}
 </nav>;
}

function DailyNavigator({week,date,signalFor,setDate}){
 return <nav className="rb-day-nav" aria-label="Dia em foco">
  {weekDays.map((day,index)=>{
   const value=shiftScheduleDate(week,index);
   const signal=signalFor(value);
   return <button type="button" key={value} aria-label={'Acompanhar dia '+shortDate(value)} aria-pressed={value===date} aria-description={signal==='attention'?'Cobertura em atenção':undefined}
    onClick={()=>setDate(value)} data-signal={signal}><small>{day}</small><strong>{value.slice(8)}</strong>
    {signal==='attention'&&<span className="rb-sr-only">Cobertura em atenção</span>}</button>;
  })}
 </nav>;
}

function WorkingPreview({date, entries, people, holiday=false}){
 const [selectedShift,setSelectedShift]=useState(null);
 const panelId=useId();
 const working=new Map(entries.filter(entry=>entry.type==='work').map(entry=>[entry.uid,entry]));
 const groups=new Map();
 const weekday=scheduleDays[holiday?0:weekdayOf(date)];
 for(const person of people.filter(item=>working.has(item.uid)).sort((a,b)=>nameOrder.compare(nameOf(a),nameOf(b)))){
  const profile=person.professional||person;
  const journey=working.get(person.uid)?.journey;
  const shiftKey=journey?.shift||profile.shift;
  const shift=Object.hasOwn(shifts,shiftKey)?shiftKey:'unknown';
  const sector=sectors[profile.sector]||'Setor a definir';
  const slot=journey||profile.availability?.find(item=>item.day===weekday);
  const hours=slot?.start&&slot?.end?slot.start+'–'+slot.end:'Horário pendente';
  if(!groups.has(shift))groups.set(shift,{count:0,sectors:new Map()});
  const group=groups.get(shift);
  group.count++;
  if(!group.sectors.has(sector))group.sectors.set(sector,new Map());
  const times=group.sectors.get(sector);
  if(!times.has(hours))times.set(hours,[]);
  times.get(hours).push(nameOf(person));
 }
 if(entries.length)for(const shift of ['manha','noite'])if(!groups.has(shift))groups.set(shift,{count:0,sectors:new Map()});
 const active=groups.get(selectedShift);
 return <div className="working-preview" role="group" aria-label="Quem trabalha">
  <h4 className="rb-section-title">Quem trabalha</h4>
  {groups.size?<div className="working-shifts kitchen-actions" aria-label="Turnos do dia">{Object.entries(shifts).filter(([shift])=>groups.has(shift)).map(([shift,label])=>{
   const Icon=shiftIcons[shift],group=groups.get(shift),isOpen=selectedShift===shift;
   return <button type="button" className="kitchen-action rb-shift-card" key={shift} aria-label={label+' '+group.count}
    aria-expanded={isOpen} aria-controls={panelId} onClick={()=>setSelectedShift(current=>current===shift?null:shift)}>
    <span className="rb-shift-card-top"><Icon size={22} aria-hidden="true"/><ChevronDown size={15} className="rb-shift-chevron" aria-hidden="true"/></span>
    <strong>{label}</strong><small>{group.count} {group.count===1?'pessoa prevista':'pessoas previstas'}</small>
   </button>;
  })}</div>:<p className="rb-empty">{entries.length?'Ninguém previsto':'Sem lançamentos'}</p>}
  <div id={panelId} hidden={!active}>{active?.count>0?<ul className="ti-history-summary rb-shift-list">
   {[...active.sectors].sort(([a],[b])=>nameOrder.compare(a,b)).map(([sector,times])=><li key={sector} className="ti-history-summary-item">
    <strong>{sector}</strong>
    <span>{[...times].map(([hours,names])=><span className="working-times" key={hours}>
     {names.join(', ')} <small>· {hours}</small>
    </span>)}</span>
   </li>)}
  </ul>:active?<p className="rb-empty">Ninguém previsto neste turno.</p>:null}</div>
 </div>;
}

const roleLabel = {cook:'Cozinheiro', auxiliar:'Auxiliar', admin:'Administração', manager:'Gerência', submanager:'Subgerência'};

function Avatar({person}){
 return <span aria-hidden="true" className="avatar" style={{'--avatar':person.color}}>{nameOf(person).slice(0,1)}</span>;
}

function PersonCard({person, selected, variant='person', description, editable, onSelect}){
 return <button type="button" className={variant+(variant==='assigned'?' ti-history-summary-item':'')+(selected?' selected':'')} data-person={person.uid}
  aria-pressed={selected} disabled={!editable} onClick={()=>onSelect(person.uid)}>
  <Avatar person={person}/>
  <span className="identity"><strong>{nameOf(person)}</strong>{description&&<small>{description}</small>}</span>
  {variant==='person'&&<span className="drag" aria-hidden="true">⠿</span>}
 </button>;
}

function Coverage({rows}){
 const [expanded,setExpanded]=useState(false);
 if(!rows.length)return null;
 const visible=expanded?rows:rows.slice(0,3);
 return <>
  <div className="coverage ti-history-summary">{visible.map((row,index)=><div key={row.sector+row.start+row.skill+index} className={'metric ti-history-summary-item'+(row.deficit?' risk':'')}>
   <span><strong>{sectors[row.sector]||row.sector}{row.skill?' · '+row.skill:''}</strong><small>{row.start}–{row.end}</small></span>
   <b>{row.covered} / {row.minimum} mínimo</b>
  </div>)}</div>
  {rows.length>3&&<button type="button" className="remove" onClick={()=>setExpanded(old=>!old)}>{expanded?'Ver menos':'Ver todos os horários'}</button>}
 </>;
}

function CoverageNotice({assessment,rows,date,canOpen,onOpenCoverage,sunday=false}){
 const attention=Boolean(assessment?.attention||rows.some(row=>row.deficit));
 const shifts=assessment?.shifts.filter(row=>row.shortage||row.uncertain)||[];
 const recurring=assessment?.recurring||[];
 const title=attention?'Cobertura a conferir':rows.length?'Mínimos atendidos':'Sem mínimos configurados';
 return <div className={'rb-day-status'+(attention?' rb-day-status-attention':'')}>
  {attention&&<AlertCircle className="rb-status-icon" size={19} aria-hidden="true"/>}
  <div className="rb-status-content">
   {attention&&(shifts.length||recurring.length)?<details className="rb-status-reasons">
    <summary>{title}<ChevronDown aria-hidden="true" size={14}/></summary>
    {shifts.map(row=><p key={row.shift+row.sector}><strong>{shiftsLabel(row.shift)} · {sectors[row.sector]}</strong> {row.reasons.join(' ')}</p>)}
    {recurring.map(item=><p key={item.uid+item.forUid}>{item.name} · {item.available?'cobertura habitual prevista':'cobertura habitual a confirmar'}</p>)}
   </details>:<strong>{title}</strong>}
   {canOpen&&<button type="button" className="rb-coverage-link" onClick={()=>onOpenCoverage(date)}>
    {sunday?'Abrir este dia na Cobertura':'Abrir na Cobertura'} <ArrowUpRight size={15} aria-hidden="true"/>
   </button>}
  </div>
 </div>;
}
const shiftsLabel=shift=>shifts[shift]||'Turno';

export default function RosterBoard({period, currentMonth, changePeriod, roster, reconcile, updateRoster, members, entries, requirements, editable, saving, canSave, onSave, saved, onUndo, canUndo, status, loadPending, loadError, retryLoad, lockedWeeks=[], approvedLeaves=[], coveragePolicy={}, onOpenCoverage}){
 const formId=useId();
 const [view,setView]=useState('sundays');
 const [sundaySelected,setSunday]=useState('');
 const [weekSelected,setWeek]=useState('');
 const [pair,setSelectedPair]=useState(0);
 const [focusDate,setFocusDate]=useState('');
 const [personId,setPerson]=useState(null);
 const [message,setMessage]=useState('');
 const [comparison,setComparison]=useState(null);
 const drag=useRef(null);
 const suppressClick=useRef(false);
 const weeks=useMemo(()=>fiveTwoWeeks(period),[period]);
 const sundays=useMemo(()=>fiveTwoSundays(period),[period]);
 const sunday=sundays.includes(sundaySelected)?sundaySelected:sundays[0];
 const week=weeks.includes(weekSelected)?weekSelected:weeks[0];
 const focused=focusDate>=week&&focusDate<=shiftScheduleDate(week,6)?focusDate:shiftScheduleDate(week,pair);
 const people=useMemo(()=>members.map((member,index)=>({...member,color:tones[index%tones.length]})),[members]);
 const person=people.find(item=>item.uid===personId);
 const selectedName=person?nameOf(person):'';
 const [previewUid,setPreviewUid]=useState('');
 const previewPerson=person||people.find(p=>p.uid===previewUid)||people.find(p=>roster.sundays[p.uid]===sunday)||people[0];
 const previewWeek=isSundayWeek();
 function isSundayWeek(){return view==='sundays'&&sunday?shiftScheduleDate(sunday,-6):week;}
 const days=useMemo(()=>{
  const grouped=new Map();
  for(const entry of entries){
   if(!grouped.has(entry.date))grouped.set(entry.date,[]);
   grouped.get(entry.date).push(entry);
  }
  return grouped;
 },[entries]);
 const evaluate=date=>evaluateOperationalDay({date,entries:days.get(date)||[],people,requirements,policy:coveragePolicy});
 const monthly=useMemo(()=>[...days].filter(([date])=>date.startsWith(period)).map(([date,entries])=>
  evaluateOperationalDay({date,entries,people,requirements,policy:coveragePolicy})),[days,period,people,requirements,coveragePolicy]);
 const monthlyByDate=useMemo(()=>new Map(monthly.map(day=>[day.date,day])),[monthly]);
 const signalFor=date=>!monthlyByDate.has(date)?'pending':monthlyByDate.get(date).attention?'attention':'assessed';
 const selectWeek=date=>{setWeek(date);setFocusDate('');setPerson(null);};
 const setPair=index=>{setSelectedPair(index);setFocusDate('');};
 const monthOptions=useMemo(()=>{
  const date=new Date(currentMonth+'-01T12:00:00Z');
  const options=Array.from({length:13},(_,index)=>new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+index,1,12)).toISOString().slice(0,7));
  if(period>options.at(-1))options.push(period);
  return options;
 },[currentMonth,period]);
 useEffect(()=>()=>drag.current?.ghost?.remove(),[]);

 const selectPerson=uid=>{
  if(suppressClick.current)return;
  const next=uid===personId?null:uid;
  setPerson(next);
  setMessage(next?nameOf(people.find(item=>item.uid===uid))+' selecionado. Escolha um destino.':'Seleção limpa.');
 };

 const sundayRoster=(uid,date)=>({...roster,sundays:{...roster.sundays,[uid]:date}});
 function entriesFor(date, override){
  const current=days.get(date)||[];
  if(!override)return current;
  if(override.type==='monthly_sunday'&&roster.sundayPolicy==='replacement')return reconcile(sundayRoster(override.uid,date)).entries.filter(entry=>entry.date===date);
  return current.map(entry=>entry.uid===override.uid&&entry.type!=='leave'?{...entry,type:override.type}:entry);
 }

 function rowsFor(date, override){
  return evaluateOperationalDay({date,entries:entriesFor(date,override),people,requirements,policy:coveragePolicy}).intervals
   .sort((a,b)=>b.deficit-a.deficit||a.start.localeCompare(b.start));
 }

 function assignSunday(uid,date){
  setComparison(null);
  if(!editable||roster.sundays[uid]===date)return;
  if(roster.lockedSundays?.includes(uid)){setMessage('Destrave o domingo antes de mover.');return;}
  const target=people.find(p=>p.uid===uid);
  if(approvedLeaves.some(l=>l.date===date&&(l.uid===uid||l.uid===target?.accountUid))){setMessage('A pessoa tem uma ausência aprovada nesta data.');return;}
  const next=sundayRoster(uid,date);
  if(reconcile(next).conflicts.length){setMessage('Esta mudança conflita com uma semana publicada na virada do mês.');return;}
  const risk=rowsFor(date,{uid,type:'monthly_sunday'}).find(row=>row.deficit);
  updateRoster(next);
  setSunday(date);
  setPerson(null);
  setMessage(nameOf(people.find(item=>item.uid===uid))+' ficou com '+shortDate(date)+'.'+(risk?' Confira a cobertura.':''));
 }

 function assignWeek(uid,nextPair){
  setComparison(null);
  if(lockedWeeks.includes(week)){setMessage('Altere o par na escala vizinha responsável pela semana ou selecione uma semana seguinte.');return;}
  if(!editable||fiveTwoPair(roster,week,uid)===nextPair)return;
  updateRoster(effectiveFiveTwoPair(roster,period,week,uid,nextPair,lockedWeeks));
  setPair(nextPair);
  setPerson(null);
  setMessage(nameOf(people.find(item=>item.uid===uid))+' ficou com '+FIVE_TWO_PAIRS[nextPair]+' a partir da semana de '+weekLabel(week)+'.');
 }

 function removeSunday(){
  const next={...roster.sundays};
  delete next[personId];
  const updated={...roster,sundays:next,lockedSundays:(roster.lockedSundays||[]).filter(uid=>uid!==personId)};
  if(reconcile(updated).conflicts.length){setMessage('Esta mudança conflita com uma semana publicada na virada do mês.');return;}
  updateRoster(updated);
  setPerson(null);
  setMessage(selectedName+' ficou sem domingo definido.');
 }

 function pointerDown(event){
  const chip=event.target.closest('[data-person]');
  if(!editable||!chip||event.button!==0||event.pointerType==='touch')return;
  drag.current={uid:chip.dataset.person,pointerId:event.pointerId,x:event.clientX,y:event.clientY};
  chip.setPointerCapture(event.pointerId);
 }

 function pointerMove(event){
  const moving=drag.current;
  if(!moving||moving.pointerId!==event.pointerId)return;
  if(!moving.ghost){
   if(Math.hypot(event.clientX-moving.x,event.clientY-moving.y)<8)return;
   moving.ghost=document.createElement('span');
   moving.ghost.className='drag-ghost';
   moving.ghost.textContent=nameOf(people.find(item=>item.uid===moving.uid));
   event.currentTarget.append(moving.ghost);
  }
  moving.ghost.style.transform='translate('+(event.clientX+12)+'px,'+(event.clientY+12)+'px)';
  const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-drop-sunday], [data-drop-pair]');
  if(target===moving.target)return;
  moving.target?.classList.remove('drop-active');
  target?.classList.add('drop-active');
  moving.target=target;
 }

 function endDrag(event){
  const moving=drag.current;
  if(!moving||moving.pointerId!==event.pointerId)return;
  drag.current=null;
  if(!moving.ghost)return;
  moving.ghost.remove();
  moving.target?.classList.remove('drop-active');
  suppressClick.current=true;
  requestAnimationFrame(()=>{suppressClick.current=false;});
  if(!moving.target||event.type==='pointercancel')return;
  const {dropSunday,dropPair}=moving.target.dataset;
  if(dropSunday)assignSunday(moving.uid,dropSunday);
  if(dropPair!==undefined)assignWeek(moving.uid,Number(dropPair));
 }

 const isSunday=view==='sundays';
 const dates=isSunday?sundays:FIVE_TWO_PAIRS;
 const coverage=rowsFor(sunday);
 const dayRisk=monthlyByDate.get(sunday)||evaluate(sunday);
 const candidates=isSunday&&editable?people.filter(item=>roster.sundays[item.uid]!==sunday&&!reconcile(sundayRoster(item.uid,sunday)).conflicts.length).map(item=>{
  const rows=rowsFor(sunday,{uid:item.uid,type:'monthly_sunday'});
  return {person:item,issue:rows.find(row=>row.deficit),evaluated:rows.length>0};
 }).sort((a,b)=>Number(Boolean(a.issue))-Number(Boolean(b.issue))||Number(Boolean(roster.sundays[a.person.uid]))-Number(Boolean(roster.sundays[b.person.uid]))):[];
 const safe=candidates.filter(item=>!item.issue);
 const conflict=candidates.find(item=>item.issue);
 const suggestions=conflict?[...safe.slice(0,3),conflict]:safe.slice(0,4);

 function personCards(list,variant){
  return list.map(item=>{
   const weeklyPair=fiveTwoPair(roster,week,item.uid);
   const description=variant==='person'?(isSunday
    ?roster.sundays[item.uid]?'Dom. '+shortDate(roster.sundays[item.uid]):[item.professional?.shift,item.professional?.jobTitle||roleLabel[item.role]].filter(Boolean).join(' · ')
    :FIVE_TWO_PAIRS[weeklyPair]||'Par pendente'):'';
   return <PersonCard key={item.uid} person={item} selected={item.uid===personId} variant={variant}
    description={description} editable={editable} onSelect={selectPerson}/>;
  });
 }

 const [teamOpen,setTeamOpen]=useState(true);
 const [teamQuery,setTeamQuery]=useState('');
 const filteredPeople=people.filter(p=>queryForm([nameOf(p),p.role,roleLabel[p.role],p.professional?.jobTitle,p.professional?.sector,
  sectors[p.professional?.sector],p.professional?.shift,shifts[p.professional?.shift]].filter(Boolean).join(' ')).includes(queryForm(teamQuery)));
 const fixedCount=people.filter(item=>roster.sundays[item.uid]).length;
 const monthSummary={attention:monthly.filter(day=>day.attention).length,fees:monthly.reduce((n,day)=>n+day.recurringFees,0),
  extra:monthly.reduce((n,day)=>n+day.extra,0)};
 const preview=previewPerson&&previewWeek&&<section className="panel roster-mini-panel" aria-label="Prévia semanal individual">
  <div className="roster-mini-heading"><strong>Prévia da semana</strong><select aria-label="Colaborador da prévia semanal" value={previewPerson.uid}
   onChange={e=>{setPerson(null);setPreviewUid(e.target.value);}}>{people.map(p=><option key={p.uid} value={p.uid}>{nameOf(p)}</option>)}</select></div>
  {roster.sundayPolicy==='replacement'&&<label className="roster-mini-heading"><small>Folga fixa na semana do domingo</small>
   <select disabled={!editable} value={roster.sundayFixed?.[previewPerson.uid]||''} onChange={e=>{
    const fixed={...roster.sundayFixed};if(e.target.value)fixed[previewPerson.uid]=Number(e.target.value);else delete fixed[previewPerson.uid];
    updateRoster({...roster,sundayFixed:fixed});}}><option value="">Definir</option>{['Segunda','Terça','Quarta','Quinta','Sexta','Sábado'].map((label,i)=>
     <option key={label} value={i+1}>{label}</option>)}</select></label>}
  <div className="roster-mini-grid"><WeeklyMiniature title="Semana selecionada" week={previewWeek} uid={previewPerson.uid} entries={entries}/>
   {weeks.filter(w=>w!==previewWeek).map(w=><div className="roster-mini-desktop" key={w}><WeeklyMiniature
    title={roster.sundays[previewPerson.uid]===shiftScheduleDate(w,6)?'Semana do domingo':'Semana habitual'} week={w} uid={previewPerson.uid} entries={entries}/></div>)}
  </div><p className="rb-mini-legend"><span><b>T</b> Trabalho</span><span><b>F</b> Folga</span><span><b>A</b> Ausência</span></p>
 </section>;
 return <section className="roster-board roster-board-compact" data-period={period} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
  <PageHeading title="Quadro de folgas" className="roster-heading" actions={
   <div className="month-control"><label htmlFor={formId+'-month'}>Mês da escala</label>
    <select id={formId+'-month'} value={period>=currentMonth?period:''} disabled={saving} onChange={event=>{setPerson(null);setFocusDate('');changePeriod(event.target.value);}}>
     {period<currentMonth&&<option value="" disabled>Escolher mês para planejar</option>}
     {monthOptions.map(month=><option key={month} value={month}>{capitalize(formatMonth.format(new Date(month+'-01T12:00:00Z')))}</option>)}
    </select>
   </div>
  }/>
  {loadPending?<div className="roster-load panel" role="status">Carregando equipe e escalas…</div>
   :loadError?<div className="roster-load panel" role="alert"><div><strong>Não foi possível carregar a escala</strong><p>{loadError}</p></div>
    <button type="button" className="action quiet" onClick={retryLoad}>Tentar novamente</button></div>
   :<>
   <div className="toolbar">
    <nav className="tabs" aria-label="Visões da escala">
     <button type="button" className="tab" aria-pressed={isSunday} onClick={()=>{setView('sundays');setPerson(null);setMessage('');}}>Domingos do mês</button>
     <button type="button" className="tab" aria-pressed={!isSunday} onClick={()=>{setView('week');setPerson(null);setMessage('');}}>Semana 5×2</button>
    </nav>
    <div className="actions"><span className="save-status">{status||(saved?'Rascunho salvo':'Rascunho')}</span>
     {editable&&<><button type="button" className="action quiet" disabled={!canUndo||saving} onClick={()=>{setComparison(null);onUndo();setPerson(null);setMessage('Última mudança desfeita.');}}>Desfazer</button>
     <button type="button" className="action primary" disabled={!canSave||saving} onClick={onSave}><span className="full-label">Salvar rascunho</span><span className="compact-label">Salvar</span></button></>}
    </div>
   </div>
   {people.length>0&&<section className="panel roster-impact rb-month-status" aria-label="Impacto previsto no mês">
    <dl className="rb-metrics">{Object.entries(monthSummary).map(([name,value])=><div key={name} data-metric={name}>
     <dt>{metricsLabel[name]}</dt><dd>{value}</dd>
    </div>)}</dl>
    {editable&&isSunday&&<button type="button" className="action quiet" onClick={()=>setComparison(suggestSundayMove({period,roster,entries,people,requirements,policy:coveragePolicy,reconcile})||false)}>Sugerir domingos</button>}
   </section>}
   {comparison!==null&&<section className="panel roster-impact" aria-label="Comparar domingos">
    {comparison?<><div><strong>Mover {comparison.name} de {shortDate(comparison.from)} para {shortDate(comparison.to)}</strong>
     <p>{comparison.before.map((result,i)=>shortDate(result.date)+': '+result.extra+' → '+comparison.after[i].extra+' reforços a avaliar').join(' · ')}</p></div>
     <button type="button" className="action primary" disabled={!editable} onClick={()=>{assignSunday(comparison.uid,comparison.to);setComparison(null);}}>Aplicar no rascunho</button></>
     :<p>Não encontrei uma troca que reduza o risco sem piorar o outro domingo.</p>}
    <button type="button" className="action quiet" onClick={()=>setComparison(null)}>Fechar</button>
   </section>}
   <div className="layout">
    <aside className="panel team" aria-label="Equipe"><div className="section-head"><h2><UsersRound size={17} aria-hidden="true"/> Equipe</h2><span className="count">{people.length}</span></div><button className="sw-team-toggle" type="button" aria-expanded={teamOpen} onClick={()=>setTeamOpen(v=>!v)}><span className="rb-team-label"><UsersRound size={17} aria-hidden="true"/>Equipe · {people.length} {person?' · '+selectedName:''}</span><span aria-hidden="true">{teamOpen?'−':'+'}</span></button><div className={'sw-team-content'+(teamOpen?'':' sw-team-closed')}><input className="sw-team-search" aria-label="Buscar colaboradores" placeholder="Buscar colaborador" value={teamQuery} onChange={e=>setTeamQuery(e.target.value)}/>
     {editable&&<p className="tip">{isSunday?'Arraste um nome ou selecione a pessoa e o domingo.':'Selecione ou arraste um nome para um par de dias.'}</p>}
     <div className="people">{personCards(filteredPeople,'person')}</div><div className="mobile-people">{personCards(filteredPeople,'mobile-person')}</div>
     {!people.length?<p className="note">Nenhum colaborador disponível.</p>:!filteredPeople.length&&<p className="note">Nenhum colaborador encontrado.</p>}
     {isSunday&&people.length>0&&<p className="note">{fixedCount} de {people.length} com domingo definido</p>}</div>
    </aside>
    <section className={'boards'+(isSunday?'':' weekly')}><div className="sw-board-main rb-plan-surface">
     <div className="board-heading"><div><h2><CalendarDays size={18} aria-hidden="true"/>{isSunday?'Domingos do mês':'Semana 5×2'}</h2><p>{isSunday?'O domingo mensal substitui uma folga da semana.':'Alterar o par fixa a folga a partir da semana escolhida.'}</p></div>{isSunday&&<span className="count">{sundays.length} domingos</span>}</div>
     {!isSunday&&<div className="week-select"><label htmlFor={formId+'-week'}>Semana</label><select id={formId+'-week'} value={week} onChange={event=>selectWeek(event.target.value)}>{weeks.map(date=><option key={date} value={date}>{weekLabel(date)}</option>)}</select></div>}
     {!isSunday&&<WeekNavigator weeks={weeks} week={week} signalFor={signalFor} setWeek={selectWeek}/> }
     {isSunday&&<p className="rb-touch-help">Toque num domingo para editar e ver os turnos.</p>}
     <div className="date-strip" style={{'--cols':dates.length}}>{dates.map((date,index)=><button type="button" key={date} className="mobile-date" aria-pressed={isSunday?date===sunday:index===pair}
      aria-label={isSunday?'Domingo '+shortDate(date):date} onClick={()=>isSunday?setSunday(date):setPair(index)}>{isSunday?shortDate(date):date.replace(' + ','/')}</button>)}</div>
     <div className={isSunday?'month-grid':'week-grid'} style={{'--cols':dates.length}}>
      {dates.map((date,index)=>{
       const active=isSunday?date===sunday:index===pair;
       const assigned=people.filter(item=>isSunday?roster.sundays[item.uid]===date:fiveTwoPair(roster,week,item.uid)===index);
       const issue=isSunday&&monthlyByDate.get(date)?.attention;
       return <article className={'day'+(active?' active':'')} key={date}
        data-drop-sunday={isSunday?date:undefined} data-drop-pair={isSunday?undefined:index}>
        <button type="button" className="day-title" aria-pressed={active} onClick={()=>isSunday?setSunday(date):setPair(index)}>
         <span className="date-name"><strong>{isSunday?'Dom. '+shortDate(date):date}</strong><small>{assigned.length} de folga</small></span>
         {issue&&<span className="badge alert" aria-label="Cobertura em atenção">!</span>}
        </button>
        <div className="day-body ti-history-summary">
         {personCards(assigned,'assigned')}
         {editable&&person?<button type="button" className="add" onClick={()=>isSunday?assignSunday(personId,date):assignWeek(personId,index)} aria-label={"Colocar "+selectedName}>Colocar {selectedName}</button>
          :!assigned.length&&<div className="empty">Sem folgas</div>}
        </div>
       </article>;
      })}
     </div>
     </div><aside className="sw-inspector" aria-label="Prévia e impacto operacional">
     {isSunday?<section className="panel detail">
      <div className="detail-intro"><div><small className="rb-kicker">Dia em foco</small><h3>Domingo {shortDate(sunday)}</h3></div></div>
      <WorkingPreview key={sunday} date={sunday} entries={entriesFor(sunday)} people={people}/>
      <CoverageNotice assessment={dayRisk} rows={coverage} date={sunday} canOpen={Boolean(onOpenCoverage)} onOpenCoverage={onOpenCoverage} sunday/>
      <Coverage key={'coverage-'+sunday} rows={coverage}/>
      {editable&&<>
       {person&&roster.sundays[personId]===sunday&&<div className="section-head">
        <button type="button" className="remove" onClick={()=>{setComparison(null);const locked=roster.lockedSundays||[];updateRoster({...roster,lockedSundays:locked.includes(personId)?locked.filter(uid=>uid!==personId):[...locked,personId]});}}>{roster.lockedSundays?.includes(personId)?'Destravar':'Travar'} domingo</button>
        <button type="button" className="remove" disabled={roster.lockedSundays?.includes(personId)} onClick={removeSunday}>Remover {selectedName}</button>
       </div>}
      <details className="rb-suggestions"><summary>Sugestões de folga</summary>
      <div className="suggestions">{suggestions.length?suggestions.map(({person:item,issue,evaluated})=><button type="button" key={item.uid}
       className={'suggestion'+(issue?' risk-suggestion':'')} onClick={()=>assignSunday(item.uid,sunday)}>
        <Avatar person={item}/><span className="identity"><strong>{nameOf(item)}</strong><small>{issue
         ?'Falta cobertura · '+(sectors[issue.sector]||issue.sector)+(issue.skill?' · '+issue.skill:'')+' '+issue.start+'–'+issue.end
         :!evaluated?'Sem mínimo configurado'
         :roster.sundays[item.uid]?'Pode mover de '+shortDate(roster.sundays[item.uid]):'Pode folgar'}</small></span><span className="drag" aria-hidden="true">{issue?'!':'+'}</span>
       </button>):<p className="tip">Nenhum outro nome para este domingo.</p>}</div></details></>}
     </section>:<>
      <div className="rb-focus-head"><small className="rb-kicker">Dia em foco</small><DailyNavigator week={week} date={focused} signalFor={signalFor} setDate={setFocusDate}/></div>
      {[...new Set([focused,shiftScheduleDate(week,pair),shiftScheduleDate(week,pair+1)])].map(date=>{
       const override=person&&[shiftScheduleDate(week,pair),shiftScheduleDate(week,pair+1)].includes(date)?{uid:personId,type:'off'}:null;
       const rows=rowsFor(date,override);
       const title=capitalize(formatDay.format(new Date(date+'T12:00:00Z')))+' · '+shortDate(date);
       return <section key={date} className={'panel detail rb-week-detail'+(date===focused?' rb-week-focus':' rb-week-secondary')}>
        <div className="detail-intro"><h3>{title}</h3>
         {date!==focused&&<button type="button" className="rb-day-focus-action" onClick={()=>setFocusDate(date)} aria-label={'Acompanhar '+title}>Ver dia</button>}
        </div>
        <div className="rb-week-content">
         <WorkingPreview date={date} entries={entriesFor(date,override)} people={people} holiday={coveragePolicy.holidays?.includes(date)}/>
         <CoverageNotice assessment={monthlyByDate.get(date)} rows={rows} date={date}
          canOpen={Boolean(onOpenCoverage)&&date.startsWith(period)} onOpenCoverage={onOpenCoverage}/>
         <Coverage rows={rows}/>
        </div>
       </section>;
      })}
     </>}
     {preview}
    </aside></section>
   </div>
   <p className="live" role="status">{message}</p>
  </>}
 </section>;
}
