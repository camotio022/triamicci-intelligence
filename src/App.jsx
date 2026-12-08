import useAppConfirmation from './useAppConfirmation.jsx';
const Checklists=lazy(()=>import('./Checklists.jsx'));
import {apiFetch} from './api-fetch.js';
import {readViewCache,writeViewCache} from './fastCache.js';
import {isStandalone,rememberRoute,recallRoute,selectInitialRoute} from './pwa-resume.js';
import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import {FeedbackProvider} from './FeedbackProvider.jsx';
import NotificationCenter,{NotificationProvider,NotificationsPage} from './NotificationCenter.jsx';
import MyProfessionalProfile from './MyProfessionalProfile.jsx';
import MyAttendanceV31 from './MyAttendanceV31.jsx';
import StockConference from './StockConference.jsx';
import PhysicalStock from './PhysicalStock.jsx';
import DailyInventory from './DailyInventory.jsx';
import TerminalAccess from './TerminalAccess.jsx';
import TeamManagement from './TeamManagement.jsx';
import PeopleHub from './PeopleHub.jsx';
import TeamTodayV31 from './TeamTodayV31.jsx';
import CoverageConsole from './CoverageConsole.jsx';
import {PlanningBrand,PlanningTopShortcuts} from './ApprovedPlanningChrome.jsx';
const TriamicciMentor=lazy(()=>import('./TriamicciMentor.jsx'));
const OperationalAI=lazy(()=>import('./OperationalAI.jsx'));
import MasterRegistry from './MasterRegistry.jsx';
import TeamProfiles from './TeamProfiles.jsx';
import SchedulePlanner from './SchedulePlanner.jsx';
import LeaveRequests from './LeaveRequests.jsx';
import TeamMural from './TeamMural.jsx';
const LabelsManager=lazy(()=>import('./LabelsManager.jsx'));
import Inventory from './Inventory.jsx';
import KitchenHome from './KitchenHome.jsx';
import ProductionRoute from './ProductionRoute.jsx';
import KitchenV3 from './KitchenV3.jsx';
import StorageManager from './StorageManager.jsx';
import './kitchen.css';
import './v4-foundation.css';
import './stock-audit-lote02.css';
import './contextual-back.css';
import {canAccessPage,isManagement} from '../server/permissions/v31-policy.js';
import {restaurantDay} from '../server/schedules/restaurant-today.js';
import SidebarPremium from './SidebarPremium.jsx';
import {sessionAuth as auth,isIndependentSession} from './firebase.js';
import { LayoutDashboard, Package, TrendingUp, Wallet, Bell, Search, ChevronDown, ArrowUpRight, ArrowDownRight, AlertTriangle, Clock3, Boxes, CircleDollarSign, Monitor, ArrowLeft, Menu, Users, X, BookOpen } from 'lucide-react';

const peoplePages={
 'master-registry':'Colaboradores',
 'team':'Colaboradores',
 'schedule-planning':'Escalas e folgas',
 'coverage':'Cobertura',
 'team-today':'Equipe de hoje',
 'skills':'Habilidades',
 'shifts':'Jornadas',
 'people-access':'Acessos'
};

export default function App() {
 return <FeedbackProvider><TerminalAccess>{({ user, membership, logout, openTerminals }) => <Workspace key={user.uid+":"+membership.unitId+":"+membership.role} user={user} membership={membership} logout={logout} openTerminals={openTerminals} />}</TerminalAccess></FeedbackProvider>;
}

export function Workspace(props) {
 return <NotificationProvider key={props.user.uid+':'+props.membership.unitId+':'+props.membership.role} unitId={props.membership.unitId}><WorkspaceContent {...props}/></NotificationProvider>;
}
function WorkspaceContent({ user, membership, logout, openTerminals }) {
 const aiManagementOnly=import.meta.env.VITE_AI_PERMISSIONS_V1_ENABLED==='true';
 const permittedPage=target=>canAccessPage(membership.role,target)&&!(aiManagementOnly&&target==='assistant-ai'&&!isManagement(membership.role));
 const routes=['storages','notifications','checklists','kitchen','mural','production','receiving','count','inventory','daily-inventory','history','catalog','kitchen-v3','my-profile','my-coverage','people',...Object.keys(peoplePages),'leave-requests','labels','mentor','assistant-ai'];
 const permittedRoute=target=>routes.includes(target)&&permittedPage(target);
 const savedRoute=()=>recallRoute(window.localStorage,{uid:user.uid,unitId:membership.unitId,allowed:permittedRoute});
 const initialRoute=()=>selectInitialRoute({params:new URLSearchParams(window.location.search),allowed:permittedRoute,stored:savedRoute(),unitId:membership.unitId,standalone:isStandalone()});
 const [requestedPage, setPage] = useState(initialRoute);
 const [locationSearch,setLocationSearch]=useState(()=>window.location.search);
 const [productionTaskId,setProductionTaskId]=useState(null);
 const [viewBack,setViewBack]=useState(null);
 const page=permittedPage(requestedPage)?requestedPage:'kitchen';
 const approvedWorkspace=page==='coverage'?'coverage':page==='schedule-planning'?'schedule':null;
 const unitLabel=membership.unitName||membership.unitLabel||membership.unitId;
 const coverageParams=page==='coverage'?new URLSearchParams(locationSearch):null;
 const coverageFocus=coverageParams?{planId:coverageParams.get('plan'),date:coverageParams.get('date'),shift:coverageParams.get('shift'),sector:coverageParams.get('sector'),coverageId:coverageParams.get('coverageId'),staffId:coverageParams.get('staffId'),absentId:coverageParams.get('absentId'),section:coverageParams.get('section')}:null;
 const [today,setToday]=useState(()=>restaurantDay());
 useEffect(()=>{const refresh=()=>setToday(restaurantDay());const timer=setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh)}},[]);
 const [menuOpen, setMenuOpen] = useState(false);
 const planningMenuOpen=Boolean(approvedWorkspace&&menuOpen);
 // Coordinate app chrome across mobile platforms. iOS standalone may retain its
 // installation-time native status-bar appearance; never overlay system icons.
 useEffect(()=>{
  const mobile=window.matchMedia('(max-width: 900px)');
  const root=document.documentElement;
  const theme=document.querySelector('meta[name="theme-color"]');
  const initialTheme=theme?.getAttribute('content')||'#f7f8fb';
  const sync=()=>{
   if(!mobile.matches&&menuOpen)setMenuOpen(false);
   const opened=mobile.matches&&menuOpen;
   root.classList.toggle('ti-drawer-open',opened);
   if(theme)theme.setAttribute('content',mobile.matches?(opened?'#ffffff':'#f7f8fb'):initialTheme);
  };
  sync();
  mobile.addEventListener?.('change',sync);
  return()=>{
   mobile.removeEventListener?.('change',sync);
   root.classList.remove('ti-drawer-open');
   if(theme)theme.setAttribute('content',initialTheme);
  };
 },[menuOpen,approvedWorkspace]);
 // A mobile drawer is modal: prevent background scroll, close on Escape and restore focus.
 const menuTriggerRef=useRef(null);
 useEffect(()=>{
  if(!menuOpen)return;
  const drawer=planningMenuOpen?document.getElementById('primary-sidebar'):null;
  const controls=()=>[...drawer?.querySelectorAll('button:not([disabled]),input:not([disabled]),a[href]')||[]];
  const frame=drawer?requestAnimationFrame(()=>controls()[0]?.focus()):null;
  const onEscape=e=>{
   if(e.key==='Escape'){e.preventDefault();setMenuOpen(false);return;}
   if(e.key!=='Tab'||!drawer)return;
   const items=controls(),first=items[0],last=items.at(-1);
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
  };
  const oldOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  document.addEventListener('keydown',onEscape);
  return()=>{if(frame!==null)cancelAnimationFrame(frame);document.body.style.overflow=oldOverflow;document.removeEventListener('keydown',onEscape);menuTriggerRef.current?.focus()};
 },[menuOpen,planningMenuOpen]);
 const [mobileExtraOpen,setMobileExtraOpen]=useState(false);
 const [mentorHint,setMentorHint]=useState(null);
 const [mentorSource,setMentorSource]=useState(null);
 const [actionProductId,setActionProductId] = useState(null);
 const openProductAction=(target,id)=>{navigate(target,id)};
 const [profileOpen, setProfileOpen] = useState(false);
 const profileMenuRef=useRef(null);
 const [avatar,setAvatar]=useState(()=>readViewCache(user.uid,membership.unitId,'avatar')??user.photoURL??null);
 useEffect(()=>{
  let active=true;
  const cached=readViewCache(user.uid,membership.unitId,'avatar');
  setAvatar(cached??user.photoURL??null);
  const refresh=async()=>{try{
   const token=await auth.currentUser?.getIdToken();if(!token)return;
   const response=await apiFetch('/api/members/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'myProfile'})});
   if(response.ok){const data=await response.json();if(active){
    const next=data.avatar||null;setAvatar(next);
    if(!next||next.length<160000)writeViewCache(user.uid,membership.unitId,'avatar',next,600000);
   }}
  }catch{/* Sem bloquear navegação por erro na foto. */}};
  if(cached===null)refresh();
  const onUpdate=()=>refresh();
  window.addEventListener('ti-avatar-updated',onUpdate);
  return()=>{active=false;window.removeEventListener('ti-avatar-updated',onUpdate)};
 },[user.uid,membership.unitId,user.photoURL]);
 useEffect(()=>{if(!profileOpen)return;const outside=e=>{if(!profileMenuRef.current?.contains(e.target))setProfileOpen(false)};const escape=e=>{if(e.key==='Escape')setProfileOpen(false)};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}},[profileOpen]);
 useEffect(()=>{const go=e=>{if(['master-registry','kitchen-v3'].includes(e.detail))navigate(e.detail)};window.addEventListener('ti-navigate',go);return()=>window.removeEventListener('ti-navigate',go)},[membership.unitId,membership.role]);
 useEffect(()=>{
  if(!isStandalone())return;
  const record=()=>rememberRoute(window.localStorage,{uid:user.uid,unitId:membership.unitId,page,scroll:window.scrollY});
  const onVisibility=()=>{if(document.visibilityState==='hidden')record()};
  window.addEventListener('pagehide',record);
  document.addEventListener('visibilitychange',onVisibility);
  return()=>{window.removeEventListener('pagehide',record);document.removeEventListener('visibilitychange',onVisibility);};
 },[page,user.uid,membership.unitId]);
 const navigationScope=user.uid+':'+membership.unitId;
 const {askConfirmation:confirmNavigation,confirmationSheet:navigationSheet}=useAppConfirmation();
 const navigate=(nextPage,productId=null,stockTab=null,{replace=false,coverage=null,scheduleId=null}={})=>{
  if(!permittedRoute(nextPage))return;
  const url=new URL(window.location.href);
  const currentTab=url.searchParams.get('stockTab');
  if(!replace&&!coverage&&!scheduleId&&nextPage===page&&productId===actionProductId&&stockTab===currentTab){
   setMenuOpen(false);setProfileOpen(false);return;
  }
  const previous=window.history.state;
  if(!replace)window.history.replaceState({...previous,scroll:window.scrollY},'');
  url.searchParams.set('page',nextPage);
  url.searchParams.delete('stockTab');
  url.searchParams.delete('plan');
  url.searchParams.delete('date');
  url.searchParams.delete('schedule');
  url.searchParams.delete('section');
   for(const key of ['coverageId','staffId','absentId'])url.searchParams.delete(key);
  url.searchParams.delete('shift');
  url.searchParams.delete('sector');
  if(nextPage==='coverage'&&coverage){
   if(coverage.planId)url.searchParams.set('plan',coverage.planId);
   if(coverage.date)url.searchParams.set('date',coverage.date);
   if(coverage.shift)url.searchParams.set('shift',coverage.shift);
   if(coverage.sector)url.searchParams.set('sector',coverage.sector);
   if(coverage.section==='history')url.searchParams.set('section','history');
    for(const key of ['coverageId','staffId','absentId'])if(coverage[key])url.searchParams.set(key,coverage[key]);
  }
  if(nextPage==='schedule-planning'&&scheduleId)url.searchParams.set('schedule',scheduleId);
  if(nextPage==='kitchen-v3'&&stockTab)url.searchParams.set('stockTab',stockTab);
  const entry={page:nextPage,productId,unit:membership.unitId,scroll:0,navigationScope,previousPage:replace?null:page};
  if(replace)window.history.replaceState(entry,'',url);
  else window.history.pushState(entry,'',url);
  rememberRoute(window.localStorage,{uid:user.uid,unitId:membership.unitId,page:nextPage});
  setLocationSearch(url.search);setActionProductId(productId);setPage(nextPage);setMenuOpen(false);setProfileOpen(false);window.scrollTo(0,0);
 };
 const openCoverage=coverage=>navigate('coverage',null,null,{coverage});
 const openCoverageHistory=()=>{if(coverageFocus?.section!=='history')openCoverage({...coverageFocus,section:'history'});};
 const planningNavigate=async target=>{
  if(planningMenuOpen)setMenuOpen(false);
  if(target!==page&&document.querySelector('.main-content [data-unsaved-navigation="true"]')&&
   !await confirmNavigation('Sair e descartar as alterações não salvas desta tela?'))return;
  if(target==='coverage'&&coverageFocus?.section==='history')return openCoverage({...coverageFocus,section:null});
  if(target!==page)navigate(target);
 };
 const desktopPlanningNav=(onCoverage)=><PlanningTopShortcuts desktop page={page} navigate={planningNavigate} canNavigate={permittedRoute} historyActive={coverageFocus?.section==='history'} onHistory={page==='coverage'?openCoverageHistory:undefined} onCoverage={onCoverage}/>;
 const backTo=async(target,{returnToPrevious=false,...options}={})=>{
  if(document.querySelector('.main-content [data-unsaved-navigation="true"]')&&
   !await confirmNavigation('Voltar e descartar as alterações não salvas desta tela?'))return;
  setMentorHint(null);
  if(returnToPrevious)window.history.back();
  else navigate(target,null,null,{replace:target===page,...options});
 };
 const scheduleId=page==='schedule-planning'?new URLSearchParams(locationSearch).get('schedule'):null;
 const peopleDetail=['team','master-registry','skills','shifts','people-access','team-today'].includes(page);
 const routeParents={
  labels:['kitchen-v3','mural'],receiving:['kitchen-v3','kitchen','inventory','notifications'],
  count:['kitchen','inventory'],inventory:['kitchen-v3','kitchen'],'my-coverage':['my-profile']
 };
 const parentLabels={'kitchen-v3':'Estoque e insumos',kitchen:'Operação da cozinha',mural:'Mural da equipe',inventory:'Estoque físico',notifications:'Notificações','my-profile':'Minha ficha'};
 const currentEntry=window.history.state;
 const previousRoute=currentEntry?.navigationScope===navigationScope&&currentEntry.page===page?currentEntry.previousPage:null;
 const possibleParents=routeParents[page]||[];
 const routeParent=possibleParents.includes(previousRoute)&&permittedRoute(previousRoute)?previousRoute
  : (page==='labels'&&permittedRoute('mural')?'mural':possibleParents.find(permittedRoute));
 const parentBack=page==='coverage'&&coverageFocus?.section==='history'
  ?{label:'Cobertura',action:()=>backTo('coverage',{coverage:{...coverageFocus,section:null}})}
  :scheduleId?{label:'Escalas',action:()=>backTo('schedule-planning')}
  :routeParent?{label:parentLabels[routeParent],action:()=>backTo(routeParent,{returnToPrevious:routeParent===previousRoute})}
  :peopleDetail&&permittedRoute('people')?{label:'Gestão de pessoas',action:()=>backTo('people',{returnToPrevious:previousRoute==='people'})}:null;
 const headerBack=viewBack||parentBack;
 const backButton=headerBack?<button type="button" className="ti-context-back" aria-label={'Voltar para '+headerBack.label} disabled={headerBack.disabled} onClick={headerBack.action}><ArrowLeft size={19} aria-hidden="true"/><span>{headerBack.label}</span></button>:null;
 useEffect(()=>{
  const restored=initialRoute(),params=new URLSearchParams(window.location.search),fromSaved=!params.has('page')&&isStandalone()&&savedRoute()?.page===restored;
  const state=window.history.state;
  const previousPage=state?.navigationScope===navigationScope&&state.page===restored?state.previousPage:null;
  if(fromSaved){const url=new URL(window.location.href);url.searchParams.set('page',restored);window.history.replaceState({...window.history.state,page:restored,unit:membership.unitId,navigationScope,previousPage},'',url);}
  else window.history.replaceState({...window.history.state,page:restored,unit:membership.unitId,navigationScope,previousPage},'');
  if(fromSaved)setLocationSearch(window.location.search);
  if(fromSaved){const y=savedRoute()?.scroll||0;requestAnimationFrame(()=>window.scrollTo(0,y));setTimeout(()=>window.scrollTo(0,y),400);}
  rememberRoute(window.localStorage,{uid:user.uid,unitId:membership.unitId,page:restored,scroll:fromSaved?savedRoute()?.scroll||0:0});
  const old=history.scrollRestoration;history.scrollRestoration='manual';const back=e=>{const state=e.state||{};const route=permittedRoute(state.page)?state.page:initialRoute();setLocationSearch(window.location.search);setPage(route);rememberRoute(window.localStorage,{uid:user.uid,unitId:membership.unitId,page:route,scroll:state.scroll||0});setActionProductId(state.unit===membership.unitId?state.productId||null:null);setMenuOpen(false);setProfileOpen(false);setMentorHint(null);requestAnimationFrame(()=>window.scrollTo(0,state.scroll||0));setTimeout(()=>window.scrollTo(0,state.scroll||0),250);};window.addEventListener('popstate',back);return()=>{window.removeEventListener('popstate',back);history.scrollRestoration=old}},[membership.unitId,membership.role]);
 const openMentorStep = item => {navigate(item.page);setMentorHint({title:item.title,body:item.body,target:item.target})};
 return <div className={"app-shell"+(page==="notifications"?" ti-notifications-active":"")} data-mentor-current={mentorHint?.target||""} data-approved-workspace={approvedWorkspace||undefined} data-planning-menu-open={planningMenuOpen||undefined}>
  {menuOpen && <button type="button" className="sidebar-backdrop" aria-label="Fechar menu" onClick={() => setMenuOpen(false)} />}
  <SidebarPremium open={menuOpen} onClose={()=>setMenuOpen(false)} user={user} membership={membership} avatar={avatar} logout={logout} page={page} navigate={approvedWorkspace?planningNavigate:navigate} modal={planningMenuOpen} onMentorReset={()=>setMentorHint(null)}/>
  <main className="main-content" inert={planningMenuOpen||undefined} key={membership.unitId+':'+membership.role+':'+user.uid}>
    <header className="topbar" data-context-back={headerBack?true:undefined}>{backButton}{approvedWorkspace?<div className="ap-top-start">{!headerBack&&<button ref={menuTriggerRef} type="button" className="ap-menu-trigger" aria-label="Abrir menu" aria-controls="primary-sidebar" aria-expanded={planningMenuOpen} onClick={()=>setMenuOpen(true)}><Menu size={20} aria-hidden="true"/></button>}<PlanningBrand onClick={()=>planningNavigate('kitchen')}/></div>:!headerBack&&<button ref={menuTriggerRef} type="button" className="mobile-menu" aria-label="Abrir menu" aria-controls="primary-sidebar" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={21}/></button>}<div className="breadcrumb"><span className="ti-mobile-brand">Triamicci</span><span className="ti-desktop-crumb">Painel</span> <span>/</span> <b>{page === "notifications" ? "Notificações" : page === "checklists" ? "Checklists" : page === "storages" ? "Armazenamentos" : page === "kitchen-v3" ? "Estoque e insumos" : page === "receiving" ? "Recebimento" : page === "leave-requests" ? "Solicitações de folga" : page === "labels" ? "Etiquetas e validades" : page === "mural" ? "Mural da equipe" : (page === "my-profile"||page === "my-coverage") ? "Minha ficha" : page === "assistant-ai" ? "Assistente Triamicci" : page === "mentor" ? "Triamicci Mentor" : page === "people" ? "Gestão de pessoas" : Object.hasOwn(peoplePages,page) ? peoplePages[page] : page === "inventory" ? "Estoque" : page === "count" ? "Conferência de estoque" : page === "daily-inventory" ? "Inventário inteligente" : page === "production" ? "Produção" : page === "catalog" ? "Gestão de Insumos" : page === "history" ? "Histórico" : "Operação da cozinha"}</b></div>{!approvedWorkspace&&<span className="ti-current-day" aria-label={"Hoje no restaurante: "+today}>HOJE · {new Intl.DateTimeFormat("pt-BR",{timeZone:"UTC",weekday:"short",day:"2-digit",month:"2-digit"}).format(new Date(today+"T12:00:00Z"))}</span>}<div className="top-actions"><NotificationCenter active={page==="notifications"} onOpen={()=>{if(page!=="notifications")navigate("notifications");else window.scrollTo(0,0)}}/><div className="profile-menu-wrap" ref={profileMenuRef}><button type="button" className="top-avatar" onClick={() => setProfileOpen(open => !open)} title="Meu perfil" aria-label="Abrir meu perfil" aria-expanded={profileOpen} aria-controls="profile-menu">{avatar?<img src={avatar} alt="" className="ti-user-avatar-img"/>:(user.displayName || user.email || 'U').slice(0,2).toUpperCase()}</button>{profileOpen && <div className="profile-popover" id="profile-menu"><strong>{user.displayName || 'Meu perfil'}</strong><span className="profile-email">{user.email}</span>{isIndependentSession&&<p>Sessão independente nesta aba</p>}<a className="profile-secondary-session" href="?session=independent" target="_blank" rel="noopener noreferrer">Abrir outra conta em sessão independente</a><div className="profile-meta"><span>Função</span><b>{({admin:'Administrador',manager:'Gerente',submanager:'Subgerente',cook:'Cozinheiro',auxiliar:'Auxiliar'})[membership.role] || membership.role}</b></div><div className="profile-meta"><span>Unidade</span><b>{membership.unitId}</b></div>{openTerminals&&<button type="button" className="ti-profile-terminals" onClick={()=>{profileMenuRef.current?.querySelector('.top-avatar')?.focus();setProfileOpen(false);openTerminals()}}><Monitor size={17}/>Terminais e sessões</button>}<button type="button" className="profile-logout" onClick={logout}>Sair da conta</button></div>}</div></div></header>
    {approvedWorkspace&&<PlanningTopShortcuts page={page} navigate={planningNavigate} canNavigate={permittedRoute} historyActive={coverageFocus?.section==='history'} onHistory={page==='coverage'?openCoverageHistory:undefined}/>}
    {!approvedWorkspace&&<div className="ti-mobile-context" aria-label="Data e unidade"><span>{new Intl.DateTimeFormat("pt-BR",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long"}).format(new Date(today+"T12:00:00Z"))}</span><span>Unidade {membership.unitId}</span></div>}
    {navigationSheet}
    {mentorHint&&<aside className="ti-mentor-context" role="status"><div><strong>{mentorHint.title}</strong><p>{mentorHint.body}</p></div><button type="button" onClick={()=>{navigate("mentor");setMentorHint(null)}}>Voltar ao mentor</button><button type="button" aria-label="Fechar orientação" onClick={()=>setMentorHint(null)}>×</button></aside>}
    <Suspense fallback={<p role="status">Carregando tela…</p>}>{page === "notifications" ? <NotificationsPage role={membership.role} onNavigate={navigate}/> : page === "checklists" ? <Checklists membership={membership} registerBack={setViewBack}/> : page === "assistant-ai" ? <OperationalAI/> : page === "mentor" ? <TriamicciMentor membership={membership} user={user} onOpenStep={openMentorStep} initialPage={mentorSource}/> : page === "leave-requests" ? <LeaveRequests membership={membership}/> : page === "labels" ? <LabelsManager membership={membership}/> : page === "mural" ? <TeamMural membership={membership} onOpenDraft={scheduleId=>navigate('schedule-planning',null,null,{scheduleId})} onLabels={()=>navigate("labels")} onOpenProduction={taskId=>{setProductionTaskId(taskId);navigate("production");}}/> : page === "schedule-planning" ? <SchedulePlanner key={scheduleId||'schedule-root'} initialPlanId={new URLSearchParams(locationSearch).get('schedule')} membership={membership} onOpenCoverage={openCoverage} unitLabel={unitLabel} planningShortcuts={desktopPlanningNav()}/> : page === "kitchen" ? <KitchenHome membership={membership} navigate={navigate}/> : page === "production" ? <ProductionRoute key={membership.unitId} membership={membership} initialTaskId={productionTaskId} registerBack={setViewBack}/> : page === "storages" ? <StorageManager membership={membership}/> : page === "kitchen-v3" ? <KitchenV3 membership={membership} initialTab={new URLSearchParams(locationSearch).get('stockTab')} onOpenProduction={()=>navigate("production")} onOpenStockPage={navigate} canOpenStockPage={permittedPage}/> : page === "daily-inventory" ? <DailyInventory membership={membership} onOpenHistory={()=>navigate("history")}/> : page === "history" ? <PhysicalStock membership={membership} mode="history" initialProductId={actionProductId}/> : page === "catalog" ? <Inventory membership={membership} mode="catalog"/> : page === "receiving" ? <PhysicalStock membership={membership} mode="receive" initialProductId={actionProductId}/> : page === "count" ? <StockConference membership={membership} initialProductId={actionProductId}/> : (page === "my-profile"||page === "my-coverage") ? <section className="ti-my-profile-page"><MyProfessionalProfile key={page} initialSection={page==="my-coverage"?"requests":"overview"} membership={membership} attendance={<MyAttendanceV31 unitId={membership.unitId}/>} /></section> : page === "people" ? <PeopleHub onNavigate={navigate}/> : page === "coverage" ? <CoverageConsole userId={user.uid} key={[coverageFocus.planId,coverageFocus.date,coverageFocus.shift,coverageFocus.sector,coverageFocus.section].join(':')} membership={membership} focus={coverageFocus} requestedSection={coverageFocus.section==='history'?'history':'board'} onOpenHistory={openCoverageHistory} onNavigate={planningNavigate} planningShortcuts={desktopPlanningNav} unitLabel={unitLabel} onOpenDraft={scheduleId=>navigate('schedule-planning',null,null,{scheduleId})}/> : page === "team-today" ? <TeamTodayV31 unitId={membership.unitId} unitLabel={unitLabel}/> : page === "people-access" ? <TeamManagement user={user} membership={membership} accessOnly/> : page === "master-registry" ? <MasterRegistry membership={membership}/> : page === "team" ? <MasterRegistry membership={membership}/> : page === "skills" ? <TeamProfiles membership={membership} initialTab="matrix" standalone/> : page === "shifts" ? <TeamProfiles membership={membership} initialTab="shifts" standalone/> : page === "inventory" ? <Inventory membership={membership} onAction={openProductAction} onNavigate={navigate}/> : <KitchenHome membership={membership} navigate={navigate} />}</Suspense>
    {!approvedWorkspace&&<footer className="footer"><span>© 2026 Triamicci Intelligence</span><span>Triamicci Intelligence · dados operacionais do Firebase</span></footer>}
  </main>
 </div>;
}
