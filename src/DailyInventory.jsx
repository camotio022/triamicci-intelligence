import PageHeading from './ui/PageHeading.jsx';
import {requestJson} from './api-client.js';
import {MANAGEMENT_ROLES} from '../server/permissions/v31-policy.js';
import {useUnitLive} from './useUnitLive.js';
import {useOperationDay} from './useOperationDay.js';
import {investigationReasons} from '../server/operations/investigation-rules.js';
import React,{useEffect,useRef,useState} from 'react';
import {Search,ClipboardCheck,AlertTriangle,CheckCircle2,Clock3,ChevronDown} from 'lucide-react';
import './daily-inventory-v4.css';
import {sessionAuth as auth} from './firebase.js';
import {useFeedback} from './FeedbackProvider.jsx';
import ConfirmSheet from './ConfirmSheet.jsx';
const fmt=n=>typeof n==='number'?n.toLocaleString('pt-BR',{maximumFractionDigits:3}):'—';
const date=x=>x?new Date(x).toLocaleString('pt-BR'):'—';
async function request(path,action,extra={},options={}){
 return requestJson(path,{action,...extra},{sessionMessage:'Faça login novamente.',formatError:data=>data.message||'Erro ao carregar inventário.',...options});
}
export default function DailyInventory({membership,onOpenHistory}){
 const {notify}=useFeedback();
 const [products,setProducts]=useState([]),[productId,setProductId]=useState('');
 const [result,setResult]=useState(null),[loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [todayCursor,setTodayCursor]=useState(null),[triage,setTriage]=useState('all'),[todayReload,setTodayReload]=useState(0);
 const todayGeneration=useRef(0),retryTodayFresh=useRef(false);
 const day=useOperationDay();
 const [loadedToday,setLoadedToday]=useState(null),[pendingToday,setTodayLoading]=useState(true),[todayCountError,setTodayCountError]=useState('');
 const sameDay=loadedToday?.day===day&&loadedToday.unitId===membership.unitId;
 const todayCounts=sameDay?loadedToday.products:[];
 const todayCountComplete=sameDay&&loadedToday.complete;
 const todayLoading=pendingToday||(!sameDay&&!todayCountError);
 const [closures,setClosures]=useState([]),[moreClosures,setMoreClosures]=useState(false),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [investigations,setInvestigations]=useState([]),[allocations,setAllocations]=useState([{reason:'unidentified',quantity:'',notes:''}]),[decisionNote,setDecisionNote]=useState('');
 const [revision,setRevision]=useState(null);
 const [reviewAction,setReviewAction]=useState(null),[rejectDraft,setRejectDraft]=useState(null);
 // Production writes that move stock also signal stock; planning-only changes do not.
 useUnitLive(membership.unitId,()=>setRevision(x=>(x??-1)+1),{domains:['stock','catalog']});
 const isManager=MANAGEMENT_ROLES.includes(membership.role);
 useEffect(()=>{
  if(revision===null)return;
  let active=true;todayGeneration.current++;setTodayLoading(true);setTodayCountError('');setTodayCursor(null);
  const options=retryTodayFresh.current?{cache:'reload'}:{};
  retryTodayFresh.current=false;
  request('/api/operations/stock','todayCounts',{},options).then(data=>{
   if(!active)return;
   // A response in flight at midnight can belong to the next day. Wait for the
   // local operational-day hook instead of displaying it as the previous day.
   const responseDay=data.day||day;
   setLoadedToday({day:responseDay,unitId:membership.unitId,products:data.products||[],complete:!!data.complete});
   setTodayCursor(data.nextCursor||null);
  }).catch(e=>{if(active)setTodayCountError(e.message)}).finally(()=>{if(active)setTodayLoading(false)});
  return()=>{active=false;todayGeneration.current++};
 },[membership.unitId,revision,day,todayReload]);
 const loadTodayMore=async()=>{
  if(busy||todayLoading||!sameDay||!todayCursor)return;
  const generation=todayGeneration.current;setBusy(true);
  try{
   const d=await request('/api/operations/stock','todayCounts',{before:todayCursor});
   if(generation!==todayGeneration.current)return;
   // A re-count can move a product behind the current cursor; replace its old row.
   setLoadedToday(a=>a?{...a,products:[...new Map([...a.products,...(d.products||[])].map(item=>[item.productId,item])).values()]}:a);
   setTodayCursor(d.nextCursor||null);setTodayCountError('');
  }catch(e){
   if(generation!==todayGeneration.current)return;
   if(e.code==='TODAY_COUNTS_CURSOR_STALE'){
    retryTodayFresh.current=true;setTodayCursor(null);setTodayReload(n=>n+1);return;
   }
   setTodayCountError(e.message);
  }finally{setBusy(false)}
 };
 const [closureFilter,setClosureFilter]=useState('pending');
 const refreshClosures=async()=>{if(!isManager)return;const d=await request('/api/operations/stock','closeList');setClosures(d.closures||[]);setMoreClosures(!!d.hasMore)};
 const loadMoreClosures=async()=>{if(busy||!moreClosures||!closures.length)return;setBusy(true);try{const d=await request('/api/operations/stock','closeList',{before:closures.at(-1).submittedAt});setClosures(old=>[...old,...(d.closures||[])]);setMoreClosures(!!d.hasMore)}catch(e){setError(e.message);notify(e.message,'error')}finally{setBusy(false)}};
 useEffect(()=>{if(revision===null)return;if(isManager)refreshClosures().catch(e=>setError(e.message))},[membership.role,revision]);
 const decide=async(action,id,pid,reason='')=>{setBusy(true);setNotice('');try{const d=await request('/api/operations/stock',action,{productId:pid,requestId:id,reason});setNotice(d.message);notify(d.message,'success');await refreshClosures();return true}catch(e){setError(e.message);notify(e.message,'error');return false}finally{setBusy(false)}};
 useEffect(()=>{
  if(revision===null)return;let active=true;
  request('/api/products/manage','list').then(d=>{if(active)setProducts((d.products||[]).filter(p=>p.status==='active'))})
   .catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[revision]);
 useEffect(()=>{setResult(null);setAllocations([{reason:'unidentified',quantity:'',notes:''}]);setDecisionNote('')},[productId]);
 useEffect(()=>{
  let active=true;setError('');
  if(!productId)return;
  if(!result)setLoading(true);
  request('/api/operations/stock','dailyReport',{productId})
   .then(d=>{if(active)setResult(d)})
   .catch(e=>{if(active)setError(e.message)})
   .finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[productId,revision]);
 useEffect(()=>{let active=true;setInvestigations([]);if(productId)request('/api/operations/stock','investigationGet',{productId}).then(d=>{if(active)setInvestigations(d.investigations||[])}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[productId,revision]);
 const saveInvestigation=async action=>{if(busy)return;setBusy(true);try{const old=investigations.find(x=>x.countId===result?.report?.currentCountId);const d=await request('/api/operations/stock',action,{productId,allocations:allocations.map(x=>({...x,quantity:Number(x.quantity)})),expectedVersion:old?.version||0,note:decisionNote});setNotice(d.message);setRevision(x=>x+1)}catch(e){setError(e.message)}finally{setBusy(false)}};
 const r=result?.report;
 const selectedClosures=closures.filter(x=>closureFilter==='all'||x.status===closureFilter);
 const pendingCount=closures.filter(x=>x.status==='pending').length;
 return <section className="receiving-page ti-inventory-v4">
  <PageHeading className="l2-stock-hero" eyebrow="CONSULTAS · TRIAMICCI" title="Inventário inteligente" description="Investigue diferenças entre contagens físicas e movimentações sem alterar o estoque." actions={onOpenHistory&&<button className="l2-quiet-button" type="button" onClick={onOpenHistory}>Ver Histórico</button>}/>
  <div className="l2-inventory-columns">
  <section className="receiving-card ti-inventory-v4-report" aria-labelledby="inventory-report-title">
   <div className="ti-v4-inventory-heading"><Search size={21} aria-hidden="true"/><div><h2 id="inventory-report-title" tabIndex={-1}>Investigar produto</h2><p>Consulte a apuração disponível para qualquer produto da unidade.</p></div></div>
   <label>Produto para investigar
    <select value={productId} onChange={e=>setProductId(e.target.value)}>
     <option value="">Selecione um produto</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
   </label>
   {!productId&&!loading&&<p className="ti-inventory-v4-empty">Selecione um produto para comparar suas últimas contagens. Os produtos contados hoje aparecem em Produtos contados hoje.</p>}
   {loading&&<p role="status">Calculando a partir das contagens registradas…</p>}
   {error&&<p role="alert">{error}</p>}
   {result&&!r&&<p role="status" className="ti-inventory-v4-empty">{result.reason==='NO_COUNT'?'Este produto ainda não possui contagem física.':result.reason==='LIMITED_HISTORY'?'Histórico extenso: apuração bloqueada para evitar resultados incompletos.':'Não foi possível calcular com segurança. Verifique as unidades e o histórico.'}</p>}
   {r&&<div className="ti-inventory-v4-result">
    <div className="ti-inventory-v4-result-head"><div><h3>{r.productName}</h3><p>Atual: {date(r.currentAt)} · Anterior: {date(r.previousAt)}</p></div>
     {r.status==='NO_PREVIOUS_COUNT'?<span className="ti-inventory-v4-status pending"><Clock3 size={14}/> Histórico insuficiente</span>:r.divergence?<span className="ti-inventory-v4-status pending"><AlertTriangle size={14}/> Investigar</span>:<span className="ti-inventory-v4-status approved"><CheckCircle2 size={14}/> Sem divergência identificada</span>}
    </div>
    <div className="ti-inventory-v4-metrics">
     <div><span>Contagem atual</span><strong>{fmt(r.available)} {r.unit}</strong></div>
     <div><span>Contagem anterior</span><strong>{fmt(r.previousTotal)} {r.unit}</strong></div>
     <div><span>Entradas no período</span><strong>{fmt(r.entriesTotal)} {r.unit}</strong></div>
    </div>
    {r.status==='NO_PREVIOUS_COUNT'?<p>Primeira contagem: ainda não é possível estimar a saída física.</p>:<>
     <div className="ti-inventory-v4-metrics"><div><span>Saída física estimada</span><strong>{fmt(r.estimatedPhysicalExit)} {r.unit}</strong></div><div><span>Saídas registradas</span><strong>{fmt(r.recordedOutflows)} {r.unit}</strong></div><div><span>Variação física</span><strong>{fmt(r.variation)} {r.unit}</strong></div></div>
     {r.divergence&&<p role="alert" className="ti-inventory-v4-divergence">Diferença a investigar: <strong>{fmt(r.divergence.quantity)} {r.unit}</strong>. {r.divergence.kind==='POSITIVE_ADJUSTMENT'?'Aumento físico sem explicação nos registros.':'Diferença entre saída estimada e baixas registradas.'}</p>}
    </>}
    <p className="receiving-notice">Apuração informativa. Não comprova venda, perda ou desperdício, nem gera baixa ou aprovação automática.</p>
    {r.divergence&&<details className="ti-inventory-investigation"><summary>Investigar e justificar diferença</summary>
     <p>Distribua parte ou toda a diferença entre motivos. São declarações para revisão; nenhum lançamento de estoque será criado.</p>
     {allocations.map((line,index)=><div className="stock-action-form" key={index}><label>Motivo<select value={line.reason} onChange={e=>setAllocations(a=>a.map((x,i)=>i===index?{...x,reason:e.target.value}:x))}>{Object.entries(investigationReasons).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>Quantidade ({r.unit})<input type="number" required min={r.unit==='un'?1:0.001} step={r.unit==='un'?1:0.001} value={line.quantity} onChange={e=>setAllocations(a=>a.map((x,i)=>i===index?{...x,quantity:e.target.value}:x))}/></label><label>Justificativa e referência da evidência<textarea minLength={8} maxLength={400} value={line.notes} onChange={e=>setAllocations(a=>a.map((x,i)=>i===index?{...x,notes:e.target.value}:x))}/></label><button type="button" disabled={allocations.length===1} onClick={()=>setAllocations(a=>a.filter((_,i)=>i!==index))}>Remover motivo</button></div>)}
     <div className="receiving-actions"><button type="button" disabled={busy||allocations.length>=20} onClick={()=>setAllocations(a=>[...a,{reason:'unidentified',quantity:'',notes:''}])}>Adicionar motivo</button><button type="button" disabled={busy} onClick={()=>saveInvestigation('investigationSave')}>Salvar investigação</button></div>
     {investigations.map(item=><article key={item.id}><strong>{item.status==='approved'?'Aprovada':item.status==='rejected'?'Recusada':'Aguardando revisão'}</strong><p>{date(item.at)} · Saldo a explicar: {fmt(item.remaining)} {item.report?.unit}</p>{item.allocations.map((a,i)=><p key={i}>{investigationReasons[a.reason]} · {fmt(a.quantity)} {item.report?.unit} · {a.notes}</p>)}{item.versions?.length>0&&<details><summary>Revisões registradas · últimas {item.versions.length}</summary>{item.versions.map(v=><section key={v.version}><strong>v{v.version} · {date(v.at)}</strong>{v.allocations.map((a,i)=><p key={i}>{investigationReasons[a.reason]} · {fmt(a.quantity)} {v.report?.unit} · {a.notes}</p>)}</section>)}</details>}{isManager&&item.status==='pending'&&item.actorUid!==auth.currentUser?.uid&&item.countId===r.currentCountId&&<><label>Justificativa da decisão<textarea minLength={8} maxLength={400} value={decisionNote} onChange={e=>setDecisionNote(e.target.value)}/></label><div className="receiving-actions"><button type="button" disabled={busy||decisionNote.trim().length<8} onClick={()=>saveInvestigation('investigationApprove')}>Aprovar investigação</button><button type="button" disabled={busy||decisionNote.trim().length<8} onClick={()=>saveInvestigation('investigationReject')}>Recusar investigação</button></div></>}</article>)}
    </details>}
    {r.currentCountId&&<button type="button" disabled={busy} onClick={()=>decide('closeSubmit',r.currentCountId,productId)}>Solicitar fechamento desta contagem</button>}
   </div>}
  </section>
  <div className="l2-inventory-review">
  {isManager&&<section className="receiving-card ti-inventory-v4-summary" aria-labelledby="inventory-pending-title">
   <div className="ti-v4-inventory-heading"><ClipboardCheck size={21} aria-hidden="true"/><div><h2 id="inventory-pending-title">Fechamentos para conferência</h2><p>Registros submetidos à análise gerencial.</p></div><span className={pendingCount?'ti-inventory-v4-count pending':'ti-inventory-v4-count'}>{pendingCount} pendente(s)</span></div>
   <div className="ti-inventory-v4-filters" role="group" aria-label="Filtrar fechamentos">
    {[['pending','Pendentes'],['approved','Aprovados'],['rejected','Recusados'],['all','Todos']].map(([id,title])=><button key={id} type="button" className={closureFilter===id?'active':''} aria-pressed={closureFilter===id} onClick={()=>setClosureFilter(id)}>{title}</button>)}
   </div>
   {!selectedClosures.length?<p className="ti-inventory-v4-empty">Nenhum fechamento nesta situação.</p>:
    <div className="ti-inventory-v4-closure-list">{selectedClosures.map(x=><article key={x.id} className="ti-inventory-v4-closure">
     <div className="ti-inventory-v4-closure-main"><div><strong>{x.productName}</strong><span>{x.day} · {fmt(x.countedTotal)} {x.unit}</span></div><span className={'ti-inventory-v4-status '+(x.status==='pending'?'pending':x.status==='approved'?'approved':'rejected')}>{x.status==='pending'?'Pendente':x.status==='approved'?'Aprovado':'Recusado'}</span></div>
     <details><summary>Detalhes e ações <ChevronDown size={16} aria-hidden="true"/></summary><p>Solicitado em {date(x.submittedAt)}</p><p>O fechamento será auditado. Confira o produto e o responsável antes de decidir.</p>
      {x.status==='pending'&&<><div className="receiving-actions"><button disabled={busy} type="button" onClick={()=>setReviewAction({action:'closeApprove',id:x.countId,pid:x.productId})}>Aprovar fechamento</button><button disabled={busy} type="button" aria-expanded={rejectDraft?.id===x.countId} onClick={()=>setRejectDraft(v=>v?.id===x.countId?null:{id:x.countId,pid:x.productId,reason:''})}>Recusar</button></div>{rejectDraft?.id===x.countId&&<div className="ti-inventory-reject"><label>Justificativa da recusa<textarea rows={3} maxLength={400} value={rejectDraft.reason} onChange={e=>setRejectDraft(v=>({...v,reason:e.target.value}))} placeholder="Descreva a razão para recusar este fechamento"/></label><div className="ti-inventory-reject-actions"><button type="button" disabled={busy} onClick={()=>setRejectDraft(null)}>Cancelar</button><button type="button" disabled={busy||rejectDraft.reason.trim().length<8} onClick={()=>setReviewAction({action:'closeReject',id:x.countId,pid:x.productId,reason:rejectDraft.reason.trim()})}>Revisar recusa</button></div></div>}</>}
     </details>
    </article>)}</div>}
   {moreClosures&&<button type="button" className="ti-inventory-v4-more" disabled={busy} onClick={loadMoreClosures}>Carregar fechamentos anteriores</button>}
  </section>}
  <ConfirmSheet open={!!reviewAction} title={reviewAction?.action==='closeApprove'?'Aprovar fechamento':'Recusar fechamento'} description={reviewAction?.action==='closeApprove'?'Aprovar o fechamento selecionado? A decisão ficará registrada na auditoria.':'Confirmar a recusa com a justificativa informada? Esta decisão ficará registrada.'} confirmLabel={reviewAction?.action==='closeApprove'?'Aprovar fechamento':'Confirmar recusa'} tone={reviewAction?.action==='closeReject'?'danger':'primary'} busy={busy} onCancel={()=>setReviewAction(null)} onConfirm={async()=>{if(!reviewAction||busy)return;const action=reviewAction;const ok=await decide(action.action,action.id,action.pid,action.reason||'');if(ok){setReviewAction(null);setRejectDraft(null)}}}/>
  <section className="receiving-card ti-v4-inventory-today"><h2>Produtos contados hoje</h2><div className="ti-stock-filters">{[['all','Todos'],['investigate','Investigar'],['history','Histórico insuficiente'],['clear','Sem divergência'],['unavailable','Indisponível']].map(([key,label])=><button type="button" key={key} aria-pressed={triage===key} onClick={()=>setTriage(key)}>{label} · {todayCounts.filter(p=>key==='all'||p.state===key).length}</button>)}</div><p>Toque em um item para investigar as últimas contagens e movimentações. Os totais dos filtros referem-se aos produtos carregados.</p>{todayCountError&&<p role="alert">{todayCountError}</p>}{todayLoading&&<p role="status">Carregando contagens de hoje…</p>}{!todayLoading&&!todayCountComplete&&!todayCountError&&<p role="status">Não foi possível concluir a consulta. Atualize antes de avaliar os resultados.</p>}{!todayCounts.length?(!todayLoading&&todayCountComplete&&!todayCountError&&!todayCursor&&<p className="ti-inventory-v4-empty">Nenhuma contagem de hoje foi encontrada nesta consulta.</p>):<div className="ti-v4-today-list">{todayCounts.filter(p=>triage==='all'||p.state===triage).sort((a,b)=>({investigate:0,unavailable:1,history:2,clear:3}[a.state]??4)-({investigate:0,unavailable:1,history:2,clear:3}[b.state]??4)).map(p=><button type="button" key={p.productId} aria-pressed={productId===p.productId} onClick={()=>{setProductId(p.productId);document.getElementById('inventory-report-title')?.focus()}}><strong>{p.name}</strong><span>{({investigate:'Investigar',history:'Histórico insuficiente',clear:'Sem divergência identificada',unavailable:'Apuração indisponível'})[p.state]||'Consultar apuração'} · {date(p.at)}</span></button>)}</div>}{sameDay&&todayCursor&&<button type="button" disabled={busy||todayLoading} onClick={loadTodayMore}>Carregar mais produtos de hoje</button>}</section>
  </div></div>
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
