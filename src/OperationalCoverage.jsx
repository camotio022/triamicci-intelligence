import React,{useCallback,useEffect,useRef,useState} from 'react';
import {AlertCircle,CalendarDays,CheckCircle2,ConciergeBell,CookingPot,GripVertical} from 'lucide-react';
import {reviewCoverageAssignment,wholeTurnAssignment} from '../server/coverage/operational.js';
import './roster-board.css';
import './kitchen.css';
import './triamicci-history.css';
import './coverage-workbench.css';
import CoverageMonth from './CoverageMonth.jsx';
import RecurringDraftImpact from './RecurringDraftImpact.jsx';
import {coverageCardId,coverageColumns,moveCoverageCard,projectCoverage,matchesCoverageRevision} from './coverage-board-state.js';
import {monthDates} from '../server/schedules/rules.js';
import {restaurantDay} from '../shared/operation-day.js';

export const feeMoney=value=>value==null?'Valor a definir':value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const shortDate=date=>date?.split('-').reverse().join('/')||'Data a definir';
const shifts={manha:'Manhã',noite:'Noite'};
const sectors={cozinha:'Cozinha',frente:'Frente'};

const hours=window=>window?window.start+'–'+window.end:'Horário a confirmar';
const candidateName=person=>person.name+' · '+(person.jobTitle||'Função a confirmar');


const initialOrder=['cozinha:manha','frente:manha','cozinha:noite','frente:noite'];
const priority={needs:0,waiting:1,resolved:2};
const proposalState={pending_acceptance:'Aguardando aceite',pending_approval:'Aguardando aprovação',approved:'Aprovada',completed:'Realizada',paid:'Paga'};
const proposalOrder=['pending_acceptance','pending_approval','approved','completed','paid'];
function options(row,person){
 const assignment=wholeTurnAssignment(row,person);
 const blocked=assignment?.first&&reviewCoverageAssignment(assignment).state==='blocked';
 const helps=row.roleGap&&person.matchesRole||row.headcountGap&&person.countsForMinimum||row.skillGap&&person.skillConfirmed;
 const reason=!helps?'Não cobre a função ou vaga que falta':!assignment?'Sem horário compatível com o turno':blocked?'A jornada somada ultrapassa o limite de revisão':'';
 return {assignment,available:!reason,reason};
}
const problems=(row,impact)=>[
 impact.headcountGap?impact.headcountGap+' '+(impact.headcountGap===1?'vaga':'vagas'):'',
 impact.roleGap?(row.sector==='cozinha'?'Falta cozinheiro':'Falta gestão'):'',
 impact.skillGap?'Montagem em atenção':'',
].filter(Boolean).join(' · ') || (impact.open?'Cobertura a confirmar':'Equipe suficiente');

function explainTurn(row,impact,intervals){
 const team=row.minimum==null
  ? `Há ${impact.count} ${impact.count===1?'pessoa com horário confirmado':'pessoas com horário confirmado'}.`
  : `O turno tem ${impact.count} de ${row.minimum} ${row.uncertain?'com horário confirmado':'pessoas previstas'}.`;
 const role=impact.roleGap
  ? (row.sector==='cozinha'?'Falta confirmar um cozinheiro para assumir o turno.':'Falta confirmar um gerente ou subgerente para assumir o turno.')
  : '';
 const skill=impact.skillGap&&row.skill==='montagem'&&Number.isInteger(row.skillCount)
  ? `No pico, ${row.skillCount+row.skillGap-impact.skillGap} de ${row.skillCount+row.skillGap} conseguem ficar na montagem ao mesmo tempo.`
  : '';
 const worst=intervals.reduce((current,item)=>!current||item.deficit>current.deficit?item:current,null);
 const interval=worst
  ? `Das ${worst.start} às ${worst.end}, ${worst.covered} de ${worst.minimum}${worst.skill?' na atividade de '+worst.skill:' no posto avaliado'}.`
  : '';
 return [team,role,skill,interval].filter(Boolean).join(' ');
}

function CoverageDrawer({card,data,context,date,plan,request,run,busy,selected,setSelected,close,renderProposal,onRecordAbsence,focus,actionError}){
 const {row,matches,impact,intervals,recurring}=card;
 const panel=useRef(null);
 const [failure,setFailure]=useState(false);
 const explanation=explainTurn(row,impact,intervals);
 const [editedNote,setNote]=useState(null);
 const note=editedNote??explanation;
 const [coveredStart,setCoveredStart]=useState(false);
 const [externalId,setExternalId]=useState('');
 const external=card.externalOptions?.find(p=>p.uid===externalId);
 const [absent,setAbsent]=useState(''),[absenceReason,setAbsenceReason]=useState('');
 const person=row.candidates.find(candidate=>candidate.uid===selected);
 const assignment=person&&options(row,person).available?options(row,person).assignment:null;
 const preview=person&&assignment&&projectCoverage(row,matches,intervals,recurring,person);
 const fixed=recurring.find(item=>item.uid===selected&&(!focus?.absentId||item.forUid===focus.absentId))||recurring.find(item=>item.uid===selected);
 const focusedPerson=focus?.staffId&&row.candidates.find(item=>item.uid===focus.staffId);
 const focusedRule=focus?.staffId&&(card.fixed||[]).find(item=>item.staffId===focus.staffId&&(!focus.absentId||item.absentId===focus.absentId))||focus?.staffId&&recurring.find(item=>item.uid===focus.staffId&&(!focus.absentId||item.forUid===focus.absentId));
 const planned=(card.fixed||[]).find(item=>item.staffId===selected&&item.absentId===focus?.absentId&&item.status==='fixed_planned'&&item.planningState!=='dismissed');
 const estimate=planned?planned.estimate:fixed?.paid===false?0:fixed?.paid===null?null:data.individualRates?.[selected]?.amount??data.configuredRates?.[person?.rateRole];
 const partial=assignment&&assignment.second.start!==row.window.start;
 const includedWithoutFee=recurring.filter(item=>item.applied&&item.available&&item.paid===false);
 const check=(!row.window&&'Qual é o horário deste turno? Confira a jornada cadastrada.')||
  (row.missingHours>0&&'Quais são os horários das pessoas sem jornada confirmada? Confira antes de decidir.')||
  (row.minimum==null&&'Quantas pessoas a Frente precisa neste turno? Confira o mínimo nas configurações.')||
  (row.uncertain&&'A gestão conta no mínimo da Frente? Confira as regras da unidade.');
 const timingQuestion=row.sector==='cozinha'&&context?.production?.pending>0
  ? 'Há produção pendente no dia. Alguma tarefa coincide com este turno?'
  : row.sector==='frente'&&context?.receiving?.records?.length>0
   ? 'Há recebimentos pendentes. Alguma conferência está prevista para este turno?'
   : '';
 useEffect(()=>{const dialog=panel.current;dialog.showModal();return ()=>{if(dialog.open)dialog.close();};},[]);
 return <dialog ref={panel} className="ti-cov-drawer" aria-labelledby="coverage-drawer-title" onCancel={event=>{event.preventDefault();close();}}>
  <header className="ti-cov-row ti-cwb-drawer-head"><div><span className="ti-cwb-kicker">{shortDate(date)} · {hours(row.window)}</span><h2 id="coverage-drawer-title">{sectors[row.sector]} · {shifts[row.shift]}</h2><span className="ti-cwb-status" data-status={impact.column}>{coverageColumns[impact.column]}</span></div><button type="button" className="ti-cov-quiet" onClick={close}>Fechar</button></header>
  {(failure||actionError)&&<p className="ti-cwb-drawer-error" role="alert">{actionError||'A ação não foi concluída. Confira os dados e tente novamente.'}</p>}
  <section className="ti-cov-drawer-block ti-cov-turn-summary">
   <h3>Situação do turno</h3>
   {(focusedPerson||focusedRule)&&<div className="ti-cov-coverage-why"><strong>Substituto indicado: {focusedPerson?.name||focusedRule?.name}</strong><p>O planejamento não autoriza a execução. {focusedPerson&&!options(row,focusedPerson).available?options(row,focusedPerson).reason+'. Selecione uma alternativa compatível ou revise a jornada na escala.':'Revise o horário e a necessidade antes de enviar convite.'}</p></div>}
   {focus?.staffId&&!focusedPerson&&!focusedRule&&<p role="status">O substituto indicado não está disponível para este turno na revisão atual. Confira as folgas, a função e os horários ou volte à escala.</p>}
   <p>{explanation}</p>
   {check&&<p className="ti-cov-coverage-why">{check}</p>}
   {timingQuestion&&<p className="ti-cov-coverage-why">{timingQuestion}</p>}
   {includedWithoutFee.map(item=><p key={item.uid+':'+item.forUid}>{item.name} já está na previsão como cobertura fixa sem taxa.</p>)}
   {impact.open&&!includedWithoutFee.length&&<p className="ti-cov-coverage-why">Nenhum remanejamento sem taxa foi confirmado para este turno.</p>}
  </section>
  <details className="ti-cov-drawer-block ti-cwb-disclosure">
   <summary>Escala e intervalos · {row.people.length} na escala{card.fixed?.length>0?' · '+card.fixed.length+' fixa(s)':''}</summary>
   {card.fixed?.length>0&&<div><h3>Responsabilidades previstas</h3>{card.fixed.map(f=><p key={f.coverageId}><strong>{f.name}</strong> · {f.absentName} · {({confirmed:'Planejamento confirmado',dismissed:'Dispensada',proposed:'Prevista',unavailable:'Indisponível'})[f.planningState]}. Não comprova execução.</p>)}</div>}
   <h3>Quem está no turno</h3>
   <ul className="ti-cov-team">{row.people.map(item=><li key={item.uid}><strong>{candidateName(item)}</strong><small>{hours(item.hours)}</small></li>)}</ul>
   {!row.people.length&&<p>Ninguém confirmado na escala.</p>}
   {intervals.length>1&&<details className="ti-cov-reasons"><summary>Horários que precisam de atenção</summary>
    {intervals.map((item,i)=><p key={i}>{item.skill||sectors[item.sector]||item.sector} · {item.start}–{item.end} · {item.covered}/{item.minimum}</p>)}
   </details>}
  </details>
   {onRecordAbsence&&date>=restaurantDay()&&plan.status==='published'&&row.people.length>0&&<details className="ti-cov-drawer-block ti-cwb-disclosure">
    <summary>Registrar indisponibilidade</summary>
    <form className="ti-cov-policy" onSubmit={async event=>{event.preventDefault();const result=await onRecordAbsence({planId:plan.id,date,staffId:absent,reason:absenceReason.trim()});setFailure(!result);}}>
     <label>Pessoa escalada<select required value={absent} onChange={event=>setAbsent(event.target.value)}>
      <option value="">Selecione</option>{row.people.map(item=><option key={item.uid} value={item.uid}>{item.name}</option>)}
     </select></label>
     <label>Motivo<textarea required maxLength={400} minLength={8} value={absenceReason} onChange={event=>setAbsenceReason(event.target.value)}/></label>
     <button type="submit" disabled={busy||!absent||absenceReason.trim().length<8}>Registrar e reavaliar</button>
    </form>
   </details>}
  {matches.filter(item=>!['declined','rejected','cancelled'].includes(item.status)).map(item=>renderProposal?.(item))}
  {impact.open&&date>=restaurantDay()&&<section className="ti-cov-drawer-block">
   <h3>Preparar reforço</h3>
   <ul className="ti-cov-team">{row.candidates.filter(item=>options(row,item).available&&!matches.some(p=>p.staffId===item.uid&&['pending_acceptance','pending_approval','approved','completed','paid'].includes(p.status))).map(item=>
    <li key={item.uid}><button type="button" aria-pressed={selected===item.uid} onClick={()=>{setSelected(item.uid);setCoveredStart(false);}}>{candidateName(item)}</button></li>)}</ul>
   {!!card.externalOptions?.length&&<details className="ti-cov-policy">
    <summary>Convocar profissional externo</summary>
    <p>Para turno integral, quando não há alternativa interna adequada. Registre a convocação depois de falar com o profissional. O sistema não envia contato.</p>
    <label>Profissional externo<select value={externalId} onChange={event=>setExternalId(event.target.value)}>
     <option value="">Selecione</option>{card.externalOptions.map(p=><option key={p.uid} value={p.uid}>{p.name} · {p.jobTitle}</option>)}
    </select></label>
    {external&&<><p>Turno integral: {hours(external.second)} · Pausa {external.second.breakStart}–{external.second.breakEnd} · {feeMoney(external.estimate)}</p>
     <label>Motivo da convocação<textarea maxLength={500} value={note} onChange={event=>setNote(event.target.value)}/></label>
     <button type="button" disabled={busy||note.trim().length<10} onClick={async()=>{
      const response=await run(()=>request('inviteExternal',{planId:plan.id,date,sector:row.sector,shift:row.shift,staffId:external.uid,reason:note,
       ...(focus?.absentId?{absentId:focus.absentId}:{})}));
      setFailure(!response);if(response)setExternalId('');
     }}>Registrar convocação externa</button></>}
   </details>}
   {!row.candidates.some(item=>options(row,item).available)&&!card.externalOptions?.length&&<p>Sem opção de convite agora. Confira as jornadas e a disponibilidade cadastrada.</p>}
   {row.candidates.some(item=>!options(row,item).available)&&<details className="ti-cov-reasons">
    <summary>Por que alguns nomes não aparecem para convite?</summary>
    <ul className="ti-cov-team">{row.candidates.filter(item=>!options(row,item).available).map(item=><li key={item.uid}><strong>{item.name}</strong><small>{options(row,item).reason}</small></li>)}</ul>
   </details>}
   {assignment&&preview&&<div className="ti-cov-invite">
    <strong>Prévia · {person.name}</strong>
    <p>{row.minimum!==null?impact.count+' → '+preview.count+' de '+row.minimum:preview.count+' pessoas previstas'} se o convite for aprovado.
     {impact.roleGap&&!preview.roleGap?(row.sector==='cozinha'?' Cobre a função de cozinheiro.':' Garante presença de gestão.'):''}
     {impact.skillGap>preview.skillGap?' Reforça a montagem.':''}
     {preview.headcountGap===1?' Ainda fica 1 vaga.':preview.headcountGap>1?` Ainda ficam ${preview.headcountGap} vagas.`:''}</p>
    {assignment.first&&<p>Jornada habitual · {hours(assignment.first)}</p>}
    {assignment.first&&['additional','smart'].includes(fixed?.mode)&&fixed.targetHours&&assignment.second.start===fixed.targetHours.start&&assignment.second.end===fixed.targetHours.end&&<p>Intervalo do reforço integral · {fixed.targetHours.breakStart}–{fixed.targetHours.breakEnd}. Após aceite e aprovação, poderá ser revalidado para a escala.</p>}
    <p>{assignment.first&&estimate!==0?'Período previsto da taxa':'Horário do reforço'} · {hours(assignment.second)} · {estimate===0?'Sem taxa':feeMoney(estimate)}</p>
    {partial&&<label className="ti-cov-check"><input type="checkbox" checked={coveredStart} onChange={event=>setCoveredStart(event.target.checked)}/>Confirmei quem cobre {row.window.start}–{assignment.second.start}</label>}
    {!person.hasAccount&&<p>Sem conta vinculada: registre a proposta e confirme o aceite diretamente com o colaborador antes da aprovação.</p>}
    <label>Motivo da cobertura<textarea maxLength={500} value={note} onChange={event=>setNote(event.target.value)}/></label>
    <button type="button" disabled={busy||note.trim().length<10||partial&&!coveredStart} onClick={async()=>{
     const response=await run(()=>request('inviteShift',{planId:plan.id,date,sector:row.sector,shift:row.shift,staffId:person.uid,reason:note,coveredStart,...(planned?{absentId:planned.absentId}:{})}));
     setFailure(!response);
     if(response){setSelected('');setCoveredStart(false);}
    }}>{person.hasAccount?'Enviar convite':'Registrar proposta'}</button>

   </div>}
  </section>}
 </dialog>;
}

export default function OperationalCoverage({data,request,run,busy,focus,preferenceKey,renderProposal,recordAbsence,onOpenDraft,active=true,showImpact=true,impactVersion=0,openToday=false,actionError}){
 const [planId,setPlanId]=useState(focus?.planId||'');
 const [chosenDate,setDate]=useState(focus?.date||null);
 const [preferences,setPreferences]=useState(()=>{
  try{const saved=JSON.parse(localStorage.getItem(preferenceKey));return {...(saved&&typeof saved==='object'?saved:{}),...focus?.shift&&{shift:focus.shift},...focus?.sector&&{sector:focus.sector}};}catch{return {};}
 });
 const {shift=focus?.shift||'todos',sector=focus?.sector||'todos'}=preferences;
 const order=Array.isArray(preferences.order)?[...new Set([...preferences.order.filter(key=>initialOrder.includes(key)),...initialOrder])]:initialOrder;
 const prefer=change=>setPreferences(previous=>({...previous,...change}));
 useEffect(()=>{try{localStorage.setItem(preferenceKey,JSON.stringify(preferences));}catch{/* view stays usable */}},[preferenceKey,preferences]);
 const [column,setColumn]=useState('all'),[personId,setPerson]=useState(''),[opened,setOpened]=useState(null),[selected,setSelected]=useState('');
 const pointer=useRef(null), ignoreClick=useRef(false), generation=useRef(0);
 const [result,setResult]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const today=restaurantDay();
 const activePlans=(data?.plans||[]).filter(item=>item.period>=today.slice(0,7));
 const plan=activePlans.find(item=>item.id===planId)||activePlans.find(item=>item.period===today.slice(0,7)&&item.status==='published')||activePlans[0];
 const period=plan?.period;
 const date=chosenDate?.startsWith(period+'-')?chosenDate:chosenDate===null&&openToday&&today.startsWith(period+'-')?today:'';
 const current=result?.planId===plan?.id&&result?.date===date?result:null;
 const cards=(current?.evaluation.shifts||[]).map(row=>{
  const matches=data.proposals.filter(p=>p.operational&&p.planId===plan.id&&matchesCoverageRevision(p,plan)&&p.date===date&&p.sector===row.sector&&p.shift===row.shift);
  const recurring=current.evaluation.recurring.filter(item=>item.sector===row.sector&&item.shift===row.shift);
  const intervals=current.evaluation.intervals.filter(item=>item.deficit&&(item.sector===row.sector||row.sector==='frente'&&['caixa','apoio','gestao'].includes(item.sector))&&
   (!row.window||item.start<row.window.end&&item.end>row.window.start));
  const impact=projectCoverage(row,matches,intervals,recurring);
   return {row,matches,recurring,externalOptions:(current.externalOptions||[]).filter(p=>p.shift===row.shift&&p.operationalSector===row.sector&&!matches.some(m=>m.external&&m.staffId===p.uid&&['pending_approval','approved','completed','paid'].includes(m.status))),fixed:(current.fixed||[]).filter(f=>f.shift===row.shift&&(f.sector==='cozinha'?'cozinha':'frente')===row.sector),intervals:impact.remainingIntervals,impact,id:coverageCardId(row)};
 });
 const visible=cards.filter(card=>(shift==='todos'||card.row.shift===shift)&&(sector==='todos'||card.row.sector===sector)).sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 const statusCounts=Object.fromEntries(Object.keys(coverageColumns).map(key=>[key,visible.filter(card=>card.impact.column===key).length]));
 const displayed=visible.filter(card=>column==='all'||card.impact.column===column).sort((a,b)=>priority[a.impact.column]-priority[b.impact.column]);
 const availablePeople=new Map();
 for(const card of visible.filter(card=>card.impact.open&&date>=today)){
  for(const person of card.row.candidates){
   if(options(card.row,person).available&&!card.matches.some(p=>p.staffId===person.uid&&['pending_acceptance','pending_approval','approved','completed','paid'].includes(p.status)))availablePeople.set(person.uid,person);
  }
 }
 const openedCard=cards.find(card=>card.id===opened);
 const open=(card,uid='')=>{
  const person=card.row.candidates.find(item=>item.uid===uid);
  if(uid&&(!card.impact.open||!options(card.row,person||{}).available||!availablePeople.has(uid)||
   card.matches.some(p=>p.staffId===uid&&['pending_acceptance','pending_approval','approved','completed','paid'].includes(p.status)))){
   setError('Essa pessoa não cobre este cartão. Confira os horários e a função.');return;
  }
  setError('');setSelected(uid);setOpened(card.id);setPerson('');
 };
 const evaluate=useCallback(async(id,day)=>{
  const attempt=++generation.current;
  setLoading(true);setError('');setPerson('');setOpened(null);
  try{
   const result=await request('assessShift',{planId:id,date:day,sector:'cozinha',shift:'noite',...(focus?.planId===id&&focus.date===day&&focus.absentId?{absentId:focus.absentId}:{})});
   if(attempt===generation.current)setResult({...result,planId:id,date:day});
  }catch(e){if(attempt===generation.current){setResult(null);setError(e.message);}}
  finally{if(attempt===generation.current)setLoading(false);}
 },[request,focus?.planId,focus?.date,focus?.absentId]);
 const activeId=plan?.id;
 const choose=(day,turn,area)=>{
  setDate(day);setPerson('');setColumn('all');
  if(turn||area)prefer({...turn&&{shift:turn},...area&&{sector:area}});
 };
 const alertFocus=useRef(focus?.sector&&focus?.shift?focus.sector+':'+focus.shift:null);
 const dayFocus=useRef('');
 const dayHeading=useRef(null);
 const chooseFromMonth=(day,turn,area)=>{
  choose(day,turn,area);
  if(!window.matchMedia('(max-width: 720px)').matches)return;
  if(current?.date===day)dayHeading.current?.focus();
  else dayFocus.current=day;
 };
 useEffect(()=>{
  // A native modal blocks the whole document, even under a hidden tab.
  if(!active)return;
  if(current&&alertFocus.current){const target=cards.find(c=>c.id===alertFocus.current);const candidate=target?.row.candidates.find(p=>p.uid===focus?.staffId);setSelected(candidate&&options(target.row,candidate).available?candidate.uid:'');setOpened(alertFocus.current);alertFocus.current=null;}
  if(current&&dayFocus.current===current.date){dayHeading.current?.focus();dayFocus.current='';}
 },[active,current]);
 useEffect(()=>{
  if(activeId&&date)void evaluate(activeId,date);
  return ()=>{generation.current++;};
 },[activeId,date,evaluate,plan?.revision,data?.operationalPolicy,data?.people]);

 function pointerDown(event){
  const grip=event.target.closest('[data-cov-drag]');
  if(!grip||grip.disabled||event.button!==0||event.pointerType==='touch')return;
  pointer.current={id:event.pointerId,x:event.clientX,y:event.clientY,key:grip.dataset.covDrag,kind:grip.dataset.covKind};
  grip.setPointerCapture(event.pointerId);
 }
 function pointerMove(event){
  const drag=pointer.current;
  if(!drag||drag.id!==event.pointerId)return;
  if(!drag.moved&&Math.hypot(drag.x-event.clientX,drag.y-event.clientY)<8)return;
  drag.moved=true;
  const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-cov-drop]');
  if(drag.target!==target){
   drag.target?.classList.remove('drop-active');
   target?.classList.add('drop-active');drag.target=target;
  }
 }
 function pointerEnd(event){
  const drag=pointer.current;
  if(!drag||drag.id!==event.pointerId)return;
  pointer.current=null;drag.target?.classList.remove('drop-active');
  if(!drag.moved)return;
  ignoreClick.current=true;requestAnimationFrame(()=>{ignoreClick.current=false;});
  if(event.type==='pointercancel')return;
  const drop=document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-cov-drop]');
  const target=visible.find(card=>card.id===drop?.dataset.covDrop);
  if(!target)return;
  if(drag.kind==='person'){open(target,drag.key);return;}
  const source=visible.find(card=>card.id===drag.key);
  if(source?.impact.column===target.impact.column)prefer({order:moveCoverageCard(order,drag.key,target.id)});
 }
 return <section className="roster-board ti-cov-workspace ti-cwb" onPointerDown={pointerDown} onPointerMove={pointerMove}
  onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onClickCapture={event=>{if(ignoreClick.current){event.preventDefault();event.stopPropagation();}}}>
  <div className="ti-cwb-toolbar" role="group" aria-label="Filtros de cobertura">
   <label>Data <span className="ti-cwb-date-control">
    <span className="ti-cwb-date-display" aria-hidden="true">{date?shortDate(date):'Selecionar'}<CalendarDays size={15}/></span>
    <input type="date" aria-label="Data" required value={date} min={period?period+'-01':undefined} max={period?monthDates(period).at(-1):undefined} onChange={event=>choose(event.target.value)}/>
   </span></label>
   <label>Turno <select value={shift} onChange={event=>{prefer({shift:event.target.value});setPerson('');setColumn('all');}}>
    {Object.entries({todos:'Todos',...shifts}).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   <label>Setor <select value={sector} onChange={event=>{prefer({sector:event.target.value});setPerson('');setColumn('all');}}>
    {Object.entries({todos:'Todos',...sectors}).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   {current&&<div role="group" aria-label="Colunas do quadro"><label>Situação <select aria-label="Situação do turno" value={column} onChange={event=>setColumn(event.target.value)}>
    <option value="all">Todas ({visible.length})</option>
    {Object.entries(coverageColumns).map(([id,label])=><option value={id} key={id}>{label} ({statusCounts[id]})</option>)}
   </select></label></div>}
   {activePlans.length>1&&<label className="ti-cwb-plan-control">Escala <select value={activeId} onChange={event=>{setPlanId(event.target.value);setDate(null);setPerson('');setColumn('all');}}>
    {activePlans.map(item=><option value={item.id} key={item.id}>{item.title} · {item.period}</option>)}</select></label>}
  </div>
  {!activeId&&<p className="panel ti-cov-feedback" role="status">{data?'Nenhuma escala disponível para avaliar.':'Carregando a escala…'}</p>}
  {loading&&<p className="panel ti-cov-feedback" role="status">Conferindo o turno…</p>}
  {error&&<p className="team-error" role="alert">{error} {activeId&&<button type="button" className="action quiet" onClick={()=>evaluate(activeId,date)}>Tentar novamente</button>}</p>}
  {current&&<div className="ti-cwb-day">
   <section className="ti-operations-overview ti-cwb-overview" aria-label="Resumo da cobertura">
    <h2 ref={dayHeading} tabIndex={-1}>Turnos de {shortDate(date)}</h2>
    <div className="ti-operations-primary" role="status">
     <div className="ti-operations-status-icon">{statusCounts.needs>0||statusCounts.waiting>0?<AlertCircle size={26} aria-hidden="true"/>:<CheckCircle2 size={26} aria-hidden="true"/>}</div>
     <div className="ti-operations-status-copy">
      <strong>{!visible.length?'Nenhum turno nos filtros':statusCounts.needs===1?'1 turno precisa de atenção':statusCounts.needs>1?statusCounts.needs+' turnos precisam de atenção':statusCounts.waiting>0?'Há coberturas em andamento':'Nenhuma pendência no quadro'}</strong>
      <span>{statusCounts.waiting} aguardando · {statusCounts.resolved} {statusCounts.resolved===1?'resolvido':'resolvidos'} · {plan.status==='published'?'Escala publicada':'Escala em preparação'}</span>
     </div>
    </div>
   </section>
   <div className="kitchen-actions ti-cwb-shifts">
    {displayed.map(card=>{
     const countInColumn=visible.filter(item=>item.impact.column===card.impact.column).length;
     const statuses=proposalOrder.flatMap(key=>{const count=card.matches.filter(proposal=>proposal.status===key).length;return count?[{key,count}]:[];});
     const ShiftIcon=card.row.sector==='cozinha'?CookingPot:ConciergeBell;
     return <article key={card.id} className="kitchen-action ti-cwb-shift" data-cov-drop={card.id} data-selected={!!personId} data-status={card.impact.column}>
      <header className="ti-cwb-shift-head">
       <ShiftIcon size={24} aria-hidden="true"/>
       {countInColumn>1&&<button type="button" className="ti-cwb-reorder" aria-label={'Reordenar '+sectors[card.row.sector]+' '+shifts[card.row.shift]} title="Arrastar para reordenar" data-cov-drag={card.id} data-cov-kind="card"
        onClick={()=>{const peers=visible.filter(item=>item.impact.column===card.impact.column);const i=peers.indexOf(card);const other=peers[i===0?1:i-1];if(other)prefer({order:moveCoverageCard(order,card.id,other.id)});}}><GripVertical size={16} aria-hidden="true"/></button>}
      </header>
      <div className="ti-cwb-shift-title"><h3>{sectors[card.row.sector]} · {shifts[card.row.shift]}</h3><small>{hours(card.row.window)} · {card.row.minimum===null?card.impact.count+' com horário':card.impact.count+'/'+card.row.minimum+' na equipe'}</small></div>
      <div className="ti-cwb-shift-info"><span className="ti-cwb-turn-state">{coverageColumns[card.impact.column]}</span><span>{problems(card.row,card.impact)}</span>
       {statuses.length>0&&<ul className="ti-cwb-stage-list" aria-label="Andamento das coberturas">{statuses.map(({key,count})=><li key={key}>{count} {proposalState[key].toLowerCase()}</li>)}</ul>}
      </div>
      <button type="button" className="ti-cwb-shift-open" onClick={()=>open(card,personId)}>{personId?'Ver prévia':card.impact.column==='needs'?'Ver opções':card.impact.column==='waiting'?'Acompanhar':'Ver cobertura'}</button>
     </article>;
    })}
    {!displayed.length&&<p className="ti-cwb-empty">{visible.length?'Nenhum turno neste estado.':'Nenhum turno para os filtros escolhidos.'}</p>}
   </div>
   {availablePeople.size>0&&<details className="ti-cwb-disclosure ti-cwb-pool" aria-label="Pessoas para reforço">
    <summary>Pessoas para reforço · {availablePeople.size}</summary>
    <p>Selecione uma pessoa e depois o turno, ou arraste o nome.</p>
    <div className="ti-cwb-people">{[...availablePeople.values()].map(person=><button key={person.uid} type="button" aria-pressed={personId===person.uid} data-cov-drag={person.uid} data-cov-kind="person" onClick={()=>setPerson(personId===person.uid?'':person.uid)}>{candidateName(person)}</button>)}</div>
    {personId&&<small role="status">Selecione um turno para ver a prévia.</small>}
   </details>}
  <details className="ti-cwb-disclosure ti-cov-context">
   <summary>Contexto operacional do dia</summary>
   {current.context?<div className="ti-cov-context-grid">
    <section><h3>Produção</h3><p>{current.context.production?.total||0} tarefa(s) interna(s){current.context.production?.late?` · ${current.context.production.late} atrasada(s)`:''}{current.context.production?.in_progress?` · ${current.context.production.in_progress} em andamento`:''}{current.context.production?.pending?` · ${current.context.production.pending} pendente(s)`:''}.</p>{current.context.production?.note&&<small>{current.context.production.note}</small>}</section>
    <section><h3>Estoque</h3><p>{current.context.stock?.low?.length||0} item(ns) abaixo do mínimo{current.context.stock?.unknown?` · ${current.context.stock.unknown} sem saldo confirmado`:''}.</p>{Array.isArray(current.context.stock?.low)&&current.context.stock.low.length>0&&<ul>{current.context.stock.low.slice(0,5).map((item,i)=><li key={item.id||item.name||i}><strong>{item.name||item.id||'Item'}</strong>{item.quantity!=null?` · ${item.quantity}${item.unit?` ${item.unit}`:''}`:''}{item.minStock!=null?` / mín. ${item.minStock}`:''}</li>)}</ul>}{current.context.stock?.partial&&<small>Leitura parcial do estoque.</small>}</section>
    <section><h3>Pedidos de compra</h3><p>{current.context.purchases?.records?.length||0} registro(s) consultado(s){current.context.purchases?.partial?' (parcial)':''}.</p>{current.context.purchases?.note&&<small>{current.context.purchases.note}</small>}</section>
    <section><h3>Recebimentos</h3><p>{current.context.receiving?.records?.length||0} conferência(s) pendente(s){current.context.receiving?.partial?' (parcial)':''}.</p>{current.context.receiving?.note&&<small>{current.context.receiving.note}</small>}</section>
    <section><h3>Demanda</h3><p>{current.context.demand?.status==='unknown'?'Não confirmada para o turno.':String(current.context.demand?.status||'Registrada.')}</p>{current.context.demand?.note&&<small>{current.context.demand.note}</small>}</section>
   </div>:<p>Contexto operacional indisponível para este dia.</p>}
  </details>
  </div>}
  {showImpact&&onOpenDraft&&plan?.status==='draft'&&<RecurringDraftImpact plans={[plan]} preferredId={plan.id} policy={data?.operationalPolicy} request={request} onOpenDraft={onOpenDraft} refreshKey={impactVersion} compact/>}
  <CoverageMonth shift={shift} sector={sector} plan={plan} request={request} today={today} selected={date} choose={chooseFromMonth}
   alerts={data?.alerts} proposals={data?.proposals} policy={data?.operationalPolicy} onOpenAlert={item=>{alertFocus.current=item.sector+':'+item.shift;choose(item.date,item.shift,item.sector);if(active&&current?.date===item.date){setOpened(alertFocus.current);alertFocus.current=null;}}}/>
  {active&&openedCard&&<CoverageDrawer key={openedCard.id} card={openedCard} data={data} context={current.context} date={date} actionError={actionError} plan={plan} request={request} run={run} busy={busy} selected={selected} setSelected={setSelected} focus={focus?.date===date&&focus?.sector===openedCard.row.sector&&focus?.shift===openedCard.row.shift?focus:null} close={()=>setOpened(null)} renderProposal={renderProposal} onRecordAbsence={recordAbsence?async payload=>{const response=await recordAbsence(payload);if(response)await evaluate(activeId,date);return response;}:null}/>}
 </section>;
}
export {CoveragePolicyForm} from './CoveragePolicyForm.jsx';

export function CoverageSettlement({proposal,busy,run,request}){
 const [start,setStart]=useState(proposal.second?.start||''),[end,setEnd]=useState(proposal.second?.end||'');
 const [paidDate,setPaidDate]=useState(restaurantDay());
 if(!proposal.operational)return null;
 if(proposal.status==='paid')return <p>Pago em {shortDate(proposal.paidDate)} · {feeMoney(proposal.fee?.amount)}</p>;
 const completing=proposal.status==='approved';
 if(!completing&&proposal.status!=='completed')return null;
 if(!completing&&proposal.fixedFeePolicy===false)return <p>Cobertura realizada sem taxa.</p>;
 return <details className="ti-cwb-disclosure ti-cwb-settlement">
  <summary>{completing?'Registrar realização':'Registrar pagamento'}</summary>
  <form className="ti-cov-policy" onSubmit={e=>{e.preventDefault();run(()=>request(completing?'completeCoverage':'payCoverage',completing?{id:proposal.id,actualStart:start,actualEnd:end}:{id:proposal.id,paidDate}));}}>
   {completing?<div className="ti-cov-fields"><label>Início efetivo da taxa<input type="time" required value={start} onChange={e=>setStart(e.target.value)}/></label><label>Fim efetivo da taxa<input type="time" required value={end} onChange={e=>setEnd(e.target.value)}/></label></div>:
    <><p>{feeMoney(proposal.fee?.amount)} · previsão {shortDate(proposal.fee?.dueDate)}</p><label>Pago em<input type="date" required value={paidDate} min={proposal.date} max={restaurantDay()} onChange={e=>setPaidDate(e.target.value)}/></label></>}
   <button type="submit" disabled={busy||(completing?proposal.date>restaurantDay():proposal.fee?.amount==null)}>{completing?'Confirmar turno realizado':'Confirmar pagamento'}</button>
  </form>
 </details>;
}
