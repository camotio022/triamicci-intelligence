import React from 'react';
import {AlertTriangle,CalendarDays,CheckCircle2,ChevronRight,Clock3,GripVertical} from 'lucide-react';
import {restaurantDay} from '../shared/operation-day.js';
import './coverage-operacao.css';

const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const shiftLabels={manha:'Manhã',noite:'Noite'};
const sectorLabels={cozinha:'Cozinha',frente:'Frente'};
const dateLabel=date=>date?.split('-').reverse().join('/')||'Data a definir';
const shortDate=date=>dateLabel(date).slice(0,5);
const makeDate=value=>new Date(value+'T12:00:00Z');
const monthName=value=>{
 if(!value)return 'Calendário da cobertura';
 const label=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(makeDate(value+'-01'));
 return label.charAt(0).toUpperCase()+label.slice(1).replace(' de ',' ');
};
function weekOf(value){
 const reference=makeDate(value);
 if(Number.isNaN(reference.getTime()))return [];
 const start=new Date(reference);start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
 return Array.from({length:7},(_,index)=>{
  const day=new Date(start);day.setUTCDate(start.getUTCDate()+index);
  return {key:day.toISOString().slice(0,10),label:weekdays[day.getUTCDay()],num:day.getUTCDate().toString().padStart(2,'0')};
 });
}

export function CoverageWeekStrip({period,date,today,choose}){
 const week=weekOf(date||(!period||today.startsWith(period)?today:period+'-01'));
 const label=monthName(period||today.slice(0,7));
 return <section className="calendar" aria-label="Semana de cobertura">
  <div className="calendar-label"><CalendarDays className="i" aria-hidden="true"/>{label}</div>
  <div className="days">{week.map(day=><button key={day.key} type="button" className={'day'+(day.key===date?' active':'')} aria-label={dateLabel(day.key)} aria-pressed={day.key===date} disabled={!period||!day.key.startsWith(period+'-')} onClick={()=>choose(day.key)}>
   {day.label}<b>{day.num}</b>
  </button>)}</div>
  <span className="calendar-note">{week.length?shortDate(week[0].key)+' a '+shortDate(week.at(-1).key):label}</span>
 </section>;
}

const states={
 needs:{kind:'risk',label:'Sem cobertura',Icon:AlertTriangle},waiting:{kind:'wait',label:'Em análise',Icon:Clock3},resolved:{kind:'ok',label:'Confirmado',Icon:CheckCircle2},
};
const titleOf=card=>sectorLabels[card.row.sector]+' · '+shiftLabels[card.row.shift];
function timeOf(window){
 if(!window?.start||!window.end)return 'Horário a confirmar';
 const t=value=>value.replace(/^0/,'').replace(':','h').replace(/h00$/,'h');
 return t(window.start)+'–'+t(window.end);
}
const staffing=(card,sep=' de ')=>card.row.minimum==null?card.impact.count+' com horário':card.impact.count+sep+card.row.minimum;
const statusOf=card=>states[card.impact.column]??states.needs;
const stageText={pending_acceptance:'aguardando aceite',pending_approval:'aguardando aprovação',approved:'aprovada',completed:'realizada',paid:'paga'};
function stagesFor(card){
 return Object.entries(stageText).flatMap(([status,label])=>{const n=card.matches.filter(p=>p.status===status).length;return n?[n+' '+label]:[];});
}
const stableTone=card=>card.row.uncertain||card.row.minimum==null&&card.impact.open
 ?{kind:'wait',label:'A conferir',Icon:Clock3}:statusOf(card);
function Badge({tone}){return <span className={'pill '+tone.kind}>{tone.label}</span>;}
function heroTitle(card){
 const {row,impact}=card;
 const time=row.shift==='manha'?'A manhã':'A noite';
 if(impact.column==='waiting')return 'Há uma cobertura em análise';
 if(impact.column==='resolved')return 'Turnos acompanhados';
 if(row.uncertain)return 'Há horários para conferir';
 if(row.sector==='cozinha'&&impact.roleGap>0)return time+' precisa de '+impact.roleGap+(impact.roleGap===1?' cozinheiro':' cozinheiros');
 if(row.sector==='frente'&&impact.roleGap>0)return 'Gestão precisa de cobertura';
 if(impact.headcountGap>0)return time+' precisa de '+impact.headcountGap+(impact.headcountGap===1?' reforço':' reforços');
 if(impact.skillGap>0)return 'Há uma habilidade para reforçar';
 return 'Há um turno para revisar';
}
function PriorityHero({card,open}){
 const {row,impact}=card;
 const tone=stableTone(card),Icon=tone.Icon;
 const metric=impact.headcountGap||impact.roleGap||impact.skillGap;
 const action=impact.column==='needs'?'Revisar cobertura':impact.column==='waiting'?'Acompanhar cobertura':'Ver detalhes do turno';
 return <section className="hero" aria-label="Prioridade de cobertura">
  <svg className="art" viewBox="0 0 277 225" fill="none" aria-hidden="true"><circle cx="198" cy="111" r="83" stroke="currentColor"/><circle cx="198" cy="111" r="65" stroke="currentColor"/><circle cx="198" cy="111" r="48" stroke="currentColor"/><path d="M87 111h190M198 18v187M139 170l120-120m-120 0 120 120" stroke="currentColor"/><circle cx="152" cy="111" r="4" fill="currentColor"/><circle cx="244" cy="111" r="4" fill="currentColor"/><circle cx="198" cy="63" r="4" fill="currentColor"/><circle cx="198" cy="159" r="4" fill="currentColor"/></svg>
  <div className="hero-content"><div className="hero-tag"><Icon className="i" aria-hidden="true"/>{impact.column==='needs'?'Prioridade do turno':tone.label}</div>
   <h2>{heroTitle(card)}</h2><p>{sectorLabels[row.sector]} · {timeOf(row.window)} · {staffing(card)} na escala</p>
   <button type="button" onClick={open}>{action}<ChevronRight className="i" aria-hidden="true"/></button>
  </div>
  {metric>0&&!row.uncertain&&<div className="hero-metric"><strong>{metric}</strong><span>{impact.headcountGap>0?(metric===1?'vaga de equipe':'vagas de equipe'):'a revisar no turno'}</span></div>}
 </section>;
}

function Inspector({card,date,candidate,open,problem,headingRef}){
 const tone=stableTone(card),Icon=tone.Icon;
 const reviewed=stagesFor(card);
 return <aside className="inspector panel desktop-inspector" aria-label="Detalhe do turno">
  <div className="inspect-top"><span>Detalhe do turno</span><Badge tone={tone}/></div>
  <span className="inspect-icon"><Icon className="i" aria-hidden="true"/></span>
  <h2 ref={headingRef} tabIndex={-1}>{titleOf(card)}</h2>
  <p>{problem(card)}{reviewed.length>0?' · '+reviewed.join(' · '):''}</p>
  <div className="facts">
   <div className="fact"><small>Horário</small><strong>{timeOf(card.row.window)}</strong></div>
   <div className="fact"><small>Equipe prevista</small><strong>{staffing(card)}</strong></div>
  </div>
  <div className="next">
   {candidate&&card.impact.open&&date>=restaurantDay()&&<><h3>{candidate.external?'Opção externa':'Pessoa disponível para análise'}</h3>
    <div className="candidate"><span className="avatar" aria-hidden="true">{candidate.name?.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()}</span>
     <div><strong>{candidate.name}</strong><small>{candidate.jobTitle||'Confira a disponibilidade'}</small></div>
    </div></>}
   <button className="primary" type="button" onClick={open}>{card.impact.open?'Abrir análise de cobertura':'Ver detalhes do turno'}<ChevronRight className="i" aria-hidden="true"/></button>
   <p className="fine">Abrir a análise não altera a escala nem envia convite.</p>
  </div>
 </aside>;
}

export default function CoverageDayDesign({date,queue,matrix,priority,selected,expanded,toggleExpanded,open,select,canReorder,reorder,problem,candidate,headingRef,inspectorRef,personSelected}){
 const list=expanded?queue:queue.slice(0,3);
 return <div className="cockpit">
  <div className="maincol">
   {priority&&<PriorityHero card={priority} open={()=>open(priority)}/>}
   <section className="panel" aria-labelledby="coverage-day-priority-title">
    <header className="panel-head"><div><h2 id="coverage-day-priority-title">Fila de prioridades</h2><p>{shortDate(date)} · Necessidades em aberto primeiro</p></div>
     {queue.length>3&&<button type="button" className="plain" aria-expanded={expanded} onClick={toggleExpanded}>{expanded?'Mostrar menos':'Ver todos'}<ChevronRight className="i" aria-hidden="true"/></button>}
    </header>
    <div className="inbox">{list.length?list.map(card=>{
     const tone=stableTone(card),Icon=tone.Icon;
     const approved=stagesFor(card);
     const priorityDetail=card.row.sector==='cozinha'&&card.impact.roleGap>0?'Falta '+card.impact.roleGap+(card.impact.roleGap===1?' cozinheiro':' cozinheiros'):problem(card);
     return <div className="inbox-line" key={card.id} data-cov-drop={card.id}>
      <button type="button" className={'row'+(selected?.id===card.id?' selected':'')} aria-pressed={selected?.id===card.id} onClick={()=>select(card)}>
       <span className={'row-icon '+tone.kind}><Icon className="i" aria-hidden="true"/></span>
       <span><strong>{titleOf(card)}</strong><small>{timeOf(card.row.window)} · {approved[0]||priorityDetail}</small></span>
       <Badge tone={tone}/><ChevronRight className="i" aria-hidden="true"/>
      </button>
      {canReorder(card)&&<button type="button" className="reorder" data-cov-drag={card.id} data-cov-kind="card" aria-label={'Reordenar '+titleOf(card)} title="Reordenar na fila" onClick={()=>reorder(card)}><GripVertical className="i" aria-hidden="true"/></button>}
     </div>;
    }):<p className="empty">Nenhum turno para os filtros escolhidos.</p>}</div>
   </section>
   <section className="panel" aria-label="Mapa dos turnos">
    <header className="panel-head"><div><h2 ref={headingRef} tabIndex={-1}>Mapa dos turnos<span className="sr-only"> · Turnos de {dateLabel(date)}</span></h2><p>Equipe prevista / mínimo operacional</p></div></header>
    <div className="shifts">{matrix.map(card=>{
     const label=personSelected?'Ver prévia':card.impact.column==='needs'?'Ver opções':card.impact.column==='waiting'?'Acompanhar':'Ver cobertura';
     return <button type="button" key={card.id} className="shift" data-kind={stableTone(card).kind} data-cov-drop={card.id} aria-label={label+' · '+titleOf(card)} onClick={()=>open(card)}>
      <span><strong>{titleOf(card)}</strong><small>{timeOf(card.row.window)}</small></span><span className="staffing">{staffing(card,'/')}</span>
     </button>;
    })}</div>
   </section>
  </div>
  {selected&&<Inspector date={date} card={selected} candidate={candidate} problem={problem} headingRef={inspectorRef} open={()=>open(selected)}/>}
 </div>;
}
