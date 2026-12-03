import useAppConfirmation from './useAppConfirmation.jsx';
import {requestJson} from './api-client.js';
import {MANAGEMENT_ROLES} from '../server/permissions/v31-policy.js';
import {apiFetch} from './api-fetch.js';
import {useUnitLive} from './useUnitLive.js';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {sessionAuth as auth} from './firebase.js';import {monthDates} from '../server/schedules/rules.js';import {useFeedback} from './FeedbackProvider.jsx';import './operations-planning.css';import './notifications.css';
import {canManagePublishedSchedule,publishedSchedulePhase,restaurantDay} from '../server/schedules/restaurant-today.js';
import {carryFiveTwoRoster,reconcileDraftStaff,inheritBoundaryPairs,reconcileFiveTwo,fiveTwoWeeks,shiftScheduleDate} from '../server/schedules/five-two.js';
import RosterBoard from './RosterBoard.jsx';
import PublishedRoster from './PublishedRoster.jsx';
import ScheduleWeekFocus,{ScheduleFocusHeader} from './ScheduleWeekFocus.jsx';
import {ChevronDown,SlidersHorizontal} from 'lucide-react';
import './schedule-workspace.css';
import PlannedJourneys from './PlannedJourneys.jsx';
import RecurringCoveragePlanning from './RecurringCoveragePlanning.jsx';
import {operatingExceptionsForMonth,policyForSchedule} from '../server/schedules/operating-days.js';
import {generateMonth} from '../server/schedules/generate-month.js';
import {essentialCoverageIssues} from '../server/schedules/essential-coverage.js';

const emptyRoster={weekly:{},sundays:{}};
const chosenImmutable=(plans,id)=>plans.some(p=>p.id===id&&p.status!=='draft');

async function call(action,extra={}){
 return requestJson('/api/members/manage',{module:'schedules',action,...extra},{sessionMessage:'Faça login novamente.',formatError:data=>[data.message,...(data.issues||[]).slice(0,5)].join(' · ')});
}
async function coverageApi(){
 return requestJson('/api/coverage/manage',{action:'planningRules'},{sessionMessage:'Faça login novamente.',formatError:data=>data.message});
}
async function membersApi(){
 const call=action=>requestJson('/api/members/manage',{action},{sessionMessage:'Faça login novamente.',formatError:data=>data.message||'Cadastro Mestre indisponível.'});
 const sd=await call('masterRegistryPreview');
 const registry=(sd.registry||[]).filter(p=>p.status==='active');
 const people=sd.activated?registry.map(p=>({uid:p.id,accountUid:p.accountUid||null,name:p.name,status:p.status,professional:{sector:p.sector,shift:p.shift,availability:p.availability||[],jobTitle:p.jobTitle,skills:p.skills||[],certifications:p.certifications||[]},fixedWeekday:p.fixedWeekday,sundayFixedWeekday:p.sundayFixedWeekday,registry:true})):(await call('profiles')).members||[];
 return {activated:!!sd.activated,registeredCount:registry.length,people};
}
const labels={draft:'Rascunho',in_review:'Em análise',approved:'Aprovada',published:'Publicada',withdrawn:'Retirada do Mural',superseded:'Substituída',work:'Trabalho',off:'Folga',leave:'Ausência',monthly_sunday:'Domingo mensal'};
function scheduleLabel(plan,today){
 const phase=publishedSchedulePhase(plan,today);
 return phase==='ended'?'Encerrada':phase==='upcoming'?'Publicação futura':labels[plan.status]||plan.status;
}
export default function SchedulePlanner({membership,onOpenCoverage,initialPlanId}){
 const {askConfirmation,confirmationSheet}=useAppConfirmation();
 const {notify}=useFeedback(),[plans,setPlans]=useState([]),[people,setPeople]=useState([]),[selected,setSelected]=useState(''),[title,setTitle]=useState('Escala da equipe'),[period,setPeriod]=useState(restaurantDay().slice(0,7)),[entries,setEntries]=useState([]);
 const [coveragePolicy,setCoveragePolicy]=useState({});
 const [coverageRates,setCoverageRates]=useState({rates:{},individualRates:{}});
 const [coverageRules,setCoverageRules]=useState([]),[draftRevision,setDraftRevision]=useState(null);
 const [roster,setRoster]=useState(emptyRoster),[undoHistory,setUndoHistory]=useState([]),[rosterDirty,setRosterDirty]=useState(false);
 const [titleDirty,setTitleDirty]=useState(false);
 const hasUnsaved=rosterDirty||titleDirty;
 const [scheduleView,setScheduleView]=useState('active');
 const [editorVisited,setEditorVisited]=useState(Boolean(initialPlanId));
 const [withdrawTarget,setWithdrawTarget]=useState(null),[withdrawReason,setWithdrawReason]=useState(''),[withdrawHistory,setWithdrawHistory]=useState(false);
 const [approvedLeaves,setApprovedLeaves]=useState([]);
 const [registryState,setRegistryState]=useState({activated:false,registeredCount:0});
 const [loaded,setLoaded]=useState(false);
 const [today,setToday]=useState(()=>restaurantDay());
 const currentMonth=today.slice(0,7);
 useEffect(()=>{const tick=()=>setToday(restaurantDay());const interval=setInterval(tick,30000);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(interval);document.removeEventListener('visibilitychange',tick);}},[]);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const allowed=MANAGEMENT_ROLES.includes(membership.role);
 const refresh=useCallback(async(silent=false)=>{if(!silent)setLoading(true);setError('');try{const [p,m,l,c]=await Promise.all([call('list'),membersApi(),call('leaveList'),coverageApi()]);setCoverageRules(c.requirements||[]);setCoveragePolicy(c.operationalPolicy||{});setCoverageRates({rates:c.configuredRates||{},individualRates:c.individualRates||{}});setApprovedLeaves((l.requests||[]).filter(x=>x.status==='approved'));setPlans(p.schedules||[]);setRegistryState({activated:m.activated,registeredCount:m.registeredCount});setPeople(m.people.filter(x=>x.status==='active'));setLoaded(true)}catch(e){setError(e.message)}finally{setLoading(false)}},[]);
 useUnitLive(membership?.unitId,initial=>refresh(!initial),{domains:['schedules','team','coverage'],refreshKey:membership.role});

 const inherited=useMemo(()=>carryFiveTwoRoster(period,plans,people),[period,plans,people]);
 const rawRoster=!selected&&!rosterDirty?inherited:roster;
 const boundary=useMemo(()=>inheritBoundaryPairs({period,roster:rawRoster,plans,members:people}),[period,rawRoster,plans,people]);
 const {lockedWeeks}=boundary;
 const boardRoster=useMemo(()=>chosenImmutable(plans,selected)?rawRoster:reconcileDraftStaff({
  ...boundary.roster,sundayPolicy:'replacement',sundayFixed:{...inherited.sundayFixed,...rawRoster.sundayFixed},
 },people),[rawRoster,inherited,plans,selected,boundary,people]);
 const chosen=plans.find(x=>x.id===selected);
 const validMonth=monthDates(period).length>0;
 const reconcile=useCallback(next=>{
  if(!validMonth)return {entries:[],conflicts:[]};
  const weeks=fiveTwoWeeks(period);
  const extendedDates=weeks.flatMap(week=>Array.from({length:7},(_,index)=>shiftScheduleDate(week,index)));
  return reconcileFiveTwo({period,members:people,roster:next,plans,approvedLeaves,timeOffExceptions:operatingExceptionsForMonth(period,coveragePolicy.timeOffExceptions),dates:extendedDates});
 },[validMonth,period,people,plans,approvedLeaves,coveragePolicy.timeOffExceptions]);
 const resolved=useMemo(()=>reconcile(boardRoster),[reconcile,boardRoster]);
 const boardEntries=chosen&&chosen.status!=='draft'?entries:resolved.entries;
 const setBoard=(next=emptyRoster)=>{setRoster(next);setUndoHistory([]);setRosterDirty(false);setTitleDirty(false);};
 const open=async p=>{
  if(hasUnsaved&&!await askConfirmation('Abrir outra escala e descartar as alterações deste rascunho?'))return;
  setSelected(p.id);setDraftRevision(p.revision);setTitle(p.title);setPeriod(p.period);setEntries(p.entries||[]);
  setBoard(p.roster||emptyRoster);setError('');
 };
 const resumed=useRef(null);
 useEffect(()=>{
  if(!loaded||resumed.current===(initialPlanId||'default'))return;
  resumed.current=initialPlanId||'default';
  const drafts=plans.filter(item=>item.roster&&item.status==='draft'&&!item.archivedAt);
  const current=drafts.filter(item=>item.period===currentMonth);
  const draft=initialPlanId?drafts.find(item=>item.id===initialPlanId):!selected&&!hasUnsaved&&current.length===1?current[0]:null;
  if(draft)void open(draft);
  else if(initialPlanId)setError('O rascunho selecionado não está mais disponível.');
 },[initialPlanId,loaded,plans,currentMonth]);
 const reset=(nextPeriod=period)=>{
  setSelected('');setDraftRevision(null);setTitle('Escala da equipe');setEntries([]);setError('');
  setPeriod(nextPeriod);setBoard(carryFiveTwoRoster(nextPeriod,plans,people));
 };
 const startNew=async(nextPeriod=period<currentMonth?currentMonth:period)=>{
  if(hasUnsaved&&!await askConfirmation('Descartar as alterações deste rascunho?'))return;
  reset(nextPeriod);
  setScheduleView('active');
 };
 const updateRoster=next=>{setUndoHistory(old=>[...old.slice(-29),{roster:boardRoster,dirty:rosterDirty}]);setRoster(next);setRosterDirty(true);};
 const undoRoster=()=>{
  const previous=undoHistory.at(-1);
  if(!previous)return;
  setRoster(previous.roster);setRosterDirty(previous.dirty);setUndoHistory(old=>old.slice(0,-1));
 };
 const save=async()=>{
  setBusy(true);
  try{
   const payloadEntries=boardEntries.filter(entry=>entry.date.startsWith(period));
   const result=await call('saveDraft',{id:selected||undefined,expectedRevision:draftRevision,period,title,entries:payloadEntries,roster:boardRoster});
   notify(result.message,'success');
   setRoster(boardRoster);
   setSelected(result.id);setDraftRevision(result.revision);setEntries(payloadEntries);
   setRosterDirty(false);setTitleDirty(false);setUndoHistory(old=>old.map(snapshot=>({...snapshot,dirty:true})));
   await refresh(true);
  }catch(e){setError(e.message);notify(e.message,'error')}finally{setBusy(false)}
 };
 const transition=async action=>{const acknowledgeCoveragePending=action==='publish'&&critical.length>0;if(acknowledgeCoveragePending&&!await askConfirmation('Publicar a escala habitual com '+critical.length+' pendências de cobertura ainda abertas? Isso não confirma reforços, presença ou autorização de jornada.'))return;setBusy(true);try{const d=await call(action,{id:selected,...(acknowledgeCoveragePending?{acknowledgeCoveragePending:true}:{})});notify(d.message,'success');if(action==='returnDraft')setDraftRevision(old=>(old||0)+1);await refresh()}catch(e){setError(e.message);notify(e.message,'error')}finally{setBusy(false)}};
 const effectivePolicy=chosen&&chosen.status!=='draft'?policyForSchedule(chosen,coveragePolicy):coveragePolicy;
 const [reinforcementReview,setReinforcementReview]=useState(null);
 const [reinforcementError,setReinforcementError]=useState('');
 const reviewEnabled=Boolean(chosen&&!chosen.archivedAt&&['draft','in_review','approved'].includes(chosen.status)&&!hasUnsaved);
 useEffect(()=>{
  let active=true;setReinforcementReview(null);setReinforcementError('');
  if(reviewEnabled)call('reviewReinforcements',{id:chosen.id}).then(result=>{if(active)setReinforcementReview(result)}).catch(e=>{if(active)setReinforcementError(e.message)});
  return()=>{active=false};
 },[reviewEnabled,chosen?.id,chosen?.revision,plans,coveragePolicy]);
 const reinforcements=chosen?.status==='published'?chosen.coverageReinforcements||[]:
  reviewEnabled&&reinforcementReview?.id===chosen.id&&reinforcementReview?.revision===chosen.revision?reinforcementReview.reinforcements||[]:[];
 const critical=essentialCoverageIssues({period,entries:boardEntries,people,operatingExceptions:effectivePolicy.operatingExceptions,reinforcements});
 const revise=async p=>{if(!p.roster)return;if(hasUnsaved&&!await askConfirmation('Descartar alterações do rascunho atual?'))return;reset(p.period);setTitle(p.title);setRoster(p.roster);setRosterDirty(true);setTitleDirty(true);setScheduleView('active');};
 const archivedPlans=plans.filter(p=>p.archivedAt);
 const activePlans=plans.filter(p=>p.period>=currentMonth&&!p.archivedAt&&!['withdrawn','superseded'].includes(p.status)&&(p.roster||canManagePublishedSchedule(p,today)));
 const historical=plans.filter(p=>!p.archivedAt&&(['withdrawn','superseded'].includes(p.status)||publishedSchedulePhase(p,today)==='ended'||p.roster&&p.period<currentMonth));
 const openPublication=canManagePublishedSchedule(chosen,today);
 const endedPublication=publishedSchedulePhase(chosen,today)==='ended';
 const mayWithdraw=(target,day)=>canManagePublishedSchedule(target,day)||(withdrawHistory&&publishedSchedulePhase(target,day)==='ended');
 const visibleWithdraw=mayWithdraw(withdrawTarget,today)?withdrawTarget:null;
 const withdraw=async()=>{
  if(busy||!mayWithdraw(withdrawTarget,restaurantDay())||withdrawReason.trim().length<8)return;
  setBusy(true);try{const result=await call('withdrawPublication',{id:withdrawTarget.id,reason:withdrawReason.trim()});notify(result.message,'success');if(selected===withdrawTarget.id)reset();setWithdrawTarget(null);setWithdrawReason('');await refresh(true)}catch(e){setError(e.message);notify(e.message,'error')}finally{setBusy(false)}
 };
 const requestWithdrawal=(p,fromHistory=false)=>{
  const day=restaurantDay();
  if(!canManagePublishedSchedule(p,day)&&!(fromHistory&&publishedSchedulePhase(p,day)==='ended'))return;
  setWithdrawHistory(fromHistory);setWithdrawTarget(p);setWithdrawReason('');
 };
 const changeArchive=async(p,action)=>{
  if(busy)return;
  if(action==='scheduleArchive'&&!await askConfirmation('Mover esta escala para a lixeira? O histórico será preservado e a escala poderá ser restaurada.'))return;
  setBusy(true);
  try{const result=await call(action,{id:p.id});notify(result.message,'success');if(selected===p.id)reset();await refresh(true)}
  catch(e){setError(e.message);notify(e.message,'error')}finally{setBusy(false)}
 };
 if(!allowed)return <section className="ti-planning"><h1>Escalas</h1><p>Consulte suas escalas publicadas no Mural.</p></section>;
 const generate=async()=>{
  if(!await askConfirmation('Gerar as folgas do mês? A proposta pode reorganizar folgas não travadas. Revise antes de salvar.'))return;
  const result=generateMonth({period,roster:boardRoster,people,plans,lockedWeeks,policy:coveragePolicy,reconcile,rates:coverageRates.rates,individualRates:coverageRates.individualRates,requirements:coverageRules});
  if(result.issues.length){setError(result.issues.join(' · '));return;}
  updateRoster(result.roster);notify('Proposta mensal gerada. '+result.essential.length+' necessidades de cobertura para revisar.','success');
 };
 const workflow=chosen?.archivedAt?null:<div className="ti-planning-actions">
  {chosen?.status==='draft'&&<button disabled={busy||hasUnsaved} type="button" onClick={()=>transition('submit')}>Enviar para análise</button>}
  {chosen?.status==='in_review'&&<button disabled={busy} type="button" onClick={()=>transition('approve')}>Aprovar escala</button>}
  {chosen?.status==='approved'&&<button disabled={busy||(reviewEnabled&&!reinforcementReview&&!reinforcementError)} type="button" onClick={()=>transition('publish')}>Publicar no Mural</button>}
  {['in_review','approved'].includes(chosen?.status)&&<button disabled={busy} type="button" onClick={()=>transition('returnDraft')}>Devolver ao rascunho</button>}
  {endedPublication&&<p role="status">Escala encerrada. Os lançamentos e as jornadas deste mês ficam no histórico.</p>}
  {openPublication&&<><p role="status">Esta versão está publicada.{chosen.coveragePending?.length>0?' Havia '+chosen.coveragePending.length+' necessidades de cobertura abertas na publicação.':''}</p>{chosen.roster&&<button type="button" disabled={busy} onClick={()=>revise(chosen)}>Criar revisão</button>}<button type="button" disabled={busy} onClick={()=>requestWithdrawal(chosen)}>Retirar do Mural</button></>}
 </div>;
 const canPlan=(!chosen||chosen.status==='draft')&&!chosen?.archivedAt;
 const canSave=!resolved.conflicts.length&&people.length>0&&(!registryState.registeredCount||registryState.activated);
 const coverageForDate=chosen&&!endedPublication&&!hasUnsaved&&!chosen.archivedAt&&onOpenCoverage?(date=>onOpenCoverage({date,planId:chosen.id})):null;
 const jumpEditor=(id)=>{
  const target=document.getElementById(id);
  if(!target)return;
  if(target.tagName==='DETAILS')target.open=true;
  const heading=target.querySelector('summary')||target;
  heading.focus({preventScroll:true});
  target.scrollIntoView({block:'start'});
 };
 const weekStatus=chosen?(scheduleLabel(chosen,today)||'Escala')+' · v'+(draftRevision||chosen.revision):'Novo rascunho';
 return <section className="ti-roster-planner ti-schedule-workspace tif-planner" data-unsaved-navigation={hasUnsaved||undefined}>
 <ScheduleFocusHeader status={weekStatus} onPlan={()=>jumpEditor('tif-editor')}/>
 {validMonth&&<ScheduleWeekFocus key={'focus-'+period} period={period} currentMonth={currentMonth} today={today} plan={chosen}
  entries={boardEntries} members={people} requirements={coverageRules} policy={effectivePolicy} onChangePeriod={startNew}
  onOpenCoverage={coverageForDate} busy={busy||loading} loading={!loaded&&loading} error={!loaded?error:''} onRetry={()=>refresh()}/>}
 <details className="tif-editor" id="tif-editor" open={initialPlanId?true:undefined} onToggle={e=>{if(e.currentTarget.open)setEditorVisited(true);}}>

  <summary><span><SlidersHorizontal size={19} aria-hidden="true"/> Planejar e gerenciar escalas</span><ChevronDown size={19} aria-hidden="true"/></summary>
  {(editorVisited||initialPlanId)&&<div className="tif-editor-content">
  <nav className="tif-editor-shortcuts" aria-label="Atalhos do editor">
   {validMonth&&<button type="button" onClick={()=>jumpEditor('tif-editor-roster')}>Folgas</button>}
   <button type="button" onClick={()=>jumpEditor('tif-editor-coverage')}>Coberturas</button>
   <button type="button" onClick={()=>jumpEditor('tif-editor-journeys')}>Jornadas</button>
  </nav>
  <div className="sw-header-actions"><button type="button" disabled={busy} onClick={()=>startNew()} aria-label="Nova escala">＋ <span>Nova escala</span></button><button type="button" onClick={()=>{const el=document.getElementById('sw-library');if(el){el.open=true;el.scrollIntoView({block:'start'});}}}>Escalas salvas</button><button type="button" onClick={()=>window.print()}>Imprimir semana / PDF</button></div>
 {loaded&&<section className="ti-planning-card ti-roster-record ti-current-draft"><strong>{chosen?chosen.title+' · '+chosen.period.split('-').reverse().join('/'):'Novo rascunho (ainda não salvo)'}</strong><small>{chosen?'Versão '+(draftRevision||chosen.revision)+' · '+(scheduleLabel(chosen,today)):'Abra a escala existente antes de aplicar coberturas.'}</small>
 {activePlans.some(p=>p.status==='draft')&&<label>Rascunho em edição<select value={selected} onChange={e=>{const draft=activePlans.find(p=>p.id===e.target.value);if(draft)void open(draft);}}><option value="" disabled>Selecione um rascunho salvo</option>{activePlans.filter(p=>p.status==='draft'||p.id===selected).map(p=><option key={p.id} value={p.id}>{p.title} · {p.period.split('-').reverse().join('/')} · v{p.revision}</option>)}</select></label>}</section>}
 {loaded&&validMonth&&canPlan&&<section className="sw-generate"><div><strong>Planejamento inteligente</strong><small>Distribuição de folgas e domingos · revisão antes de salvar</small></div><button type="button" disabled={busy||loading||!canSave} onClick={generate}>Gerar escala do mês</button></section>}
 {validMonth&&<section className="tif-editor-roster" id="tif-editor-roster" tabIndex={-1} aria-label="Editar quadro de folgas"><RosterBoard key={'board-'+period} period={period} currentMonth={currentMonth}
  roster={boardRoster} reconcile={reconcile} lockedWeeks={lockedWeeks} approvedLeaves={approvedLeaves} coveragePolicy={effectivePolicy} updateRoster={updateRoster} members={people} entries={boardEntries} requirements={coverageRules}
  editable={canPlan&&!busy&&!loading} saving={busy||loading} onSave={save} canSave={canSave}
  saved={Boolean(draftRevision)&&!hasUnsaved} status={chosen?.status&&chosen.status!=='draft'?scheduleLabel(chosen,today):null}
  changePeriod={startNew} onUndo={undoRoster} canUndo={undoHistory.length>0}
  loadPending={!loaded&&loading} loadError={!loaded?error:''} retryLoad={()=>refresh()} onOpenCoverage={coverageForDate}/></section>}
 {reinforcementError&&reviewEnabled&&<p role="status">Não foi possível revalidar os reforços. Nenhuma previsão adicional foi creditada. {reinforcementError}</p>}
 {reinforcements.length>0&&<details className="ti-planning-card ti-roster-record"><summary>Reforços integrais {chosen?.status==='published'?'publicados':'aprovados'} · {reinforcements.length}</summary><p>O turno habitual continua na escala. Somente reforços integrais revalidados entram no cálculo essencial; presença e pagamento permanecem separados.</p>{reinforcements.map(r=><article key={r.id} className="ti-schedule-list-item"><strong>{r.date.split('-').reverse().join('/')} · {r.name}</strong><small>{r.shift==='manha'?'Manhã':'Noite'} · {r.second.start}–{r.second.end}</small></article>)}</details>}
 {canPlan&&resolved.conflicts.length>0&&<p className="ti-roster-attention" role="status">Revise as folgas na virada do mês. A alteração conflita com dias de uma escala publicada.</p>}
 {!registryState.activated&&registryState.registeredCount>0&&<aside className="ti-roster-attention" role="status"><strong>{registryState.registeredCount} fichas profissionais aguardam ativação.</strong><span>O planejador ainda está usando contas de acesso, que podem incluir contas de teste. Ative o Cadastro Mestre após conferir a equipe para planejar com os funcionários reais.</span><button type="button" onClick={()=>window.dispatchEvent(new CustomEvent("ti-navigate",{detail:"master-registry"}))}>Abrir Cadastro Mestre</button></aside>}
 {loaded&&critical.length>0&&(!chosen||['draft','in_review','approved'].includes(chosen.status))&&<aside className="ti-roster-attention" role="status"><strong>{critical.length} necessidade(s) de cobertura em aberto</strong><span>A escala habitual pode ser publicada com ciência explícita da gestão. As faltas de cozinheiro ou gestão continuam abertas no quadro de Cobertura até a solução real.</span><details><summary>Ver datas e motivos</summary><ul>{critical.map(issue=><li key={issue}>{issue}</li>)}</ul></details>{canPlan&&(coveragePolicy.recurring||[]).some(r=>r.planning===true)&&<button type="button" onClick={()=>{const section=document.getElementById('recurring-coverage-review');if(section){const panel=section.closest('.sw-secondary');if(panel)panel.open=true;section.open=true;section.scrollIntoView({behavior:'smooth',block:'start'});}}}>Revisar coberturas previstas</button>}</aside>}
 <details className="sw-secondary" id="tif-editor-coverage" open={Boolean(initialPlanId&&selected===initialPlanId)}><summary>Coberturas e reforços previstos</summary> {loaded&&validMonth&&canPlan&&<RecurringCoveragePlanning key={period+'-recurring-'+selected} period={period} people={people} entries={boardEntries} plans={plans} policy={coveragePolicy} rates={coverageRates.rates} individualRates={coverageRates.individualRates} roster={boardRoster} editable={!busy&&!loading} initialOpen={Boolean(initialPlanId&&selected===initialPlanId)} onSave={save} hasUnsaved={hasUnsaved} canSave={canSave} updateRoster={updateRoster} reconcile={reconcile} onReviewExtra={chosen&&!hasUnsaved&&onOpenCoverage?row=>onOpenCoverage({date:row.date,planId:chosen.id,shift:row.shift,sector:row.sector==='cozinha'?'cozinha':'frente',coverageId:row.coverageId,staffId:row.staffId||row.coverId,absentId:row.absentId}):null}/>}
</details>
 <details className="sw-secondary" id="tif-editor-journeys"><summary>Jornadas e horários</summary> {loaded&&validMonth&&(!chosen||chosen.roster)&&<PlannedJourneys key={'journeys-'+period} period={period} people={people} roster={boardRoster}
  entries={boardEntries} operatingHours={coveragePolicy.operatingHours} editable={canPlan&&!busy&&!loading} updateRoster={updateRoster}/>}
</details>
 {chosen&&<section className="ti-planning-card ti-roster-record sw-workflow">
  <label>Título da escala<input maxLength={100} minLength={3} value={title} disabled={!canPlan||busy} onChange={e=>{setTitle(e.target.value);setTitleDirty(true);}}/></label>
  {workflow}
 </section>}
 <div className="ti-roster-saved">
 <details id="sw-library" className="ti-planning-card ti-roster-record"><summary>Escalas da unidade · {activePlans.filter(item=>item.status==='draft').length} rascunho(s)</summary>
 <div className="ti-planning-heading"><button type="button" onClick={()=>refresh()} disabled={busy||loading}>Atualizar</button><button type="button" disabled={busy} onClick={()=>startNew()}>Nova escala</button></div>
 <div className="ti-notification-tabs" role="group" aria-label="Lista de escalas"><button type="button" className={scheduleView==='active'?'selected':''} aria-pressed={scheduleView==='active'} onClick={()=>setScheduleView('active')}>Ativas ({activePlans.length})</button><button type="button" className={scheduleView==='trash'?'selected':''} aria-pressed={scheduleView==='trash'} onClick={()=>setScheduleView('trash')}>Lixeira ({archivedPlans.length})</button></div>
 {loading?<p>Carregando...</p>:(scheduleView==='active'?activePlans:archivedPlans).length?(scheduleView==='active'?activePlans:archivedPlans).map(x=><div key={x.id} className="ti-schedule-list-item">
  <button type="button" className={'ti-planning-row'+(selected===x.id?' selected':'')} onClick={()=>open(x)}><strong>{x.title}</strong><span>{x.period} · {scheduleLabel(x,today)} · v{x.revision}</span></button>
  {scheduleView==='trash'?<button type="button" disabled={busy} className="ti-schedule-recycle-action" onClick={()=>changeArchive(x,'scheduleRestore')}>Restaurar</button>:<button type="button" disabled={busy} className="ti-schedule-recycle-action" onClick={()=>canManagePublishedSchedule(x,today)?requestWithdrawal(x):changeArchive(x,'scheduleArchive')}>{canManagePublishedSchedule(x,today)?'Retirar do Mural':'Excluir'}</button>}
 </div>):<p>{scheduleView==='trash'?'Nenhuma escala na lixeira.':'Nenhuma escala cadastrada.'}</p>}
 </details>
 {historical.length>0&&<details className="ti-planning-card ti-roster-record"><summary>Histórico de escalas ({historical.length})</summary>
  {historical.map(item=>{
   const ended=publishedSchedulePhase(item,today)==='ended';
   return <div key={item.id} className="ti-schedule-list-item">
    <p><strong>{item.title}</strong> · {item.period} · {scheduleLabel(item,today)}</p>
    {ended?<div>
     <details className="ti-roster-details"><summary>Consultar escala encerrada</summary><PublishedRoster schedule={item} today={today} showToday={false}/></details>
     <details className="ti-roster-details"><summary>Administrar registro histórico</summary><p>A virada do mês não retira a publicação. Uma retirada manual altera qual escala é oficial no histórico.</p>
      <button type="button" disabled={busy} onClick={()=>requestWithdrawal(item,true)}>Retirar publicação histórica</button>
     </details>
    </div>
     :<button type="button" disabled={busy} onClick={()=>changeArchive(item,'scheduleArchive')}>Mover para a lixeira</button>}
   </div>;
  })}
 </details>}
 </div>
  </div>}
 </details>
 {error&&loaded&&<p role="alert" className="team-error">{error}</p>}
  {visibleWithdraw&&<section className="ti-planning-card" role="region" aria-label="Retirar publicação"><h2>{withdrawHistory?'Retirar publicação histórica':'Retirar do Mural'}</h2><p>{visibleWithdraw.title} · {visibleWithdraw.period}. {withdrawHistory?'A escala deixará de ser a referência oficial deste mês encerrado. A retirada será registrada com o motivo.':'A equipe deixará de ver esta escala oficial; o histórico será preservado.'}</p><label>Justificativa<textarea value={withdrawReason} maxLength={400} onChange={e=>setWithdrawReason(e.target.value)}/></label><button type="button" disabled={busy||withdrawReason.trim().length<8} onClick={withdraw}>Confirmar retirada</button><button type="button" disabled={busy} onClick={()=>setWithdrawTarget(null)}>Cancelar</button></section>}
  {confirmationSheet}
 </section>;
}
