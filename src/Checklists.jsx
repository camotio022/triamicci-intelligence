import {useHeaderBack} from './useHeaderBack.js';
import useAppConfirmation from './useAppConfirmation.jsx';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ClipboardCheck,Camera,ChevronLeft,Clock,Plus,AlertCircle,CheckCircle2,ChevronDown,ListChecks} from 'lucide-react';
import {sessionAuth as auth} from './firebase.js';
import {apiFetch} from './api-fetch.js';
import {useUnitLive} from './useUnitLive.js';
import {isManagement} from '../server/permissions/v31-policy.js';
import {checklistCardState, checklistDaySections} from './checklist-dashboard.js';
import ChecklistEditor from './ChecklistEditor.jsx';
import ChecklistCamera from './ChecklistCamera.jsx';
import ChecklistEvidence from './ChecklistEvidence.jsx';
import TriamicciHistory from './TriamicciHistory.jsx';
import './checklists.css';
import {restaurantDay} from '../server/schedules/restaurant-today.js';
const progressLabel=r=>checklistCardState({run:r}).label;
const roleName={auxiliar:'Auxiliar',cook:'Cozinheiro',manager:'Gerente',submanager:'Subgerente',admin:'Administrador'};
const date=x=>x?new Date(x).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'—';
export async function checklistCall(action,payload={}){
 const token=await auth.currentUser?.getIdToken();if(!token)throw Error('Sessão expirada.');
 const res=await apiFetch('/api/members/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({module:'checklists',action,...payload})});
 const d=await res.json();if(!res.ok)throw Error(d.message||'Não foi possível enviar. Tente novamente.');return d;
}
function Execution({initial,call,management,online,onBack,registerBack}){
 const [run,setRun]=useState(initial),[index,setIndex]=useState(()=>Math.max(0,initial.model.items.findIndex(x=>!initial.answers?.[x.id]))),[status,setStatus]=useState(''),[note,setNote]=useState(''),[photoId,setPhotoId]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[resolution,setResolution]=useState('');
 const [showItems,setShowItems]=useState(false),itemTitle=useRef(null);
 const {askConfirmation,confirmationSheet}=useAppConfirmation();
 const dirty=Boolean(status||note.trim()||photoId||resolution.trim());
 const returnToChecklists=async()=>{if(busy)return;if(!dirty||await askConfirmation('Voltar e descartar as alterações não enviadas deste item?'))onBack();};
 useHeaderBack(registerBack,'Checklists',returnToChecklists,busy);
 const item=run.model.items[index],answer=run.answers?.[item.id],progress=run.progress;
 const load=async()=>{const data=await call('run',{runId:run.id});setRun(data.run);return data.run;};
 const choose=i=>{setIndex(i);setStatus('');setNote('');setPhotoId(null);setError('');setResolution('');setShowItems(false);requestAnimationFrame(()=>itemTitle.current?.focus());};
 const submit=async e=>{
  e.preventDefault();if(busy||!online)return;setBusy(true);setError('');
  try{await call('answer',{runId:run.id,itemId:item.id,expectedRevision:run.revision,status,note,photoId});const next=await load();const nextIndex=next.model.items.findIndex(x=>!next.answers?.[x.id]);if(nextIndex>=0)choose(nextIndex);else{setStatus('');setPhotoId(null);setNote('');}}
  catch(e){setError(e.message+' Se necessário, recarregue a conferência.');}
  finally{setBusy(false);}
 };
 const resolve=async e=>{e.preventDefault();if(busy||!online)return;setBusy(true);setError('');try{await call('resolveProblem',{runId:run.id,itemId:item.id,expectedRevision:run.revision,note:resolution});await load();setResolution('');}catch(e){setError(e.message);}finally{setBusy(false);}};
 return <section className="ti-check-execution" data-unsaved-navigation={dirty||undefined}>
  {confirmationSheet}
  {!registerBack&&<button type="button" className="secondary" disabled={busy} onClick={returnToChecklists}><ChevronLeft size={18}/> Voltar aos checklists</button>}
  <header className="ti-check-execution-header">
   <div><small>CONFERÊNCIA DO TURNO</small><h2>{run.model.name}</h2><p>{run.day.split('-').reverse().join('/')} · Item {index+1} de {run.model.items.length}</p></div>
   <button className="secondary ti-check-item-toggle" type="button" disabled={busy} aria-expanded={showItems} aria-controls="ti-check-item-index" onClick={()=>setShowItems(v=>!v)}><ListChecks size={17} aria-hidden="true"/> {showItems?'Ocultar itens':'Ver todos os itens'} <ChevronDown size={16} aria-hidden="true"/></button>
  </header>
  {progress.status==='completed'&&<p role="status" className="ti-check-success ti-check-complete-notice"><CheckCircle2 size={18}/> Conferência concluída e enviada.</p>}
  <div className="ti-check-execution-layout">
   <article className="ti-check-card ti-check-item" aria-label="Conferir item">
   <small className="ti-check-step-count">ITEM {index+1} DE {run.model.items.length}</small><h3 tabIndex="-1" ref={itemTitle}>{item.title}</h3>{item.guidance&&<p>{item.guidance}</p>}<div className="ti-check-badges">{item.critical&&<span className="critical">Crítico</span>}{item.required&&<span>Obrigatório</span>}{item.photoRequired&&<span className="ti-check-photo-required">Foto obrigatória</span>}</div>
   {answer?<>
    <p className={answer.status==='problem'?'ti-check-alert':'ti-check-success'}>{({checked:'Conferido',problem:'Problema informado',na:'Não se aplica'})[answer.status]}</p><p>{answer.note}</p><small>{answer.name} · {date(answer.at)}</small>
    {answer.photoId&&<ChecklistEvidence key={answer.photoId} id={answer.photoId} call={call}/>}
    {answer.resolution?<div className="ti-check-success"><strong>Tratamento registrado</strong><p>{answer.resolution.note}</p><small>{answer.resolution.name} · {date(answer.resolution.at)}</small></div>:answer.status==='problem'&&management&&<form onSubmit={resolve}><label>Tratamento da ocorrência<textarea required minLength={5} maxLength={600} value={resolution} onChange={e=>setResolution(e.target.value)}/></label><button disabled={busy||!online} type="submit">Registrar tratamento</button></form>}
   </>:run.day!==restaurantDay()?<p>Este item não foi conferido naquele dia. O histórico foi preservado.</p>:<form onSubmit={submit}>
    <fieldset className="ti-check-response" disabled={busy}><legend>Resultado da conferência</legend>{[['checked','Conferido'],['problem','Com problema'],...(item.allowNA?[['na','Não se aplica']]:[])].map(([value,label])=><label key={value} className={status===value?'selected '+value:''}><input required type="radio" name={'answer-'+item.id} value={value} checked={status===value} onChange={()=>setStatus(value)}/>{label}</label>)}</fieldset>
    <label>{['problem','na'].includes(status)?'Explique o ocorrido':'Observação (opcional)'}<textarea required={['problem','na'].includes(status)} minLength={['problem','na'].includes(status)?5:undefined} maxLength={600} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <div className="ti-check-item-evidence"><strong>Evidência</strong><p>{item.photoRequired?'Este item exige uma foto enviada antes da confirmação.':'A unidade não exige foto para este item. Você pode concluir sem fotografar.'}</p>
    <ChecklistCamera key={item.id} runId={run.id} itemId={item.id} call={call} onUploaded={setPhotoId} disabled={busy||!online}/></div>
    <div className="ti-check-step-actions">{index>0&&<button type="button" className="secondary" disabled={busy} onClick={()=>choose(index-1)}>Item anterior</button>}
    <button className="ti-check-confirm" type="submit" disabled={busy||!online||!status||(['problem','na'].includes(status)&&note.trim().length<5)||(item.photoRequired&&!photoId)}>{busy?'Enviando…':'Confirmar e continuar'}</button></div>
   </form>}
   {error&&<p role="alert" className="ti-check-alert">{error}</p>}
   <button type="button" className="secondary ti-check-reload" disabled={busy||!online} onClick={async()=>{try{await load();setError('');}catch(e){setError(e.message);}}}>Recarregar conferência</button>
   </article>
   <aside className={'ti-check-card ti-check-item-index'+(showItems?' is-open':'')} id="ti-check-item-index">
    <h3>Progresso da conferência</h3><p>{progress.answered} de {progress.total} itens conferidos</p><progress value={progress.answered} max={progress.total} aria-label="Progresso da conferência"/>
    <nav aria-label="Itens do checklist">{run.model.items.map((x,i)=>{const a=run.answers?.[x.id],label=a?.status==='problem'?(a.resolution?'Tratado':'Com problema'):a?.status==='na'?'Não se aplica':a?'Conferido':'Pendente';return <button type="button" key={x.id} disabled={busy} aria-label={'Item '+(i+1)+': '+x.title} aria-current={index===i?'step':undefined} onClick={()=>i===index?setShowItems(false):choose(i)}><span className="ti-check-index-number">{String(i+1).padStart(2,'0')}</span><span><strong>{x.title}</strong><small>{label}</small></span></button>;})}</nav>
   </aside>
  </div>
 </section>;
}
export default function Checklists({membership,call=checklistCall,registerBack}){
 const {askConfirmation,confirmationSheet}=useAppConfirmation();
 const management=isManagement(membership.role),[tab,setTab]=useState('today'),[data,setData]=useState(null),[templates,setTemplates]=useState([]),[templateCursor,setTemplateCursor]=useState(null),[history,setHistory]=useState([]),[cursor,setCursor]=useState(null),[run,setRun]=useState(null),[editor,setEditor]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[configuration,setConfiguration]=useState(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[online,setOnline]=useState(navigator.onLine!==false);
 const [now,setNow]=useState(()=>new Date());
 const currentTab=useRef(tab);currentTab.current=tab;const startAttempts=useRef(new Map());
 const refresh=useCallback(async()=>{try{const d=await call('today');setData(d);setError('');if(currentTab.current==='management'&&management){const models=await call('templates');setTemplates(models.templates);setTemplateCursor(models.next||null);}return true;}catch(e){setError(e.message);return false;}finally{setLoading(false);}},[call,management]);
 useUnitLive(membership.unitId,refresh,{domains:['checklists'],refreshKey:membership.role});
 useEffect(()=>{const checkDay=()=>{setNow(new Date());if(data?.day&&data.day!==restaurantDay())refresh();};const timer=setInterval(checkDay,60000);document.addEventListener('visibilitychange',checkDay);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',checkDay);};},[data?.day,refresh]);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine!==false);window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
 const changeTab=async value=>{setTab(value);setEditor(null);setRun(null);setError('');setBusy(true);try{if(value==='management'){const models=await call('templates');setTemplates(models.templates);setTemplateCursor(models.next||null);}if(value==='history'){const d=await call('history');setHistory(d.runs);setCursor(d.next);}}catch(e){setError(e.message);}finally{setBusy(false);}};
 const open=async(template,existing)=>{
  if(busy||!online)return;
  setBusy(true);setError('');setNotice('');
  const key=template?membership.unitId+':'+(data?.day||restaurantDay())+':'+template.id:null;
  try{
   let id=existing?.id;
   if(!id){
    const attempts=startAttempts.current;
    if(!attempts.has(key)){
     const scope=membership.unitId+':'+(data?.day||restaurantDay())+':';
     for(const pending of attempts.keys())if(!pending.startsWith(scope))attempts.delete(pending);
     attempts.set(key,{requestId:crypto.randomUUID(),runId:null});
    }
    const attempt=attempts.get(key);
    if(!attempt.runId)attempt.runId=(await call('start',{templateId:template.id,requestId:attempt.requestId})).runId;
    id=attempt.runId;
   }
   // A failed detail request must not start a duplicate manual conference on retry.
   setRun((await call('run',{runId:id})).run);
   if(key)startAttempts.current.delete(key);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 };
 const closeRun=()=>{setRun(null);refresh();};
 const {counts,groups}=checklistDaySections(data,now);
 const modelEditor=editor?<ChecklistEditor key={editor.template?.id||'new'} {...editor} call={call} onSaved={async message=>{setNotice(message);setEditor(null);await changeTab('management');refresh();}} onCancel={()=>{setEditor(null);changeTab('management');}}/>:null;
 return <section className="ti-checklists">
  <header className="ti-check-heading"><small>OPERAÇÃO · {membership.unitId}</small><h1><ClipboardCheck size={26}/> Checklists da unidade</h1><p>Veja o que precisa de atenção no turno.</p></header>
  <nav className="ti-check-tabs" aria-label="Áreas dos checklists">{[['today','Hoje'],['history','Histórico'],...(management?[['management','Gestão']]:[])].map(([value,label])=><button type="button" key={value} aria-current={tab===value?'page':undefined} className={tab===value?'selected':''} onClick={()=>changeTab(value)}>{label}</button>)}</nav>
  {!online&&<p role="status" className="ti-check-alert">Você está sem conexão. Nenhuma nova conferência será apresentada como enviada. Reconecte para continuar.</p>}
  {error&&<p role="alert" className="ti-check-alert">{error}</p>}{notice&&<p role="status" className="ti-check-success">{notice}</p>}
  {run?<Execution key={run.id} initial={run} call={call} management={management} online={online} onBack={closeRun} registerBack={registerBack}/>:tab==='today'?<>
   {loading?<p role="status">Consultando checklists…</p>:data&&<>
    <p className="ti-check-day">{data.day.split('-').reverse().join('/')}</p>
    <dl className="ti-check-dashboard-counts" aria-label="Resumo dos checklists do dia">
     {[[counts.notStarted,'Não iniciados'],[counts.inProgress,'Em andamento'],[counts.completed,'Concluídos']].map(([count,label])=><div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}
    </dl>
    {!data.photoEnabled&&<p className="ti-check-hint">Fotos aguardam configuração do armazenamento privado. Itens com foto obrigatória não podem ser concluídos sem evidência.</p>}
    {!groups.length?<div className="ti-check-card ti-check-empty"><ClipboardCheck size={36}/><h2>Nenhum checklist para hoje</h2><p>{management?'Crie e publique um modelo na aba Gestão.':'A gestão ainda não publicou listas para sua função neste dia.'}</p></div>:<div className="ti-check-dashboard-groups">
     {groups.map(({key,title,cards})=><section key={key} className={'ti-check-day-group ti-check-day-group-'+key} aria-label={title}><h2>{title}</h2><div className="ti-check-day-cards">{cards.map(({template,run:r,model:m,state,overdue})=>{const p=r?.progress,critical=p?.criticalPending??m.items.filter(i=>i.critical).length;return <article className="ti-check-card" key={r?.id||template.id}>
      <div className="ti-check-card-top"><h3>{m.name}</h3><span className={'ti-check-pill '+state.kind}>{state.label}</span></div>
      <div className="ti-check-progress-caption"><span>{p?.answered||0} de {m.items.length} itens conferidos</span><b>{Math.round(100*(p?.answered||0)/Math.max(1,m.items.length))}%</b></div>
      <progress value={p?.answered||0} max={m.items.length} aria-label={"Progresso: "+m.name}/>
      <div className="ti-check-day-card-meta"><span className={'ti-check-due'+(overdue?' is-late':'')}><Clock size={15} aria-hidden="true"/> {overdue?'Atrasado':'Até'} {m.dueTime}</span>{critical>0&&<span className="ti-check-critical-count"><AlertCircle size={15} aria-hidden="true"/> {critical} {critical===1?'crítico pendente':'críticos pendentes'}</span>}</div>
      <small>{m.roles.map(x=>roleName[x]).join(' · ')}</small>
      {r?.evidence?.length>0&&<ChecklistEvidence id={r.evidence[0]} compact call={call} label={r.evidence.length>1?`${r.evidence.length} evidências anexadas`:'Evidência anexada'}/>}
      <button type="button" className="ti-check-card-action" disabled={busy||!online} onClick={()=>open(template,r)}>{state.kind==='completed'?'Ver conferência':state.kind!=='not-started'?'Continuar conferência':r?'Iniciar conferência':'Iniciar checklist'}</button>
     </article>;})}</div></section>)}
    </div>}
   </>}
  </>:tab==='management'?<>
   <div className={'ti-check-management-layout'+(editor?' has-editor':'')}><div className="ti-check-management-models">

   <div className="ti-check-section-heading"><h2>Modelos da unidade</h2><button type="button" onClick={()=>setEditor({})}><Plus size={18}/> Criar checklist</button></div><p className="ti-check-management-hint">Cada unidade define seus próprios itens e responsáveis.</p>
   {!templates.length&&!busy&&<p className="ti-check-card">Nenhum modelo cadastrado.</p>}
   <div className="ti-check-card-grid ti-check-model-grid">{templates.map(t=><article className="ti-check-card ti-check-model-card" key={t.id}><div className="ti-check-card-top"><h3>{(t.published||t.draft).name}</h3><span className={"ti-check-pill "+(t.archived?"archived":t.published?"completed":"pending")}>{t.archived?"Arquivado":t.published?"Publicado":"Rascunho"}</span></div>{t.hasDraft&&t.published&&<p className="ti-check-model-draft">Rascunho em edição · alterações aguardam publicação</p>}<div className="ti-check-model-actions">{!t.archived&&<button type="button" className="ti-check-model-edit" onClick={()=>setEditor({template:t})}>Editar modelo</button>}<details className="ti-check-more-actions"><summary>Mais opções</summary><div className="ti-check-more-content"><button type="button" className="secondary" onClick={()=>setEditor({template:t,duplicate:true})}>Duplicar</button>{!t.archived&&<button type="button" className="secondary ti-check-archive" disabled={busy} onClick={async()=>{if(!await askConfirmation('Arquivar este modelo? Conferências existentes serão preservadas.'))return;setBusy(true);try{await call('archiveTemplate',{id:t.id,expectedRevision:t.revision});await changeTab('management');refresh();}catch(e){setError(e.message);}finally{setBusy(false);}}}>Arquivar</button>}</div></details></div></article>)}</div>
   {templateCursor&&<button type="button" className="secondary" disabled={busy} onClick={async()=>{setBusy(true);try{const d=await call('templates',{before:templateCursor});setTemplates(old=>[...old,...d.templates]);setTemplateCursor(d.next||null);}catch(e){setError(e.message);}finally{setBusy(false);}}}>Carregar outros modelos</button>}
   <details className="ti-check-storage" aria-label="Configuração das evidências"><summary><span><Camera size={18}/> Fotos privadas e armazenamento</span><span className="ti-check-storage-sub">Verificar <span aria-hidden="true">⌄</span></span></summary><div className="ti-check-storage-body"><p>Fotos privadas por 90 dias. Ocorrências abertas preservam a evidência. A rotina diária precisa estar habilitada no ambiente.</p><button type="button" className="secondary" disabled={busy} onClick={async()=>{setBusy(true);try{setConfiguration(await call('configuration'));}catch(e){setError(e.message);}finally{setBusy(false);}}}>Verificar armazenamento</button>{configuration&&<p role="status" className={configuration.ready?'ti-check-success':'ti-check-alert'}>{configuration.message}</p>}</div></details>
   </div>{modelEditor}</div>
  </>:<><TriamicciHistory title="Histórico e arquivados" records={history} defaultPeriod="all"
     getId={r=>r.id} getTitle={r=>r.model?.name||'Checklist'} getDate={r=>r.completedAt||r.updatedAt||(r.day?r.day+'T12:00:00-03:00':null)}
     getQuantity={progressLabel} getDescription={r=>r.progress.answered+' de '+r.progress.total+' itens · '+(r.day?.split('-').reverse().join('/')||'Data não informada')}
     getPerson={r=>r.actorName||r.responsibleName||r.completedByName}
     renderDetails={r=><div className="ti-check-history-details">
      {r.evidence?.length>0&&<ChecklistEvidence id={r.evidence[0]} compact call={call} label="Evidência anexada"/>}
      <button type="button" className="secondary" disabled={busy} onClick={()=>open(null,r)}>Ver conferência</button>
     </div>}
     empty="Nenhuma conferência anterior ou arquivada encontrada." loading={busy}/>{cursor&&<button type="button" className="secondary" disabled={busy} onClick={async()=>{setBusy(true);try{const d=await call('history',{before:cursor});setHistory(old=>[...old,...d.runs]);setCursor(d.next);}catch(e){setError(e.message);}finally{setBusy(false);}}}>Carregar anteriores</button>}</>}
  {confirmationSheet}
 </section>;
}
