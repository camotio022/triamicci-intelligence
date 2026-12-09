import CoverageMiniatures from './CoverageMiniatures.jsx';
import useAppConfirmation from './useAppConfirmation.jsx';
import {restaurantDay} from '../shared/operation-day.js';
import {requestJson} from './api-client.js';
import {MANAGEMENT_ROLES} from '../server/permissions/v31-policy.js';
import {productionTaskDayLabel} from '../server/production/rolling.js';
import {apiFetch} from './api-fetch.js';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Megaphone,CalendarDays,Clock3,RefreshCw,ChevronRight,Users,ShieldCheck,ClipboardList,CheckCircle2,Circle,Sun,Moon,ChevronDown,UserRound} from 'lucide-react';
import {sessionAuth as auth} from './firebase.js';
import {useUnitLive} from './useUnitLive.js';
import LiveStatus from './LiveStatus.jsx';
import {noticeExpired,noticeHistorical} from '../server/workflows/notice-policy.js';
import PublishedRoster from './PublishedRoster.jsx';
import {currentPublishedSchedule,publishedTeamToday,rosterToday} from '../server/schedules/restaurant-today.js';
import './operations-planning.css';
import './mural-v5.css';

async function read(module,action,payload={}){
 return requestJson('/api/members/manage',{module,action,...payload},{sessionMessage:'Faça login novamente.',formatError:data=>data.message||'Não foi possível atualizar o mural.'});
}
const monthLabel=period=>new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(period+'-01T12:00:00Z'));
const todayInSaoPaulo=()=>restaurantDay(new Date());

export default function TeamMural({membership,onOpenProduction,onOpenDraft}){
 const {askConfirmation,confirmationSheet}=useAppConfirmation();
 const [schedules,setSchedules]=useState([]),[notices,setNotices]=useState([]),[presence,setPresence]=useState({}),[today,setToday]=useState(todayInSaoPaulo),[productionTasks,setProductionTasks]=useState([]),[productionError,setProductionError]=useState(''),[productionView,setProductionView]=useState({});
 const [loading,setLoading]=useState(true),[noticesLoading,setNoticesLoading]=useState(true),[error,setError]=useState(''),[expanded,setExpanded]=useState(null),[staff,setStaff]=useState([]),[clock,setClock]=useState('00:00');
 const [noticeCursor,setNoticeCursor]=useState(null),[presenceError,setPresenceError]=useState(''),[showNoticeHistory,setShowNoticeHistory]=useState(false);
 const manager=MANAGEMENT_ROLES.includes(membership.role);
 const [drafts,setDrafts]=useState([]),[withdraw,setWithdraw]=useState(null),[withdrawReason,setWithdrawReason]=useState(''),[withdrawing,setWithdrawing]=useState(false);
 const [tab,setTab]=useState('today'),[catalog,setCatalog]=useState(null),[catalogError,setCatalogError]=useState(''),[past,setPast]=useState(null),[pastError,setPastError]=useState(''),[pastLoading,setPastLoading]=useState(false);
 const [rosterError,setRosterError]=useState('');
 const seq=useRef({current:0,catalog:0,past:0});
 const refreshRoster=useCallback(async()=>{
  const request=++seq.current.current;
  try{
   const data=await read('schedules','list',{muralView:'month',period:todayInSaoPaulo().slice(0,7)});
   if(request===seq.current.current){setSchedules(data.schedules||[]);setRosterError('');}
   return true;
  }catch(e){if(request===seq.current.current)setRosterError(e.message);return false}
  finally{if(request===seq.current.current)setLoading(false)}
 },[membership?.unitId]);
 const refreshCatalog=useCallback(async()=>{
  const request=++seq.current.catalog;
  try{
   const data=await read('schedules','list',{muralView:'catalog'});
   if(request===seq.current.catalog){
    setCatalog((data.schedules||[]).filter(s=>s.status==='published'));setCatalogError('');
    setDrafts(manager?(data.drafts||[]):[]);
   }
   return true;
  }catch(e){if(request===seq.current.catalog)setCatalogError(e.message);return false}
 },[membership?.unitId,manager]);
 const refreshPast=useCallback(async selection=>{
  const request=++seq.current.past;
  setPastLoading(true);setPastError('');
  try{
   const data=await read('schedules','list',{muralView:'month',period:selection.period,id:selection.id});
   if(request===seq.current.past)setPast((data.schedules||[]).find(s=>s.id===selection.id)||null);
   return true;
  }catch(e){if(request===seq.current.past){setPast(null);setPastError(e.message);}return false}
  finally{if(request===seq.current.past)setPastLoading(false)}
 },[membership?.unitId]);
 const refreshStaff=useCallback(async()=>{
  try{const people=await read('attendanceV31','teamDirectory');setStaff(people.registry||[]);return true;}
  catch(e){setError(e.message);return false;}
 },[membership?.unitId]);
 const refreshNotices=useCallback(async()=>{
  try{const board=await read('mural','publicNotices');setNotices(board.items||[]);setNoticeCursor(board.nextCursor||null);setError('');return true;}
  catch(e){setError(e.message);return false;}finally{setNoticesLoading(false)}
 },[membership?.unitId]);
 const refreshProduction=useCallback(async()=>{try{const token=await auth.currentUser?.getIdToken();if(!token)return;const response=await apiFetch('/api/production/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'opsMural'})});if(!response.ok)throw Error('Produção indisponível');const data=await response.json();setProductionTasks(data.tasks||[]);setProductionView({loaded:true,workflow:data.workflow,limited:data.limited,canRecord:data.canRecord});setProductionError('');return true}catch{setProductionError('Não foi possível consultar o planejamento da produção.');return false}},[membership?.unitId]);
 const refreshPresence=useCallback(async()=>{
  try{const result=await read('attendanceV31','teamToday');setPresence(Object.fromEntries((result.presence||[]).map(x=>[x.uid,x])));setPresenceError('');return true;}
  catch{setPresenceError('Presenças indisponíveis. A escala prevista não confirma quem está trabalhando.');return false;}
 },[membership?.unitId]);
 useEffect(()=>{
  setSchedules([]);setDrafts([]);setWithdraw(null);setNotices([]);setStaff([]);setPresence({});setProductionTasks([]);setProductionView({});setLoading(true);setNoticesLoading(true);
  setExpanded(null);setCatalog(null);setCatalogError('');setPast(null);setPastError('');setPastLoading(false);setRosterError('');setTab('today');
  return()=>{seq.current.current++;seq.current.catalog++;seq.current.past++;};
 },[membership?.unitId,manager]);

 const current=useMemo(()=>currentPublishedSchedule(schedules,today),[schedules,today]);
 const isCurrentSelection=!expanded||expanded.id===current?.id;
 const selected=isCurrentSelection?current?.id:expanded.id;
 const active=isCurrentSelection?current:past?.id===selected?past:null;
 const periods=useMemo(()=>current&&!(catalog||[]).some(item=>item.id===current.id)?[current,...(catalog||[])]:catalog||[],[catalog,current]);
 const refreshScheduleView=async()=>{
  const calls=[refreshRoster()];
  if(tab==='schedule'){
   calls.push(refreshCatalog());
   if(expanded&&!isCurrentSelection)calls.push(refreshPast(expanded));
  }else{
   seq.current.catalog++;setCatalog(null);
   if(expanded&&!isCurrentSelection){seq.current.past++;setPast(null);setPastLoading(false);setPastError('');}
  }
  return (await Promise.all(calls)).every(Boolean);
 };
 const openSchedule=()=>{
  setTab('schedule');
  if(catalog===null)refreshCatalog();
  if(tab!=='schedule'&&expanded&&!isCurrentSelection&&!past)refreshPast(expanded);
 };
 const openPeriod=period=>{
  setWithdraw(null);
  if(period.id===current?.id){seq.current.past++;setPastLoading(false);setExpanded(null);setPastError('');return;}
  setExpanded({id:period.id,period:period.period});setPast(null);refreshPast(period);
 };
 const live=useUnitLive(membership?.unitId,(_initial,changes)=>Promise.all([
  !changes||changes.some(x=>['team','schedules','coverage'].includes(x))?refreshScheduleView():true,
  !changes||changes.includes('team')?refreshStaff():true,
  !changes||changes.includes('mural')?refreshNotices():true,
  !changes||changes.some(x=>['attendance','team'].includes(x))?refreshPresence():true,
  tab==='production'&&(!changes||changes.includes('production'))?refreshProduction():true
 ]),{domains:['attendance','team','schedules','mural','production','coverage'],refreshKey:membership.role});
 useEffect(()=>{let lastDate=todayInSaoPaulo();const tick=()=>{const date=todayInSaoPaulo();if(date!==lastDate){lastDate=date;refreshRoster();refreshPresence();if(tab==='production')refreshProduction();}setToday(date);setClock(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date()));};tick();const timer=setInterval(tick,30000);return()=>clearInterval(timer)},[refreshRoster,refreshPresence,refreshProduction,tab]);
 const roster=useMemo(()=>publishedTeamToday(current,today,clock,presence,staff).map(p=>({...p,
  shift:({manha:'Manhã',noite:'Noite',intermediario:'Intermediário',variavel:'Variável'})[p.shift]||'Turno a definir',
  area:((({cozinha:'Cozinha',frente:'Frente',caixa:'Caixa',apoio:'Apoio',gestao:'Gestão'})[p.sector])||'Setor a definir')+(p.recurring?' · Cobertura fixa':''),
  status:p.label,scheduledNow:p.due,ongoing:p.active})),[current,today,staff,presence,clock]);
 const nowTeam=roster.filter(x=>x.ongoing);
 const nextTeam=roster.filter(x=>!x.ongoing&&x.upcoming).sort((a,b)=>a.start.localeCompare(b.start));
 const withoutTime=roster.filter(x=>!x.start&&!x.ongoing);
 const tabs=[['today','Hoje',Users],['schedule','Escala mensal',CalendarDays],['notices','Comunicados',Megaphone],['production','Produção',ClipboardList]];
 const offToday=rosterToday(current,today).filter(e=>e.operationalStatus==='day_off');
 const absences=rosterToday(current,today).filter(e=>e.operationalStatus==='absence_recorded');
 const [teamFilter,setTeamFilter]=useState('all');
 const [openShifts,setOpenShifts]=useState({Manhã:true,Noite:true,Intermediário:false,Variável:false});
 const endedTeam=roster.filter(x=>x.start&&!x.ongoing&&!x.upcoming);
 const visibleTeam=teamFilter==='now'?nowTeam:teamFilter==='next'?nextTeam:teamFilter==='ended'?endedTeam:roster;
 const [noticeForm,setNoticeForm]=useState({title:'',body:'',priority:'normal',expiresOn:''}),[publishing,setPublishing]=useState(false);
 const publishNotice=async e=>{e.preventDefault();if(publishing||!await askConfirmation('Publicar este comunicado para a unidade?'))return;setPublishing(true);try{const token=await auth.currentUser.getIdToken();const write=async(action,payload)=>{const response=await apiFetch('/api/members/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({module:'mural',action,...payload})});const d=await response.json();if(!response.ok)throw Error(d.message);return d};const draft=await write('saveDraft',{item:{kind:'notice',...noticeForm}});await write('publish',{id:draft.id});setNoticeForm({title:'',body:'',priority:'normal',expiresOn:''});await refreshNotices()}catch(e){setError(e.message)}finally{setPublishing(false)}};
 const [showAllNotices,setShowAllNotices]=useState(false);
 const historicalNotices=notices.filter(item=>noticeHistorical(item,today));
 const archiveNotice=async id=>{if(!await askConfirmation('Arquivar este comunicado? Ele continuará no histórico da unidade.'))return;try{await read('mural','archive',{id});await refreshNotices()}catch(e){setError(e.message)}};
 const prioritized=notices.filter(item=>!noticeHistorical(item,today)).sort((a,b)=>({urgent:2,important:1,normal:0}[b.priority||'normal']-({urgent:2,important:1,normal:0}[a.priority||'normal']))||String(b.publishedAt||'').localeCompare(String(a.publishedAt||'')));
 const visibleNotices=showAllNotices?prioritized:prioritized.slice(0,2);
 const loadOlder=async()=>{try{const d=await read('mural','publicNotices',{before:noticeCursor});setNotices(a=>[...a,...(d.items||[]).filter(p=>!a.some(x=>x.id===p.id))]);setNoticeCursor(d.nextCursor||null)}catch(e){setError(e.message)}};
 const markRead=async id=>{try{await read('mural','noticeRead',{id});setNotices(a=>a.map(x=>x.id===id?{...x,read:true}:x))}catch(e){setError(e.message)}};
 const withdrawSchedule=async event=>{
  event.preventDefault();
  if(withdrawing||!await askConfirmation('Retirar esta escala do Mural? A equipe ficará sem essa versão publicada.'))return;
  setWithdrawing(true);
  try{await read('schedules','withdrawPublication',{id:withdraw.id,reason:withdrawReason.trim()});setWithdraw(null);setWithdrawReason('');await refreshScheduleView();}
  catch(e){setError(e.message);}
  finally{setWithdrawing(false);}
 };
 const publishedCurrent=Boolean(current);
 const scheduleLabel=publishedCurrent?'Escala do mês publicada':'Sem escala oficial para este mês';
 return <section className="ti-planning ti-mural-home ti-mural-v4" aria-label="Mural da equipe">
  <header className="ti-mural-v5-hero"><div><h1>Mural da equipe</h1><p>{new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(today+'T12:00:00Z'))}</p></div><div className="ti-mural-header-actions"><LiveStatus state={live}/><button type="button" aria-label="Atualizar mural" title="Atualizar mural" onClick={()=>tab==='production'?refreshProduction():Promise.all([refreshScheduleView(),refreshStaff(),refreshNotices(),refreshPresence()])}><RefreshCw size={17}/></button></div></header>
  {error&&<p role="alert" className="team-error">{error}</p>}{rosterError&&<p role="alert" className="team-error">Escala indisponível: {rosterError}</p>}{presenceError&&<p role="status" className="team-error">{presenceError}</p>}
  <nav className="ti-mural-v5-nav" aria-label="Navegar no mural">{tabs.map(([id,label,Icon])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>{if(id==='schedule'){openSchedule();return;}if(id==='production'&&tab!==id)void refreshProduction();setTab(id);}}><Icon size={17} aria-hidden="true"/><span>{label}</span>{id==='notices'&&prioritized.length>0&&<small>{prioritized.length}</small>}</button>)}</nav>
  <div className="ti-mural-v4-sections">
   <section hidden={tab!=='production'} id="mural-v5-production" className="ti-mural-card ti-v4-feature ti-v4-production-mural" aria-labelledby="mural-production-title">
    <header className="ti-v4-section-title"><div className="ti-v4-title-left"><ClipboardList size={22} aria-hidden="true"/><div><h2 id="mural-production-title">Produção</h2><p>{productionView.workflow===48?'Mesma fila de 48 horas da Produção.':'Lista de produção da unidade.'}</p></div></div>{productionView.loaded&&!productionError&&<span className="ti-mural-prod-count">{productionTasks.filter(t=>t.status==='completed').length}/{productionTasks.length} feitas</span>}</header>
    {productionView.limited&&!productionError&&<p role="status">Há mais registros do que esta consulta pode mostrar.</p>}
    {productionError?<p role="status" className="ti-mural-empty">{productionError}</p>:!productionView.loaded?<p role="status">Carregando lista de produção…</p>:productionTasks.length===0?<p className="ti-mural-empty">Nenhuma preparação na lista.</p>:<ul className="ti-mural-prod-mini">{productionTasks.map(task=>{
     const done=task.status==='completed',partial=task.status==='partial',finished=Number(task.completedQuantity)||0;
     const goals=task.goals||[task.plannedQuantity],actuals=task.actuals||[finished];
     const measured=goals.map((goal,i)=>({goal,actual:Number(actuals[i])||0,i})).filter(x=>Number.isFinite(x.goal)&&x.goal>0);
     const pct=measured.length?Math.round(100*measured.reduce((sum,x)=>sum+Math.max(0,Math.min(1,x.actual/x.goal)),0)/measured.length):null;
     const amounts=measured.length?measured.map(({actual,goal,i})=>actual+' de '+goal+(goals.length>1?' (resultado '+(i+1)+')':' '+(task.unit||'un'))).join(' · '):finished?finished+' '+(task.unit||'un')+' registradas':'Quantidade livre';
     const label=(done?'Feita':partial?'Parcial':task.displayState==='overdue'?'Vencida':'A fazer')+(task.stockPending?' · saldo a conferir':'');
     return <li key={(task.day||'')+':'+task.id} className={done&&!task.stockPending?'is-complete':''}>
      <span className="ti-mural-prod-icon" aria-hidden="true">{done&&!task.stockPending?<CheckCircle2 size={19}/>:<Circle size={19}/>}</span>
      <span className="ti-mural-prod-content"><strong>{task.recipeName}</strong><small>{[productionTaskDayLabel(task),label,amounts].filter(Boolean).join(' · ')}</small>{pct!==null&&<span className="ti-mural-prod-track" role="progressbar" aria-label={'Progresso de '+task.recipeName} aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}><span style={{width:pct+'%'}}/></span>}</span>
      {!done&&productionView.canRecord!==false&&<button type="button" className="ti-mural-prod-action" onClick={()=>onOpenProduction?.(task.id)} aria-label={'Registrar execução de '+task.recipeName}>Registrar</button>}
     </li>})}</ul>}
   </section>
   <section hidden={tab!=='today'} id="mural-v5-team" className="ti-mural-card ti-mural-roster ti-v4-feature ti-mural-v5-roster" aria-labelledby="mural-roster-title">
    <header className="ti-v4-section-title"><div className="ti-v4-title-left"><CalendarDays size={22} aria-hidden="true"/><div><h2 id="mural-roster-title">Equipe de hoje</h2><p>{loading?'Carregando escala…':rosterError?'Escala indisponível':scheduleLabel}</p></div></div>{publishedCurrent&&<span className="ti-v4-official"><ShieldCheck size={14} aria-hidden="true"/> Oficial</span>}</header>
    <section className="ti-mural-v5-stats" aria-label="Resumo de hoje">
     <div><Users size={18}/><strong>{loading||rosterError?'—':roster.length}</strong><small>Escalados</small></div>
     <div><ShieldCheck size={18}/><strong>{presenceError||loading||rosterError?'—':nowTeam.length}</strong><small>Em serviço ou intervalo</small></div>
     <div><Clock3 size={18}/><strong>{presenceError||loading||rosterError?'—':roster.filter(p=>!p.declared&&p.attendanceStatus!=='absent').length}</strong><small>Sem entrada declarada</small></div>
    </section>
    {!loading&&publishedCurrent&&!roster.length&&<p className="ti-mural-empty">Ninguém escalado para trabalhar hoje.</p>}
    {publishedCurrent&&!current.dailyProgramme&&<p role="status">Publicação anterior sem horários congelados. Horários não registrados na escala ficam a definir; revise e publique uma nova versão para completar.</p>}
    {publishedCurrent&&<div className="ti-mural-v5-shifts">{['Manhã','Noite','Intermediário','Variável','Turno a definir'].filter(shift=>roster.some(p=>p.shift===shift)).map(shift=>{const members=roster.filter(p=>p.shift===shift);const isOpen=openShifts[shift]??false;return <section key={shift} className="ti-mural-v5-shift"><button type="button" className="ti-mural-v5-shift-toggle" aria-expanded={isOpen} onClick={()=>setOpenShifts(v=>({...v,[shift]:!isOpen}))}>{shift==='Noite'?<Moon size={17}/>:<Sun size={17}/>}<strong>{shift==='Turno a definir'?shift:'Turno '+shift.toLowerCase()}</strong><span>{members.length} colaboradores</span><ChevronDown size={17}/></button>{isOpen&&<ul className="ti-mural-v5-staff">{members.map(p=><li key={p.uid} className={!presenceError&&p.active?'confirmed':''}><div className="ti-mural-v5-avatar"><UserRound size={18}/></div><div className="ti-mural-v5-person"><strong>{p.name}</strong><small>{p.area} · {p.shift}</small></div><div className="ti-mural-v5-time"><strong>{p.start&&p.end?p.start+'–'+p.end:p.start||'—'}</strong><small>{p.start?'Jornada prevista':'A definir'}</small></div><span className={!presenceError&&p.active?'ti-mural-v5-status confirmed':'ti-mural-v5-status'}>{presenceError?'Presença indisponível':p.badge}</span></li>)}</ul>}</section>})}</div>}
    <div className="ti-mural-today-extras">
     <details className="ti-mural-roster-details"><summary><CalendarDays size={17}/> Folgas de hoje <span className="ti-mural-section-count">{offToday.length}</span><ChevronDown size={16}/></summary>{offToday.length?<ul className="ti-mural-off-list">{offToday.map(p=><li key={p.uid}>{p.name||'Colaborador'}</li>)}</ul>:<p className="ti-mural-empty">{rosterError?'Consulta indisponível.':publishedCurrent?'Nenhuma folga registrada hoje.':'Sem escala publicada.'}</p>}</details>
     {absences.length>0&&<details className="ti-mural-roster-details"><summary>Ausências registradas · {absences.length}</summary><ul className="ti-mural-off-list">{absences.map(p=><li key={p.uid}>{p.name||'Colaborador'}</li>)}</ul></details>}
     <details className="ti-mural-roster-details" open><summary><Users size={17}/> Coberturas do dia <span className="ti-mural-section-count">{(current?.coverageAssignments||current?.coverageReinforcements||[]).filter(r=>r.date===today).length}</span><ChevronDown size={16}/></summary><p className="ti-mural-muted">Programação de cobertura; não confirma presença nem pagamento.</p><CoverageMiniatures schedule={current} date={today}/>{!(current?.coverageAssignments||current?.coverageReinforcements||[]).some(r=>r.date===today)&&!(current?.openCoverage||[]).some(r=>r.date===today)&&<p className="ti-mural-empty">{rosterError?'Consulta indisponível.':'Nenhuma cobertura registrada para hoje.'}</p>}</details>
    </div>
    <button type="button" className="ti-mural-inline-link" onClick={openSchedule}>Consultar escala mensal e folgas <ChevronRight size={16}/></button>
    <button type="button" className="ti-mural-inline-link" onClick={()=>setTab('notices')}>Comunicados · {prioritized.length} ativos <ChevronRight size={16}/></button>
   </section>
   <section hidden={tab!=='schedule'} id="mural-v5-schedule" className="ti-mural-card ti-v4-feature" aria-label="Escala mensal">
    <header className="ti-v4-section-title"><div className="ti-v4-title-left"><CalendarDays size={22}/><div><h2>Escala mensal</h2><p>Folgas, domingos e publicações oficiais.</p></div></div></header>
    {catalogError&&<p role="alert">Não foi possível consultar outros meses. <button type="button" onClick={refreshCatalog}>Tentar novamente</button></p>}
    {catalog===null&&!catalogError&&<p role="status">Carregando outros meses…</p>}
    {loading?<p role="status">Carregando escalas…</p>:!periods.length&&catalog!==null?<p className="ti-mural-empty">Nenhuma escala publicada.</p>:<>
     <div className="ti-mural-period-list">{periods.map(s=><button type="button" key={s.id} className={selected===s.id?'ti-mural-period active':'ti-mural-period'} aria-pressed={selected===s.id} onClick={()=>openPeriod(s)}>{monthLabel(s.period)}{s.id===current?.id&&<small>Mês atual</small>}</button>)}</div>
     {manager&&active&&<details className="ti-mural-admin"><summary>Administrar publicação</summary><button type="button" className="ti-v4-secondary-link" onClick={()=>{setWithdraw(active);setWithdrawReason('');}}>Retirar do Mural</button></details>}
     {withdraw?.id===active?.id&&withdraw&&<form onSubmit={withdrawSchedule} className="ti-cov-policy">
      <label>Motivo da retirada de {monthLabel(withdraw.period)} <textarea required minLength={8} maxLength={400} value={withdrawReason} onChange={event=>setWithdrawReason(event.target.value)}/></label>
      <div className="ti-cov-actions"><button type="submit" disabled={withdrawing||withdrawReason.trim().length<8}>Confirmar retirada</button><button type="button" onClick={()=>setWithdraw(null)}>Cancelar</button></div>
     </form>}
     {!isCurrentSelection&&pastLoading?<p role="status">Carregando publicação…</p>:!isCurrentSelection&&pastError?<p role="alert">{pastError} <button type="button" onClick={()=>refreshPast(expanded)}>Tentar novamente</button></p>:active?<PublishedRoster key={active.id} schedule={active} presence={presence} showToday={false}/>:expanded?<p>A publicação selecionada não está mais disponível no Mural.</p>:<p>Escolha uma escala para consultar.</p>}
    </>}
   </section>
   {manager&&drafts.length>0&&<section hidden={tab!=='schedule'} className="ti-mural-card ti-v4-feature"><h2>Rascunhos da gestão</h2>
    {drafts.length?drafts.map(draft=><p key={draft.id}><strong>{draft.title} · {monthLabel(draft.period)}</strong>{draft.updatedAt&&<small> · {new Date(draft.updatedAt).toLocaleDateString('pt-BR')}</small>}
     <button type="button" className="ti-v4-secondary-link" onClick={()=>onOpenDraft?.(draft.id)}>Continuar editando</button></p>):<p>Nenhum rascunho salvo.</p>}
   </section>}
   <section hidden={tab!=='notices'} id="mural-v5-notices" className="ti-mural-card ti-mural-notices ti-v4-feature" aria-labelledby="mural-notices-title">
    <header className="ti-v4-section-title"><div className="ti-v4-title-left"><Megaphone size={22} aria-hidden="true"/><div><h2 id="mural-notices-title">Comunicados</h2><p>Mensagens publicadas para a sua unidade.</p></div></div><span className="ti-v4-count" aria-label={prioritized.length+' comunicados atuais'}>{prioritized.length}</span></header>
    {noticesLoading?<p role="status">Carregando comunicados…</p>:prioritized.length===0?<p className="ti-mural-empty">Nenhum comunicado atual no momento.</p>:<>
     <ul className="ti-v4-notice-list">{visibleNotices.map(item=><li key={item.id} className="ti-v4-notice"><div className="ti-v4-notice-symbol"><Megaphone size={16} aria-hidden="true"/></div><div className="ti-v4-notice-copy"><span className={'ti-v4-notice-priority '+(item.priority||'normal')}>{({normal:'Comunicado',important:'Importante',urgent:'Urgente'})[item.priority||'normal']}</span><strong>{item.title||'Comunicado da unidade'}{!item.read&&<span className="ti-v4-count">Novo</span>}</strong><details><summary>{item.body?.slice(0,140)}{item.body?.length>140?'…':''}</summary><p>{item.body}</p></details><small>{item.publishedByName||'Gestão da unidade'}{item.publishedAt?' · '+new Date(item.publishedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):''}</small>{item.expiresOn&&<small>Válido até {item.expiresOn.split('-').reverse().join('/')}</small>}{!item.read&&<button type="button" className="ti-v4-secondary-link" onClick={()=>markRead(item.id)}>Marcar como lido</button>}{manager&&<button type="button" className="ti-v4-secondary-link" onClick={()=>archiveNotice(item.id)}>Arquivar comunicado</button>}</div></li>)}</ul>
     {prioritized.length>2&&<button type="button" className="ti-v4-secondary-link" aria-expanded={showAllNotices} onClick={()=>setShowAllNotices(v=>!v)}>{showAllNotices?'Mostrar menos':`Ver todos os ${prioritized.length} comunicados`} <ChevronRight size={16} aria-hidden="true"/></button>}
    </>}
    {noticeCursor&&<button type="button" className="ti-v4-secondary-link" onClick={loadOlder}>Carregar comunicados anteriores</button>}
    <button type="button" className="ti-v4-secondary-link" aria-expanded={showNoticeHistory} onClick={()=>setShowNoticeHistory(v=>!v)}>Comunicados anteriores · {historicalNotices.length}</button>
    {showNoticeHistory&&<div className="ti-v4-notice-list">{historicalNotices.length?historicalNotices.map(item=><article key={item.id} className="ti-v4-notice"><div className="ti-v4-notice-copy"><strong>{item.title}</strong><small>{item.status==='archived'?'Arquivado':noticeExpired(item,today)?'Validade encerrada':''}{item.expiresOn?' · '+item.expiresOn.split('-').reverse().join('/'):''}</small><p>{item.body}</p>{manager&&item.status!=='archived'&&<button type="button" onClick={()=>archiveNotice(item.id)}>Arquivar comunicado</button>}</div></article>):<p>Nenhum comunicado anterior nesta consulta.</p>}</div>}
    {manager&&<details className="ti-mural-roster-details"><summary>Publicar comunicado</summary><form className="stock-action-form" onSubmit={publishNotice}><label>Título<input required minLength={3} maxLength={100} value={noticeForm.title} onChange={e=>setNoticeForm(x=>({...x,title:e.target.value}))}/></label><label>Prioridade<select value={noticeForm.priority} onChange={e=>setNoticeForm(x=>({...x,priority:e.target.value}))}><option value="normal">Normal</option><option value="important">Importante</option><option value="urgent">Urgente</option></select></label><label>Válido até (opcional)<input type="date" min={today} value={noticeForm.expiresOn} onChange={e=>setNoticeForm(x=>({...x,expiresOn:e.target.value}))}/></label><small>Sem data, permanece publicado até a gestão arquivar.</small><label>Mensagem<textarea required maxLength={3000} value={noticeForm.body} onChange={e=>setNoticeForm(x=>({...x,body:e.target.value}))}/></label><button type="submit" disabled={publishing}>{publishing?'Publicando…':'Revisar e publicar'}</button></form></details>}
   </section>


  </div>
  {confirmationSheet}
 </section>;
}
