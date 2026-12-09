import {loadProductionWorkspace} from './catalog-reference-client.js';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ArrowLeft,CheckCircle2,ChefHat,Plus} from 'lucide-react';
import {requestJson} from './api-client.js';
import {useUnitLive} from './useUnitLive.js';
import {useFeedback} from './FeedbackProvider.jsx';
import {useHeaderBack} from './useHeaderBack.js';
import LiveStatus from './LiveStatus.jsx';
import PageHeading from './ui/PageHeading.jsx';
import PreparationSetup from './PreparationSetup.jsx';
import TriamicciHistory from './TriamicciHistory.jsx';
import ProductionPhotoImport from './ProductionPhotoImport.jsx';
import useAppConfirmation from './useAppConfirmation.jsx';
import {MANAGEMENT_ROLES} from '../server/permissions/v31-policy.js';
import {productionTaskDayLabel,productionTaskState,retainRunForQueue} from '../server/production/rolling.js';
import './production-48.css';
const call=(path,action,payload={})=>requestJson(path,{action,...payload},{sessionMessage:'Faça login.',formatError:d=>d.message||'Não foi possível continuar.'});
const api=(action,data)=>call('/api/production/manage',action,data);
const place={reserva:'Reserva',giro:'Giro · geladeiras da montagem'};
const format=x=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3}).format(x);
const clock=s=>s?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(s)):'Sem prazo definido';
const types={portion:'Porcionamento',transform:'Transformação',recipe:'Receita'};
const states={pending:'A fazer',partial:'Parcial',completed:'Feita',overdue:'Vencida',cancelled:'Encerrada'};
const id=()=>crypto.randomUUID();
const q=x=>x===''?null:Number(x);
const isPortion=r=>r.stockEffect==='portion_same_product';
const listOutputs=r=>isPortion(r)?[r.preparationConfig.sourceProductId]:[r.outputProductId,...(r.preparationConfig.extraOutputProductIds||[])];
const yes=x=>Number.isFinite(Number(x))&&Number(x)>0;
const Card=({children,className=''})=><section className={'p48-card '+className}>{children}</section>;
const Button=({children,onClick,primary=false,disabled=false,type='button'})=><button type={type} onClick={onClick} disabled={disabled} className={'p48-btn'+(primary?' p48-primary':'')}>{children}</button>;
const Pill=({children,tone=''})=><span className={'p48-pill '+tone}>{children}</span>;
const Num=({value,onChange,whole=false,label})=><label>{label}<input type="number" min="0" max="100000" step={whole?1:.001} inputMode={whole?'numeric':'decimal'} value={value} onChange={e=>onChange(e.target.value)} /></label>;
function TaskCard({t,run,adjust,plan}) {
 const status=productionTaskState({...t,dueAt:t.dueAt,createdAt:t.createdAt});
 const goals=t.goals||[t.plannedQuantity],actuals=t.actuals||[t.completedQuantity||0],open=t.status==='pending'||t.status==='partial';
 const planned=productionTaskDayLabel(t);
 return <article className="p48-row"><div><strong>{t.recipeName}</strong><small>{planned?planned+' · ':''}{goals.map((g,i)=>g===null?null:<span key={i}>{i?' · ':''}{format(actuals[i]||0)} de {format(g)}{goals.length>1?` (resultado ${i+1})`:''}</span>)}{goals.some(x=>x!==null)?' · ':''}{status==='overdue'?'Venceu':'Prazo'}: {clock(t.dueAt)}</small></div>
 <div className="p48-actions"><Pill tone={t.stockPending||status==='overdue'?'warn':status==='completed'?'good':''}>{(states[status]||states[t.status])+(t.stockPending?' · saldo a conferir':'')}</Pill>{open&&run&&<Button onClick={run}>{status==='partial'?'Continuar':'Registrar'}</Button>}{open&&plan&&<details><summary>Prazo</summary><div className="p48-actions"><Button onClick={()=>adjust('renew')}>Renovar 48 h</Button><Button onClick={()=>adjust('close')}>Encerrar restante</Button></div></details>}</div></article>;
}
function RunRow({r,open}){
 const pending=r.status==='awaiting_stock';
 return <article className="p48-row"><div><strong>{r.recipeName}</strong><small>{r.actorName||'Equipe'} · {clock(r.at)}{r.taskId?' · tarefa':' · por iniciativa'}</small></div><div className="p48-actions"><Pill tone={pending?'warn':'good'}>{pending?'Feito · saldo a conferir':'Feito'}</Pill><Button onClick={()=>open(r)}>Ver registro</Button></div></article>;
}
function Origins({rows,m,set,recipe,grouping=true}){
 const p=id=>m?.products.find(x=>x.productId===id);
 const receipts=id=>m?.receipts.filter(x=>x.productId===id)||[];
 const update=(i,patch)=>set(rows.map((x,j)=>i===j?{...x,...patch}:x));
 return <div className="p48-stack">{rows.map((row,i)=>{
  const product=p(row.productId),opts=recipe?.lines?.find(x=>x.productId===row.original)?.substitutes||[];
  const lot=product?.lots?.find(x=>x.id===row.lotId);
  return <div key={i} className="p48-origin">
   <div className="p48-row"><div><strong>{product?.name||'Insumo'}</strong><small>{row.kind==='unknown'?'Origem a conferir':row.kind==='receipt'?'Chegou agora':place[row.area]}{lot?' · lote '+lot.lot:''}</small></div><Button onClick={()=>update(i,{expanded:!row.expanded})}>{row.expanded?'Ocultar':'Trocar origem'}</Button></div>
   {row.expanded&&<div className="p48-formgrid">{opts.length>0&&<label>Insumo usado<select value={row.productId} onChange={e=>update(i,{productId:e.target.value,lotId:null,receiptId:null})}>{[row.original,...opts].map(v=><option key={v} value={v}>{p(v)?.name||v}</option>)}</select></label>}
   <label>Origem<select value={row.kind} onChange={e=>update(i,{kind:e.target.value,lotId:null,receiptId:null})}><option value="stock">Tirei do estoque</option><option value="receipt">Chegou agora</option><option value="unknown">Origem ainda não identificada</option></select></label>
   {row.kind==='stock'&&<><label>Local<select value={row.area} onChange={e=>update(i,{area:e.target.value,lotId:null})}>{Object.entries(place).map(([x,y])=><option key={x} value={x}>{y}</option>)}</select></label>{product?.tracked&&<label>Lote<select value={row.lotId||''} onChange={e=>update(i,{lotId:e.target.value||null})}><option value="">Sugerir pela validade</option>{(product.lots||[]).filter(l=>l[row.area]>0).map(l=><option key={l.id} value={l.id}>{l.lot} · {format(l[row.area])} {product.unit} · {l.expiryDate}</option>)}</select></label>}</>}
   {row.kind==='receipt'&&<label>Entrega<select required value={row.receiptId||''} onChange={e=>update(i,{receiptId:e.target.value||null})}><option value="">Selecionar entrega</option>{receipts(row.productId).map(d=><option key={d.id} value={d.id}>{d.lot||'Sem lote'} · {format(d.quantity)} {product?.unit} · {d.status==='approved'?'Confirmada':'A confirmar'}</option>)}</select></label>}</div>}
   {!!row.measure&&<Num label={'Quantidade retirada ('+(product?.unit||'')+')'} value={row.quantity??''} onChange={v=>update(i,{quantity:v})} whole={product?.unit==='un'}/>}
   {grouping&&row.measure&&<div className="p48-actions"><Button onClick={()=>set([...rows.slice(0,i+1),{...row,quantity:'',lotId:null,receiptId:null,expanded:true},...rows.slice(i+1)])}>Dividir origem</Button>{rows.some((x,j)=>j!==i&&x.original===row.original)&&<Button onClick={()=>set(rows.filter((_,j)=>i!==j))}>Remover origem</Button>}</div>}
  </div>;
 })}</div>;
}
const catalogScreens=new Set(['plan','photo','run','library','edit']);
export default function Production48({membership,registerBack,initialTaskId,onLegacy}){
 const unit=membership.unitId,gestao=MANAGEMENT_ROLES.includes(membership.role),cook=membership.role==='cook';
 const [data,setData]=useState({tasks:[],runs:[],pending:[],canRecord:false}),[catalog,setCatalog]=useState({recipes:[],products:[],reviewRecipes:[]}),[history,setHistory]=useState([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[queueError,setQueueError]=useState(''),[busy,setBusy]=useState(false),[screen,setScreen]=useState('queue'),[filter,setFilter]=useState('all');
 const [recipeId,setRecipeId]=useState(''),[target,setTarget]=useState(''),[src,setSrc]=useState([]),[out,setOut]=useState([]),[details,setDetails]=useState(null);
 const [originData,setOriginData]=useState(null),[setup,setSetup]=useState(null),[setupDirty,setSetupDirty]=useState(false),[plan,setPlan]=useState([{recipeId:'',goals:[]}]),[notes,setNotes]=useState(''),[batches,setBatches]=useState('1'),[voidReason,setVoidReason]=useState('');
 const snapshot=useRef({revision:0,value:null,pending:null,loadedAt:0}),cursor=useRef(null),resolved=useRef(false);
 const request=useRef(null), sourceSeq=useRef(0), opened=useRef(null), locking=useRef(false);
 const {notify}=useFeedback(),{askConfirmation,confirmationSheet}=useAppConfirmation();
 const update=useCallback(async()=>{
  try{
   const d=await api('opsList',{detectWorkflow:true});
   if(!resolved.current&&(d.workflow===null||d.workflow===undefined&&typeof d.canReview!=='boolean')&&onLegacy){onLegacy();return true;}
   if(!Array.isArray(d.tasks)||!Array.isArray(d.runs)||!Array.isArray(d.pending))throw Error('A fila não retornou os dados esperados.');
   resolved.current=true;setData(d);setQueueError('');return true;
  }catch(e){setQueueError(e.message);return false;}finally{setLoading(false);}
 },[unit,onLegacy]);
 const loadCatalog=async()=>{
  const s=snapshot.current;
  if(s.value&&Date.now()-s.loadedAt<5*60*1000)return s.value;
  const rev=s.revision;
  let p=s.pending;
  if(!p||p.rev!==rev){p={rev,result:loadProductionWorkspace((action,body)=>api(action,{...body,omitRuns:true}))};s.pending=p;}
  try{
   const c=await p.result;
   if(s.revision!==rev)return loadCatalog();
   const current={...c,recipes:c.recipes||[],products:c.products||[],reviewRecipes:c.reviewRecipes||[]};
   s.value=current;s.loadedAt=Date.now();cursor.current=c.cursor;setCatalog(current);return current;
  }finally{if(s.pending===p)s.pending=null;}
 };
 const invalidateCatalog=()=>{const s=snapshot.current;const prior=s.value;s.value=null;s.revision++;return prior;};
 const refreshCatalog=async()=>{try{await loadCatalog();return true;}catch(e){setError(e.message);return false;}};
 const loadHistory=async()=>{const result=await api('productionHistory');setHistory(result.runs||[]);};
 const reloadRecipes=async()=>{
  const prior=invalidateCatalog(),rev=snapshot.current.revision;
  if(!prior)return refreshCatalog();
  try{
   const next=await api('recipeSnapshot',cursor.current?{since:cursor.current}:{});
   if(rev!==snapshot.current.revision||snapshot.current.value)return true;
   cursor.current=next.cursor;
   const current=prior;
   const merged=(()=>{
    if(next.unchanged)return current;
    if(!next.delta)return {...current,...next};
    if(!next.changedId)return current;
    const patch=(old,list)=>[...old.filter(r=>r.id!==next.changedId),...list].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
    return {...current,recipes:patch(current.recipes,next.recipes),blockedRecipes:patch(current.blockedRecipes||[],next.blockedRecipes),
     ...(next.reviewRecipes?{reviewRecipes:patch(current.reviewRecipes||[],next.reviewRecipes)}:{})};
   })();
   snapshot.current.value=merged;setCatalog(merged);
   return true;
  }catch(e){setError(e.message);return false;}
 };
 const live=useUnitLive(unit,(initial,domains)=>{
  const active=catalogScreens.has(screen),queue=initial||!domains||domains.includes('production');
  if(initial)return update();
  let recipes=true;
  if(!domains||domains.includes('catalog')){invalidateCatalog();if(active)recipes=refreshCatalog();}
  else if(domains.includes('preparations')){if(active)recipes=reloadRecipes();else invalidateCatalog();}
  const recordHistory=queue&&screen==='history'?loadHistory().then(()=>true).catch(e=>{setError(e.message);return false;}):true;
  return Promise.all([recipes,queue?update():true,recordHistory]);
 },{domains:['stock','catalog','production','preparations']});
 const applySaved=async saved=>{
  if(!saved){invalidateCatalog();return refreshCatalog();}
  const fresh=saved.recipe||saved.draft;
  if(!fresh){invalidateCatalog();return refreshCatalog();}
  const put=(a,x)=>[...a.filter(d=>d.id!==x.id),x].sort((l,r)=>l.name.localeCompare(r.name,'pt-BR'));
  const current=snapshot.current.value;
  if(!current)return refreshCatalog();
  const merged=(()=>{
   const old=current.reviewRecipes?.find(x=>x.id===fresh.id);
   if((old?.draftVersion||0)>(fresh.draftVersion||0))return current;
   if(saved.draft)return old?{...current,reviewRecipes:put(current.reviewRecipes,{...old,configurationDraft:fresh.configuration,draftVersion:fresh.draftVersion})}:current;
   const {configurationDraft,draftVersion,...active}=fresh;
   const recipes=fresh.available&&fresh.preparationConfig?put(current.recipes,active):current.recipes.filter(r=>r.id!==fresh.id);
   return {...current,recipes,reviewRecipes:put(current.reviewRecipes||[],fresh)};
  })();
  snapshot.current.value=merged;setCatalog(merged);
  return true;
 };
 const lookup=p=>originData?.products.find(x=>x.productId===p)||catalog.products.find(x=>x.id===p);
 const productName=p=>lookup(p)?.name||'Produto do catálogo';
 const taskKey=t=>[t.day||'',t.id].join(':');
 const tasks=data.tasks.map(t=>({...t,key:taskKey(t),displayState:productionTaskState(t)}));
 const activeTasks=tasks.filter(t=>t.status==='pending'||t.status==='partial');
 const r=catalog.recipes.find(x=>x.id===recipeId);
 const matches=activeTasks.filter(t=>t.recipeId===recipeId);
 const prepared=p=>({quantity:'',productId:p,lot:'',expiryDate:''});
 const close=async()=>{
  if(busy)return;
  if(setupDirty&&!await askConfirmation('Descartar as mudanças não salvas na ficha?'))return;
  sourceSeq.current++;setSetupDirty(false);setError('');setRecipeId('');setTarget('');setSetup(null);setScreen('queue');
 };
 useHeaderBack(registerBack,screen!=='queue'?'Central de produção':null,close,busy);
 const loadSources=async rid=>{
  const seq=++sourceSeq.current;
  setOriginData(null);
  if(!rid)return;
  try{const v=await api('opsOrigins',{recipeId:rid});if(seq===sourceSeq.current)setOriginData(v);}
  catch(e){if(seq===sourceSeq.current)setError(e.message);}
 };
 function selectRecipe(rid,t=null,current=catalog){
  const rec=current.recipes.find(x=>x.id===rid);setError('');request.current=null;setDetails(null);setNotes('');setBatches('1');setRecipeId(rid);setTarget(t?.key||'');
  setOut(rec?listOutputs(rec).map(prepared):[]);
  setSrc(rec?(isPortion(rec)?[{original:rec.preparationConfig.sourceProductId,productId:rec.preparationConfig.sourceProductId,area:rec.preparationConfig.location,kind:'stock',quantity:''}]:
   rec.lines.map(l=>({original:l.productId,productId:l.productId,area:l.location||'reserva',kind:'stock',quantity:rec.preparationConfig.type==='recipe'?String(l.quantity):'',measure:true}))):[]);
  void loadSources(rid);
 }
 const begin=t=>guarded(async()=>{
  const c=await loadCatalog();
  if(t&&!c.recipes.some(x=>x.id===t.recipeId))throw Error('A ficha desta tarefa não está disponível para registro.');
  setScreen('run');selectRecipe(t?.recipeId||'',t,c);
 });
 useEffect(()=>{if(initialTaskId&&opened.current!==initialTaskId&&!locking.current){const t=activeTasks.find(t=>t.id===initialTaskId);if(t){opened.current=initialTaskId;void begin(t);}}},[initialTaskId,data]);
 const openDetails=run=>{
  setDetails(run);setVoidReason('');setError('');setScreen('detail');setSrc((run.requestedItems||[]).map(x=>({...x,original:x.lineProductId||x.productId,measure:x.quantity===null,expanded:true})));
  if(run.workflow===48&&run.status==='awaiting_stock'&&gestao)void loadSources(run.recipeId);
 };
 const guarded=async fn=>{
  if(locking.current)return;
  locking.current=true;setBusy(true);setError('');
  try{await fn();}catch(e){setError(e.message);}finally{locking.current=false;setBusy(false);}
 };
 const makeInputs=()=>src.map(x=>{
  const tracked=originData?.products.find(p=>p.productId===x.productId);
  const suggested=x.kind==='stock'&&r&&isPortion(r)&&tracked?.tracked?
   [...tracked.lots].filter(l=>l[x.area]>=Number(out[0]?.quantity||0)*r.portionSize).sort((a,b)=>a.expiryDate.localeCompare(b.expiryDate))[0]?.id:null;
  return {productId:x.productId,lineProductId:x.original,kind:x.kind,quantity:q(x.quantity??''),area:x.area,lotId:x.lotId||suggested||null,receiptId:x.receiptId||null};
 });
 const post=async(e)=>{
  e.preventDefault();if(!r||!originData||locking.current)return;
  const t=activeTasks.find(t=>t.key===target);
  if(!out.some(x=>yes(x.quantity))){setError('Informe ao menos um resultado positivo.');return;}
  if(!await askConfirmation('Registrar o que ficou pronto? Se saldo ou origem não bater, o preparo fica feito e a baixa fica a conferir.'))return;
  guarded(async()=>{
   const items=makeInputs(),results=out.map(x=>({...x,quantity:Number(x.quantity||0)}));
   const payload={recipeId,taskId:t?.id||null,taskDay:t?.day||null,items,results,notes,allowPending:true};
   const fingerprint=JSON.stringify(payload);
   if(request.current?.fingerprint!==fingerprint)request.current={fingerprint,key:id()};
   const result=await api('opsRecord',{key:request.current.key,...payload});request.current=null;
   setScreen('queue');notify(result.message,'success');await update();
  });
 };
 const heading=(title,description,actions)=><PageHeading title={title} description={description} eyebrow={'OPERAÇÃO · UNIDADE '+unit.toUpperCase()} actions={actions}/>;
 const go=p=>{if(!busy){setSetupDirty(false);setError('');setScreen(p);}};
 const openView=p=>p==='library'||p==='plan'?guarded(async()=>{await loadCatalog();setScreen(p);}):p==='history'?guarded(async()=>{await loadHistory();setScreen(p);}):go(p);
 const tab=(label,page)=><button aria-current={screen===page?'page':undefined} onClick={()=>openView(page)} disabled={busy}>{label}</button>;
 const setPlanBatches=(i,r,val)=>setPlan(rows=>rows.map((x,j)=>i!==j?x:{...x,batches:val,goals:yes(val)&&yes(r.yieldQuantity)?[String(Math.round(Number(val)*r.yieldQuantity*1000)/1000)]:x.goals}));
 const changeGoal=(i,j,val)=>setPlan(rows=>rows.map((x,a)=>a===i?{...x,goals:x.goals.map((b,k)=>k===j?val:b)}:x));
 const submitPlan=e=>{
  e.preventDefault();
  guarded(async()=>{const entries=plan.map(x=>({recipeId:x.recipeId,goals:x.goals.map(q),plannedBatches:q(x.batches??'')})), fingerprint=JSON.stringify(entries);
  if(request.current?.fingerprint!==fingerprint)request.current={fingerprint,key:id()};
  const x=await api('opsPlan',{key:request.current.key,entries});request.current=null;setScreen('queue');notify(x.message,'success');await update();});
 };
 const renew=async(t,mode)=>{
  if(!await askConfirmation(mode==='renew'?'Renovar o prazo desta tarefa por 48 horas?':'Encerrar a parte restante? O histórico será preservado.'))return;
  guarded(async()=>{await api('opsTask',{id:t.id,day:t.day,mode});await update();});
 };
 const posted=tasks.filter(t=>t.status==='completed');
 const initiative=data.runs.filter(x=>x.workflow===48&&retainRunForQueue(x));
 const display=tasks.filter(t=>filter==='all'||t.displayState===filter);
 const review=(gestao?catalog.reviewRecipes:catalog.recipes).filter(x=>!x.archivedAt);
 const switchBatches=v=>{
  setBatches(v);if(!yes(v))return;
  setSrc(r.lines.map(l=>({original:l.productId,productId:l.productId,kind:'stock',area:l.location||'reserva',quantity:String(Math.round(l.quantity*Number(v)*1000)/1000),measure:true})));
 };
 return <section className="production-page p48" aria-label="Produção da cozinha">
 {confirmationSheet}
 {error&&<div className="p48-notice warn" role="alert">{error}</div>}
 {screen==='queue'&&<>{heading('Produção da cozinha','Veja o que falta e o que a equipe já fez nas próximas 48 horas.',<div className="p48-actions">{cook&&<Button disabled={busy||!resolved.current} onClick={()=>{request.current=null;setPlan([{recipeId:'',goals:[]}]);openView('plan');}}><Plus size={16}/>Planejar</Button>}{data.canRecord&&<Button disabled={busy} primary onClick={()=>begin(null)}><ChefHat size={17}/>Já fiz</Button>}</div>)}
 <nav className="p48-tabs" aria-label="Seções da produção">{tab('Produção','queue')}{tab('Preparações','library')}{tab('Histórico','history')}</nav>
 <LiveStatus state={live}/>{loading&&<p role="status">Carregando produção…</p>}{busy&&<p role="status">Aguarde, consultando produção…</p>}
 {queueError&&<div className="p48-notice warn" role="alert">{queueError} <Button disabled={loading} onClick={()=>{setLoading(true);void update();}}>Tentar novamente</Button></div>}
 {resolved.current&&<>
 {data.limited&&<p className="p48-notice warn">Há mais registros que o limite desta consulta. O histórico permanece disponível.</p>}
 <div className="p48-metrics">{[['A fazer',tasks.filter(t=>['pending','overdue'].includes(t.displayState)).length],['Parcial',tasks.filter(t=>t.displayState==='partial').length],['Feitas',posted.length+initiative.length]].map(([l,n])=><Card key={l}><b>{n}</b><small>{l}</small></Card>)}</div>
 <div className="p48-grid"><Card><h2>Fila de produção</h2><div className="p48-actions p48-filters">{[['all','Tudo'],['pending','A fazer'],['partial','Parcial'],['completed','Feito'],['overdue','Vencidas']].map(([v,l])=><button key={v} aria-pressed={v===filter} onClick={()=>setFilter(v)}>{l}</button>)}</div>
 {display.length?display.map(t=><TaskCard key={t.key} t={t} run={data.canRecord?()=>begin(t):null} plan={cook} adjust={mode=>renew(t,mode)}/>):<p className="p48-empty">Nenhuma tarefa neste filtro.</p>}</Card>
 <div className="p48-stack"><Card><h2>Feito por iniciativa</h2>{initiative.length?initiative.map(x=><RunRow key={x.id} r={x} open={openDetails}/>):<p className="p48-empty">Registros sem tarefa aparecem aqui.</p>}</Card>
 <Card><h2>Conferência de saldo</h2><p>{data.pending.length} pendência(s) de estoque.</p><Button onClick={()=>go('pending')}>Ver pendências</Button></Card></div></div></>}
 </>}
 {screen==='plan'&&<>{heading('Planejar preparação','Monte a lista de 48 horas. Planejar não dá baixa nos insumos.',<Button onClick={close}><ArrowLeft size={16}/>Voltar</Button>)}
 <form onSubmit={submitPlan} className="p48-stack"><Card><h2>Itens da lista</h2>
 {plan.map((row,i)=>{const rec=catalog.recipes.find(x=>x.id===row.recipeId);return <div className="p48-origin" key={i}><label>Preparação {i+1}<select required value={row.recipeId} onChange={e=>{const item=catalog.recipes.find(y=>y.id===e.target.value);setPlan(all=>all.map((x,j)=>j!==i?x:{recipeId:item?.id||'',goals:item?listOutputs(item).map(()=>''):[]}));}}><option value="">Escolher preparação</option>{catalog.recipes.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 {rec?.preparationConfig.type==='recipe'&&<><Num label="Lotes planejados (opcional)" value={row.batches||''} onChange={v=>setPlanBatches(i,rec,v)}/>{yes(row.batches)&&<p>Previsão: {rec.lines.map(l=>format(Number(row.batches)*l.quantity)+' '+(lookup(l.productId)?.physicalUnit||lookup(l.productId)?.unit||'')+' de '+productName(l.productId)).join(' · ')}. Sem baixa.</p>}</>}
 {rec&&<div className="p48-formgrid">{listOutputs(rec).map((p,j)=><Num key={p} value={row.goals[j]} onChange={v=>changeGoal(i,j,v)} label={isPortion(rec)?'Meta de porções (opcional)':'Meta: '+productName(p)+' (opcional)'}/>)}</div>}
 {i>0&&<Button onClick={()=>setPlan(all=>all.filter((_,j)=>i!==j))}>Remover item</Button>}</div>;})}
 <Button disabled={plan.length>=12} onClick={()=>setPlan(p=>[...p,{recipeId:'',goals:[]}])}><Plus size={15}/>Adicionar item</Button></Card><div className="p48-actions"><Button type="submit" primary disabled={busy}>Salvar lista de 48 horas</Button><Button onClick={()=>go('photo')} disabled={busy}>Importar por foto</Button></div></form></>}
 {screen==='photo'&&<>{heading('Importar planejamento por foto','Revise as sugestões antes de salvar.',<Button onClick={()=>go('plan')}>Voltar ao planejamento</Button>)}<ProductionPhotoImport onRecognize={(image,signal)=>requestJson('/api/production/manage',{action:'photoRecognize',image},{signal})} planningLabel="central de 48 horas" doneLabel="Voltar à central" recipes={catalog.recipes.filter(r=>listOutputs(r).length===1)} call={call} onImport={async({requestId,items})=>{const z=await api('opsPlan',{key:requestId,entries:items.map(x=>({recipeId:x.recipeId,goals:[x.plannedQuantity??null]}))});await update();return z;}} onClose={()=>go('plan')}/></>}
 {screen==='run'&&<>{heading('Já fiz','Registre o rendimento sem precisar criar tarefa antes.',<Button onClick={close}><ArrowLeft size={16}/>Voltar</Button>)}
 <form onSubmit={post} className="p48-stack"><Card><label>Preparação<select required value={recipeId} onChange={e=>selectRecipe(e.target.value)}><option value="">Selecionar preparação</option>{catalog.recipes.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></Card>
 {r&&<><div className="p48-grid"><div className="p48-stack"><Card><h2>Quanto ficou pronto?</h2>
 {r.preparationConfig.type==='recipe'&&<Num label="Receitas feitas (preenche as quantidades sugeridas)" value={batches} onChange={switchBatches}/>}
 <div className="p48-formgrid">{out.map((row,i)=>{
  const p=lookup(row.productId),un=isPortion(r)?'porções':p?.unit;
  const set=patch=>setOut(all=>all.map((x,j)=>i===j?{...x,...patch}:x));
  return <div key={row.productId} className="p48-stack"><Num whole={un==='un'||un==='porções'} label={isPortion(r)?'Porções feitas':productName(row.productId)+' ('+(un||'')+')'} value={row.quantity} onChange={v=>set({quantity:v})}/>
  {!isPortion(r)&&p?.tracked&&yes(row.quantity)&&<><label>Lote do resultado<input value={row.lot} maxLength={80} onChange={e=>set({lot:e.target.value})}/></label><label>Validade<input type="date" value={row.expiryDate} onChange={e=>set({expiryDate:e.target.value})}/></label></>}</div>;
 })}</div>{r.method&&<details><summary>Modo de preparo</summary><p>{r.method}</p></details>}</Card>
 {!!matches.length&&<Card><label>Contar em uma tarefa existente<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Não, registrar por iniciativa</option>{matches.map(t=><option key={t.key} value={t.key}>{t.recipeName} · {t.plannedQuantity??'sem meta'} · {clock(t.dueAt)}</option>)}</select></label></Card>}</div>
 <Card><h2>Origem real</h2>{originData?<Origins rows={src} set={setSrc} m={originData} recipe={r} grouping={!isPortion(r)}/>:<p role="status">Consultando origens…</p>}</Card></div>
 <Card><label>Observação (opcional)<textarea maxLength={240} value={notes} onChange={e=>setNotes(e.target.value)}/></label><p>Se a origem ou o saldo não bater, o registro fica feito e a baixa fica a conferir.</p><Button type="submit" primary disabled={busy||!originData}>Revisar e registrar</Button></Card></>}</form></>}
 {screen==='library'&&<>{heading('Preparações da unidade','Fichas disponíveis para planejar e registrar.',<div className="p48-actions"><Button onClick={close}>Voltar</Button>{gestao&&<Button primary onClick={()=>{setSetup({id:'',nonce:id()});go('edit');}}>Nova preparação</Button>}</div>)}
 <Card><h2>Fichas técnicas</h2>{review.map(x=><article className="p48-row" key={x.id}><div><strong>{x.name}</strong><small>{types[(x.preparationConfig||x.configurationDraft)?.type]||'Ficha'} · {x.available===false?'Em revisão':'Disponível'}</small></div>{gestao&&<Button onClick={()=>{setSetup({id:x.id,nonce:id()});go('edit');}}>Ver ficha</Button>}</article>)}</Card></>}
 {screen==='edit'&&gestao&&<>{heading('Ficha técnica','O cadastro não movimenta estoque.',<Button onClick={close}>Voltar</Button>)}<PreparationSetup products={catalog.products} unitId={unit} call={call} requestedRecipe={setup} onDirtyChange={setSetupDirty} onSaved={result=>applySaved(result?.saved)}/></>}
 {screen==='pending'&&<>{heading('Conferência de saldo','Preparos já informados, aguardando origem ou saldo.',<Button onClick={close}>Voltar</Button>)}<Card>{data.pending.length?data.pending.map(x=><RunRow key={x.id} r={x} open={openDetails}/>):<p className="p48-empty">Nenhuma baixa a conferir.</p>}</Card></>}
 {screen==='history'&&<>{heading('Histórico de produção','Veja quem produziu, as origens e os resultados.',<Button onClick={close}>Voltar</Button>)}<TriamicciHistory title="Histórico de produção" records={[...new Map([...data.runs,...history].map(r=>[r.id,r])).values()]} getTitle={x=>x.recipeName||'Produção'} getQuantity={x=>format(x.portions||0)+' '+(x.outputUnit||'')} getDescription={x=>x.stockPendingReason||x.notes||''} renderDetails={x=><Button onClick={()=>openDetails(x)}>Ver rastreabilidade</Button>}/></>}
 {screen==='detail'&&details&&<>{heading(details.recipeName,'Registro de '+(details.actorName||'equipe')+' · '+clock(details.at),<Button onClick={close}>Voltar</Button>)}<Card>
 <Pill tone={details.status==='awaiting_stock'?'warn':'good'}>{details.status==='awaiting_stock'?'Feito · saldo a conferir':details.status==='void'?'Estornado':'Registrado'}</Pill>
 {details.stockPendingReason&&<p className="p48-notice warn">{details.stockPendingReason}</p>}
 <h2>Origens</h2>{(details.items||[]).map((x,i)=><p key={i}>{x.productName}: {format(x.quantity)} {x.unit} · {place[x.location]||x.location}{x.lots?.length?' · '+x.lots.map(l=>l.lot).join(', '):''}{x.receiptId?' · recebimento '+x.receiptId:''}</p>)}
 <h2>Rendimento</h2>{(details.outputs?.length?details.outputs:details.requestedResults?.length?details.requestedResults:[{productName:details.recipeName,quantity:details.portions,unit:details.outputUnit}]).filter(x=>x.quantity>0).map((x,i)=><p key={i}>{x.productName||productName(x.productId)} · {format(x.quantity)} {x.unit||lookup(x.productId)?.unit||''}{x.lot?' · lote '+x.lot:''}</p>)}
 {details.voidReason&&<p>Estorno: {details.voidReason}</p>}
 </Card>
 {gestao&&details.workflow===48&&details.status!=='void'&&<Card><details><summary>Corrigir registro</summary><form onSubmit={async e=>{e.preventDefault();if(!await askConfirmation('Estornar este registro sem apagar o histórico?'))return;guarded(async()=>{const result=await api('opsVoid',{key:details.id,reason:voidReason});notify(result.message,'success');go('history');await update();});}}><label>Motivo do estorno<textarea required maxLength={240} value={voidReason} onChange={e=>setVoidReason(e.target.value)}/></label><Button type="submit" disabled={busy}>Estornar registro</Button></form></details></Card>}
 {gestao&&details.status==='awaiting_stock'&&originData&&<form onSubmit={e=>{e.preventDefault();guarded(async()=>{const result=await api('opsReconcile',{key:details.id,items:makeInputs()});notify(result.message,'success');go('pending');await update();});}}><Card><h2>Conferir origem</h2><Origins m={originData} rows={src} set={setSrc} grouping={false}/><Button type="submit" primary disabled={busy}>Aplicar baixa</Button></Card></form>}</>}
 </section>;
}
