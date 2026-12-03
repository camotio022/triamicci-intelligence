import ExternalCoverageRegistry from './ExternalCoverageRegistry.jsx';
import {restaurantDay} from '../shared/operation-day.js';
import {validDate} from '../server/schedules/rules.js';
import {requestJson} from './api-client.js';
import {MANAGEMENT_ROLES,isManagement} from '../server/permissions/v31-policy.js';
import {useUnitLive} from './useUnitLive.js';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import './coverage.css';
import './coverage-operacao.css';
import {matchesCoverageRevision} from './coverage-board-state.js';
import RecurringDraftImpact from './RecurringDraftImpact.jsx';
import OperationalCoverage,{CoverageSettlement} from './OperationalCoverage.jsx';
import {CoveragePolicyForm,coverageSettingsSections} from './CoveragePolicyForm.jsx';
import {ArrowLeftRight,CalendarDays,Check,Ellipsis,History,MapPin,Plus,RefreshCw,Settings2,UserRoundPlus,X} from 'lucide-react';
import {skillCatalog} from '../server/team/profile-rules.js';
const sectors={cozinha:'Cozinha',frente:'Frente',caixa:'Caixa',apoio:'Apoio',gestao:'Gestão'};
const roleNames={manager:'Gerente',submanager:'Subgerente',head_cook:'Cozinheiro-chefe',cook:'Cozinheiro',other:'Outros funcionários',external:'Convocado de fora'};
const money=n=>n==null?'Valor a definir':Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
async function request(action,extra={}){
 return requestJson('/api/coverage/manage',{action,...extra},{sessionMessage:'Faça login novamente.',formatError:data=>[data.message,...(data.issues||[])].join(' · ')});
}
const proposalLabels={pending_acceptance:'Aguardando resposta',pending_approval:'Aguardando aprovação',approved:'Aprovada',completed:'Realizada',paid:'Paga',rejected:'Recusada',declined:'Convite recusado',cancelled:'Cancelada'};

function BoardProposal({item,run,busy}){
 const [note,setNote]=useState(''),[consentEvidence,setConsentEvidence]=useState(''),[legalChecked,setLegalChecked]=useState(false),[consentVerified,setConsentVerified]=useState(false);
 const pending=['pending_approval','pending_acceptance'].includes(item.status);
 return <section className="ti-cov-drawer-block">
  <h3>{item.name}{item.external?' · Externo':''} · {proposalLabels[item.status]||item.status}</h3>
  <p>{item.second?.start}–{item.second?.end} · {money(item.fee?.amount??item.practicePayment)}{item.second?.breakStart?' · Pausa '+item.second.breakStart+'–'+item.second.breakEnd:''}</p>
  {pending&&<div className="ti-cov-policy">
   <label>Motivo da decisão<textarea maxLength={500} value={note} onChange={event=>setNote(event.target.value)}/></label>
   {item.status==='pending_approval'&&<>
    <label className="ti-cov-check"><input type="checkbox" checked={legalChecked} onChange={event=>setLegalChecked(event.target.checked)}/>Jornada e obrigações conferidas</label>
    <label className="ti-cov-check"><input type="checkbox" checked={consentVerified} onChange={event=>setConsentVerified(event.target.checked)}/>Aceite conferido</label>
    <label>Comprovação do aceite<textarea maxLength={500} value={consentEvidence} onChange={event=>setConsentEvidence(event.target.value)}/></label>
   </>}
   <div className="ti-cov-actions"><button type="button" className="ti-cov-quiet" disabled={busy||note.trim().length<10} onClick={()=>run(()=>request('decide',{id:item.id,decision:'rejected',note}))}>Recusar</button>
    {item.status==='pending_approval'&&<button type="button" disabled={busy||note.trim().length<10||!legalChecked||!consentVerified||consentEvidence.trim().length<10}
     onClick={()=>run(()=>request('decide',{id:item.id,decision:'approved',note,legalChecked,consentVerified,consentEvidence}))}>Aprovar cobertura</button>}</div>
  </div>}
  <CoverageSettlement proposal={item} busy={busy} run={run} request={request}/>
 </section>;
}
export default function CoverageConsole({membership,focus,userId,onOpenDraft,onNavigate,unitLabel,requestedSection,onOpenHistory,planningShortcuts}){
 const filtersRef=useRef(null);
 const [data,setData]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [requestNotes,setRequestNotes]=useState({});
 const [screen,setScreen]=useState(requestedSection==='history'||focus?.section==='history'?'history':'board');
 const [historyMonth,setHistoryMonth]=useState(()=>restaurantDay().slice(0,7));
 const [history,setHistory]=useState([]),[historyStatus,setHistoryStatus]=useState({loading:false,error:''});
 const [impactVersion,setImpactVersion]=useState(0);
 const [viewPeriod,setViewPeriod]=useState(null);
 const [settingsTab,setSettingsTab]=useState('calendar'),[addingRequirement,setAddingRequirement]=useState(false);

 const [payrollDays,setPayrollDays]=useState('');
 const [individual,setIndividual]=useState({});
 const [individualId,setIndividualId]=useState('');
 const [ratesEdit,setRatesEdit]=useState(null),[requirements,setRequirements]=useState([]),[newRequirement,setNewRequirement]=useState({sector:'cozinha',weekday:6,start:'12:00',end:'14:00',minimum:4,skill:''});
 const load=useCallback(async(silent=false)=>{try{const result=await request('dashboard');setData(result);setImpactVersion(v=>v+1);if(!silent){setRatesEdit(result.rates);setIndividual(result.individualRates||{});setPayrollDays(result.payroll?.daysAfter??'');setRequirements(result.requirements||[]);}setError('')}catch(e){setError(e.message)}},[]);
 useUnitLive(membership?.unitId,initial=>load(!initial),{domains:['coverage','team','schedules'],refreshKey:membership.role});

 useEffect(()=>{
  if(screen!=='history'||!historyMonth)return;
  let active=true;setHistoryStatus({loading:true,error:''});setHistory([]);
  request('history',{period:historyMonth}).then(result=>{if(active){setHistory(result.proposals||[]);setHistoryStatus({loading:false,error:''});}})
   .catch(error=>{if(active)setHistoryStatus({loading:false,error:error.message});});
  return ()=>{active=false;};
 },[screen,historyMonth,impactVersion]);
 const run=async(fn)=>{setBusy(true);setError('');setNotice('');try{const d=await fn();setNotice(d.message);await load(true);return d}catch(e){setError(e.message)}finally{setBusy(false)}};
 if(!MANAGEMENT_ROLES.includes(membership.role))return <p>Somente a gerência consulta esta área.</p>;
 const board=()=>{
  setScreen('board');
  if(requestedSection==='history'||focus?.section==='history')onNavigate?.('coverage');
 };
 const openSection=(section,event)=>{
  event.currentTarget.closest('details')?.removeAttribute('open');
  if(section==='history'&&onOpenHistory){onOpenHistory();return;}
  setScreen(section);
 };
 const title={board:'Operação do dia',history:'Histórico de cobertura',external:'Profissionais externos',settings:'Regras da operação'}[screen];
 const intro={board:'Acompanhe os turnos e resolva as faltas do dia.',history:'Consulte convites, realizações e pagamentos.',external:'Cadastre e consulte quem pode reforçar a operação.',settings:'Configure as regras operacionais da unidade.'}[screen];
 const monthLabel=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date((validDate(viewPeriod+'-01')?viewPeriod+'-01':validDate(focus?.date)?focus.date:restaurantDay())+'T12:00:00Z'));
 return <section className="ti-operation-daily">
 <header className="intro">
  <div><div className="eyebrow"><MapPin className="i" aria-hidden="true"/>{unitLabel||membership.unitName||membership.unitLabel||'Unidade atual'} · {monthLabel}</div><h1>{title}</h1><p>{intro}</p></div>
  <div className="intro-side">
   {planningShortcuts&&screen==='board'&&<button className="ap-desktop-action" type="button" disabled={!data?.plans?.length} onClick={()=>{
    const filters=filtersRef.current;if(!filters)return;
    filters.open=true;filters.querySelector('summary')?.focus({preventScroll:true});filters.scrollIntoView({block:'nearest'});
   }}><Settings2 size={16} aria-hidden="true"/>Filtros</button>}
   {!planningShortcuts&&<nav className="switch" aria-label="Escalas ou Cobertura">
    <button type="button" aria-pressed="false" disabled={!onNavigate} onClick={()=>onNavigate?.('schedule-planning')}><CalendarDays className="i" aria-hidden="true"/>Escalas</button>
    <button type="button" className={screen==='board'?'active':''} aria-pressed={screen==='board'} onClick={board}><ArrowLeftRight className="i" aria-hidden="true"/>Cobertura</button>
   </nav>}
   <details className="tools"><summary className="jump" aria-label="Mais opções de cobertura"><Ellipsis className="i" aria-hidden="true"/></summary>
    <nav className="tools-menu" aria-label="Áreas de cobertura">
     <button type="button" onClick={event=>openSection('history',event)}><History className="i" aria-hidden="true"/>Pendências e histórico</button>
     <button type="button" onClick={event=>openSection('external',event)}><UserRoundPlus className="i" aria-hidden="true"/>Profissionais externos</button>
     {isManagement(membership.role)&&<button type="button" onClick={event=>openSection('settings',event)}><Settings2 className="i" aria-hidden="true"/>Configurações</button>}
     <button type="button" onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');void load(true);}}><RefreshCw className="i" aria-hidden="true"/>Atualizar dados</button>
    </nav>
   </details>
  </div>
 </header>
 {planningShortcuts?.(board)}
 {error&&<p role="alert" className="status-notice">{error}</p>}{notice&&<p role="status" className="status-notice">{notice}</p>}
 <div hidden={screen!=='board'}><OperationalCoverage focus={focus} data={data} request={request} run={run} busy={busy} onOpenDraft={onOpenDraft} active={screen==='board'} openToday onPeriodChange={setViewPeriod} showImpact={screen==='board'} impactVersion={impactVersion} filtersRef={filtersRef}
  actionError={error} actionNotice={notice}
  recordAbsence={isManagement(membership.role)?payload=>run(()=>requestJson('/api/members/manage',{module:'schedules',action:'recordPublishedAbsence',...payload})):null}
  preferenceKey={'ti:coverage-board:'+userId+':'+membership.unitId} renderProposal={item=><BoardProposal key={item.id} item={item} run={run} busy={busy}/>}/></div>
 {screen==='external'&&<ExternalCoverageRegistry request={request} run={run} busy={busy} refreshKey={impactVersion}/>}
 {screen==='history'&&<section className="ti-cov-panel ti-cov-secondary" aria-label="Pendências e histórico">
 <details className="ti-cov-panel"><summary>Solicitações da equipe</summary><p>Aprovar a solicitação não altera automaticamente a escala publicada.</p>{!(data?.staffRequests||[]).some(x=>x.status==='pending')?<p>Nenhuma solicitação aguardando decisão.</p>:(data.staffRequests||[]).filter(x=>x.status==='pending').map(item=><article key={item.id} className="ti-cov-result"><strong>{item.name} · {item.date} · {item.kind==='swap'?'Troca de turno':'Cobertura'}</strong><p>{item.reason}</p><label>Justificativa da decisão<textarea minLength={8} maxLength={500} value={requestNotes[item.id]||''} onChange={e=>setRequestNotes(old=>({...old,[item.id]:e.target.value}))}/></label><button type="button" disabled={busy||(requestNotes[item.id]||'').trim().length<8} onClick={()=>run(()=>request('decideStaffRequest',{requestId:item.id,decision:'approved',note:requestNotes[item.id].trim()}))}>Aprovar solicitação</button><button type="button" disabled={busy||(requestNotes[item.id]||'').trim().length<8} onClick={()=>run(()=>request('decideStaffRequest',{requestId:item.id,decision:'rejected',note:requestNotes[item.id].trim()}))}>Recusar</button></article>)}</details>
 <details className="ti-cov-panel" open><summary>Histórico de convites e pagamentos</summary>
 <label>Mês do histórico<input type="month" value={historyMonth} onChange={e=>setHistoryMonth(e.target.value)}/></label>
 {historyStatus.loading&&<p role="status">Carregando histórico…</p>}
 {historyStatus.error&&<p role="alert">{historyStatus.error}</p>}
 {!historyStatus.loading&&!historyStatus.error&&historyMonth&&!history.length&&<p>Nenhuma cobertura neste mês.</p>}
 {history.map(item=><article className="ti-cov-proposal" key={item.id}><div><strong>{item.name}</strong><span>{item.date}{item.external?' · Externo':''} · {proposalLabels[item.status]||item.status}{!matchesCoverageRevision(item,data?.plans?.find(p=>p.id===item.planId))?' · Revisão anterior':''}</span>
 <CoverageSettlement proposal={item} busy={busy} run={run} request={request}/></div></article>)}
 </details>
 </section>}
 <section hidden={screen!=='settings'} className="ti-cov-settings" aria-label="Configurações da cobertura">
  <header className="ti-settings-heading"><div><h2>Regras da operação</h2><p>Escolha uma área para ajustar. Nenhuma regra modifica retroativamente uma escala publicada.</p></div></header>
  <nav className="ti-settings-nav" aria-label="Seção das configurações">{coverageSettingsSections.map(({id,title,description,Icon})=><button key={id} type="button" aria-pressed={settingsTab===id} onClick={()=>setSettingsTab(id)}><Icon size={19}/><span><strong>{title}</strong><small>{description}</small></span></button>)}</nav>
  {!data?<p role="status">Carregando regras da unidade…</p>:<>
  <div className="ti-settings-content" hidden={settingsTab==='rates'}>
   <CoveragePolicyForm initial={data.operationalPolicy} people={data.people} busy={busy} section={settingsTab} onSectionChange={setSettingsTab} save={policy=>run(()=>request('operationalPolicy',{policy}))}/>
  </div>
  {screen==='settings'&&settingsTab==='recurring'&&<RecurringDraftImpact plans={data.plans} preferredId={focus?.planId} policy={data.operationalPolicy} request={request} onOpenDraft={onOpenDraft} refreshKey={impactVersion}/>}
  {settingsTab==='team'&&<section className="ti-settings-block ti-settings-minimums">
   <header><div><h4>Mínimos por horário e habilidade</h4><p>Reforce a equipe em horários específicos. Salve esta lista separadamente das regras gerais.</p></div><span className="ti-settings-count">{requirements.length}</span></header>
   {requirements.length?<div className="ti-settings-list">{requirements.map((r,i)=><article className="ti-settings-requirement" key={i}><div><strong>{sectors[r.sector]} · {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][r.weekday]}</strong><small>{r.start}–{r.end} · {r.skill||'Qualquer habilidade'}</small></div><span className="ti-settings-count">{r.minimum} pessoas</span><button type="button" className="ti-settings-action remove" disabled={busy} aria-label={'Remover mínimo '+(i+1)} onClick={()=>setRequirements(v=>v.filter((_,j)=>j!==i))}><X size={16}/></button></article>)}</div>:<p className="ti-settings-empty">Nenhuma regra adicional cadastrada.</p>}
   {!addingRequirement?<button className="ti-settings-action" type="button" onClick={()=>setAddingRequirement(true)} disabled={busy||requirements.length>=84}><Plus size={16}/> Adicionar regra</button>:<div className="ti-settings-rule-body">
    <div className="ti-cov-fields">
     <label>Setor<select value={newRequirement.sector} onChange={e=>setNewRequirement(x=>({...x,sector:e.target.value}))}>{Object.entries(sectors).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
     <label>Dia<select value={newRequirement.weekday} onChange={e=>setNewRequirement(x=>({...x,weekday:Number(e.target.value)}))}>{['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'].map((v,i)=><option key={i} value={i}>{v}</option>)}</select></label>
     <label>Das<input type="time" value={newRequirement.start} onChange={e=>setNewRequirement(x=>({...x,start:e.target.value}))}/></label>
     <label>Até<input type="time" value={newRequirement.end} onChange={e=>setNewRequirement(x=>({...x,end:e.target.value}))}/></label>
     <label>Mínimo<input type="number" min="1" max="30" value={newRequirement.minimum} onChange={e=>setNewRequirement(x=>({...x,minimum:Number(e.target.value)}))}/></label>
     <label>Habilidade<select value={newRequirement.skill} onChange={e=>setNewRequirement(x=>({...x,skill:e.target.value}))}><option value="">Qualquer habilidade</option>{skillCatalog.map(skill=><option key={skill} value={skill}>{skill==='ifood'?'iFood':skill.charAt(0).toUpperCase()+skill.slice(1)}</option>)}</select></label>
    </div>
    <div className="ti-cov-actions"><button type="button" className="ti-settings-action" onClick={()=>setAddingRequirement(false)}>Cancelar</button><button type="button" className="ti-settings-primary" disabled={busy||!newRequirement.start||!newRequirement.end||newRequirement.end===newRequirement.start||!Number.isInteger(newRequirement.minimum)||newRequirement.minimum<1||newRequirement.minimum>30||requirements.length>=84} onClick={()=>{setRequirements(v=>[...v,{...newRequirement}]);setAddingRequirement(false)}}>Adicionar à lista</button></div>
   </div>}
   <footer className="ti-settings-save"><span>{JSON.stringify(requirements)===JSON.stringify(data.requirements||[])?'Lista atualizada':'Alterações na lista não salvas'}</span><button type="button" className="ti-settings-primary" disabled={busy||requirements.length>84||JSON.stringify(requirements)===JSON.stringify(data.requirements||[])} onClick={()=>run(()=>request('requirementsSet',{requirements}))}><Check size={16}/> Salvar lista de mínimos</button></footer>
  </section>}
  {settingsTab==='rates'&&ratesEdit&&<div className="ti-settings-columns">
   <section className="ti-settings-block"><header><div><h4>Valores por função</h4><p>Valores operacionais em reais para novas propostas. Não substituem a validação trabalhista.</p></div></header><div className="ti-settings-rate-list">{Object.entries(roleNames).map(([key,label])=><label key={key}><span>{label}</span><span className="ti-settings-money"><span>R$</span><input type="number" min="0" max="10000" step="0.01" value={ratesEdit[key]??0} onChange={e=>setRatesEdit(v=>({...v,[key]:Number(e.target.value)}))}/></span></label>)}</div></section>
   <section className="ti-settings-block"><header><div><h4>Prazo e exceções</h4><p>Ajuste o prazo da unidade ou condições individuais.</p></div></header><label>Dias corridos até o pagamento<input type="number" min="0" max="90" value={payrollDays} onChange={e=>setPayrollDays(e.target.value)} placeholder="A definir"/></label><label>Exceção por colaborador<select value={individualId} onChange={e=>setIndividualId(e.target.value)}><option value="">Selecione uma pessoa</option>{data.people.filter(p=>p.status==='active').map(p=><option key={p.uid} value={p.uid}>{p.name}</option>)}</select></label>
    {individualId&&<div className="ti-cov-fields">{[['amount','Valor fixo (R$)',10000],['daysAfter','Prazo em dias',90]].map(([key,label,max])=><label key={key}>{label}<input type="number" step={key==='amount'?0.01:1} min={0} max={max} value={individual[individualId]?.[key]??''} onChange={e=>{const v=e.target.value;setIndividual(old=>({...old,[individualId]:{...old[individualId],[key]:v===''?null:Number(v)}}))}} placeholder="Padrão da unidade"/></label>)}</div>}
   </section>
   <footer className="ti-settings-save ti-settings-full"><span>Históricos de pagamento preservados</span><button className="ti-settings-primary" type="button" disabled={busy} onClick={()=>run(()=>request('rates',{rates:ratesEdit,individualRates:individual,payroll:payrollDays===''?null:{daysAfter:Number(payrollDays)}}))}><Check size={16}/> Salvar tabela operacional</button></footer>
  </div>}
  </>}
 </section>
 </section>;
}
