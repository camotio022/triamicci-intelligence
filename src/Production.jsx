import {loadProductionWorkspace} from './catalog-reference-client.js';
import {historyQuantity} from './operation-time.js';
import {useHeaderBack} from './useHeaderBack.js';
import useAppConfirmation from './useAppConfirmation.jsx';
import {canPlanProduction} from '../server/production/planning-permissions.js';
import {restaurantDay} from '../shared/operation-day.js';
import PageHeading from './ui/PageHeading.jsx';
import {requestJson} from './api-client.js';
import {MANAGEMENT_ROLES} from '../server/permissions/v31-policy.js';
import SameProductPortioning from './SameProductPortioning.jsx';
import PreparationSetup from './PreparationSetup.jsx';
import ProductionPhotoImport from './ProductionPhotoImport.jsx';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {CheckCircle2,ClipboardList,Clock3,Search,Plus,ArrowLeft,ChefHat,SlidersHorizontal,PackageCheck,BookOpen,X,PlayCircle,Camera} from 'lucide-react';
import TriamicciHistory from './TriamicciHistory.jsx';
import './production-v4.css';
import {useUnitLive} from './useUnitLive.js';
import LiveStatus from './LiveStatus.jsx';
import {useFeedback} from './FeedbackProvider.jsx';
import {executionQuantity} from '../server/production/daily-task.js';
import {suggestedQuantity} from '../server/production/logic.js';
async function call(path,action,payload={}){
 return requestJson(path,{action,...payload},{sessionMessage:'Faça login.',formatError:data=>data.message||'Erro na operação.'});
}
export default function Production({membership,initialTaskId,registerBack,onWorkflow}){
 const {notify}=useFeedback();
 const {askConfirmation,confirmationSheet}=useAppConfirmation();
 const [executionError,setExecutionError]=useState('');
 const openedTaskRef=useRef(null),stageHeading=useRef(null),returnStageFocus=useRef(false),queueHeading=useRef(null),initialPlannedRecipe=useRef('');
 const [view,setView]=useState('today'),[setupRecipe,setSetupRecipe]=useState(null),[setupDirty,setSetupDirty]=useState(false);
 const [preparationEditor,setPreparationEditor]=useState(false),[preparationSearch,setPreparationSearch]=useState(''),[preparationFilter,setPreparationFilter]=useState('all');
 const switchView=async next=>{if(next!==view&&setupDirty&&!await askConfirmation('Sair e descartar as alterações não salvas desta preparação?'))return;setSetupDirty(false);setView(next);if(next!=='preparations')setPreparationEditor(false);setStage('queue');if(next!=='today')setActiveTaskId(null);};
 const openPreparation=id=>{setSetupRecipe({id,nonce:Date.now()});setPreparationEditor(true);requestAnimationFrame(()=>document.querySelector('.production-preparation-editor')?.scrollIntoView({behavior:'smooth',block:'start'}));};
 const closePreparation=async()=>{if(setupDirty&&!await askConfirmation('Sair e descartar as alterações não salvas desta preparação?'))return;setSetupDirty(false);setPreparationEditor(false);setSetupRecipe(null);};
 const [blockedRecipes,setBlockedRecipes]=useState([]),[reviewRecipes,setReviewRecipes]=useState([]);
 const [canRecord,setCanRecord]=useState(true);
 const [recipes,setRecipes]=useState([]),[runs,setRuns]=useState([]),[products,setProducts]=useState([]);
 const [recipeId,setRecipeId]=useState(''),[name,setName]=useState(''),[yieldQuantity,setYield]=useState('1'),[outputProductId,setOutputProductId]=useState('');
 const [editRecipeId,setEditRecipeId]=useState(''),[recipeVersion,setRecipeVersion]=useState(null),[method,setMethod]=useState(''),[outputLot,setOutputLot]=useState(''),[expiryDate,setExpiryDate]=useState('');
 const [lines,setLines]=useState([{productId:'',quantity:'',substitutes:[]}]);
 const [portions,setPortions]=useState('1'),[items,setItems]=useState([]),[notes,setNotes]=useState('');
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[status,setStatus]=useState('');
 const [requestId,setRequestId]=useState(null);
 const [confirmed,setConfirmed]=useState(false);
 const [dailyTasks,setDailyTasks]=useState([]),[plannedRecipe,setPlannedRecipe]=useState(''),[plannedQuantity,setPlannedQuantity]=useState(''),[activeTaskId,setActiveTaskId]=useState(null),[taskLoading,setTaskLoading]=useState(false);
 const [stage,setStage]=useState('queue');
 const photoOrigin=useRef('queue');
 const openPhoto=()=>{photoOrigin.current=stage==='planner'?'planner':'queue';openStage('photo');};
 const openStage=next=>{returnStageFocus.current=true;setStage(next);};
 useEffect(()=>{const target=stage==='queue'?queueHeading.current:stageHeading.current;if(view==='today'&&returnStageFocus.current&&target){returnStageFocus.current=false;target.focus();}},[stage,view]);
 const today=restaurantDay();
 const admin=MANAGEMENT_ROLES.includes(membership.role);
 const canPlan=canPlanProduction(membership.role);
 const loadTasks=useCallback(async()=>{try{const r=await call('/api/production/manage','dayList');setDailyTasks(r.tasks||[]);return true;}catch(e){setStatus(e.message);return false}},[notify,membership?.unitId]);
 const importPhotoTasks=async payload=>{const result=await call('/api/production/manage','dayImport',payload);await loadTasks();notify(result.message||'Planejamento importado com sucesso.','success');return result;};
 const addDailyTask=async e=>{e.preventDefault();if(taskLoading||!plannedRecipe)return;setTaskLoading(true);try{await call('/api/production/manage','dayAdd',{recipeId:plannedRecipe,plannedQuantity:plannedQuantity?Number(plannedQuantity):null});setPlannedRecipe('');setPlannedQuantity('');openStage('queue');await loadTasks();notify('Preparação adicionada à lista.','success')}catch(e){notify(e.message,'error')}finally{setTaskLoading(false)}};
 const load=useCallback(async(silent=false)=>{
  if(!silent)setLoading(true);try{
   const r=await loadProductionWorkspace((action,payload)=>call('/api/production/manage',action,payload));
   if(r.productionWorkflow===48&&onWorkflow){onWorkflow(r);return true;}
   const p=Array.isArray(r.products)?r:await call('/api/products/manage','list');
   setCanRecord(r.canRecordProduction!==false);setProducts(p.products||[]);setRecipes(r.recipes||[]);setBlockedRecipes(r.blockedRecipes||[]);setReviewRecipes(r.reviewRecipes||[]);setRuns(r.runs||[]);return true;
  }catch(e){setStatus(e.message);return false}finally{setLoading(false)}
 },[membership?.unitId,onWorkflow]);
 useEffect(()=>{setProducts([]);setRecipes([]);setBlockedRecipes([]);setReviewRecipes([]);setRuns([]);setDailyTasks([]);setRecipeId('');setActiveTaskId(null);setView('today');setSetupRecipe(null);setEditRecipeId('');setStatus('');setPlannedRecipe('');setPlannedQuantity('');setPreparationEditor(false);setPreparationSearch('');setPreparationFilter('all');setStage('queue');},[membership?.unitId]);

 const live=useUnitLive(membership?.unitId,(initial,changes)=>Promise.all([!changes||changes.some(domain=>['stock','catalog','production'].includes(domain))?load(!initial):true,!changes||changes.includes('production')?loadTasks():true]),{domains:['stock','catalog','production']});
 useEffect(()=>{const day=()=>restaurantDay(new Date());let previous=day();const timer=setInterval(()=>{const current=day();if(current!==previous){previous=current;loadTasks();}},30000);return()=>clearInterval(timer)},[loadTasks]);
 const openExecution=task=>{choose(task.recipeId,task);setActiveTaskId(task.id);setView('today');openStage('execution');};
 const openUnplanned=()=>{choose('');openStage('execution');};
 const openPlanner=(id='')=>{initialPlannedRecipe.current=id;setPlannedRecipe(id);setPlannedQuantity('');setView('today');openStage('planner');};
 const [executionDirty,setExecutionDirty]=useState(false);
 const closeExecution=()=>{choose('');openStage('queue');};
 const plannerDirty=stage==='planner'&&(plannedRecipe!==initialPlannedRecipe.current||Boolean(plannedQuantity));
 const hasStageEdits=plannerDirty||(stage==='execution'&&executionDirty);
 const returnToQueue=async()=>{
  if(taskLoading||busy)return;
  if(hasStageEdits&&!await askConfirmation('Voltar à fila e descartar as alterações não salvas?'))return;
  if(stage==='execution')closeExecution();else openStage('queue');
 };
 useHeaderBack(registerBack,view==='today'&&['planner','execution'].includes(stage)?'Fila de produção':view==='preparations'&&preparationEditor?'Biblioteca de preparações':null,
  view==='preparations'?closePreparation:returnToQueue,Boolean(taskLoading||busy));
 useEffect(()=>{
  if(!initialTaskId||openedTaskRef.current===initialTaskId||!dailyTasks.length||!recipes.length)return;
  const task=dailyTasks.find(t=>t.id===initialTaskId);
  if(!task||task.status==='completed'||!recipes.some(r=>r.id===task.recipeId))return;
  openedTaskRef.current=initialTaskId;
  openExecution(task);
 },[initialTaskId,dailyTasks,recipes]);
 const selected=recipes.find(r=>r.id===recipeId);
 const choose=(id,task=null)=>{
  setExecutionDirty(false);setExecutionError('');
  setOutputLot('');setExpiryDate('');setRecipeId(id);setRequestId(null);setConfirmed(false);setActiveTaskId(null);
  const r=recipes.find(x=>x.id===id);
  const quantity=executionQuantity(task,r);
  setPortions(String(quantity));
  setItems((r?.lines||[]).map(l=>({productId:l.productId,quantity:r.stockEffect==='measured_transformation'?'':String(suggestedQuantity(l.quantity,quantity,r.yieldQuantity,{individual:false})??'')})));
  setNotes('');
 };
 const selectProduct=(i,value)=>{setItems(a=>a.map((x,j)=>j===i?{...x,productId:value}:x));setRequestId(null);setConfirmed(false)};
 const recipeOutputConflict=Boolean(outputProductId&&lines.some(l=>l.productId===outputProductId||l.substitutes?.includes(outputProductId)));
 const recipeDuplicateInputs=new Set(lines.map(l=>l.productId).filter(Boolean)).size!==lines.filter(l=>l.productId).length;
 const saveRecipe=async e=>{
  e.preventDefault();if(busy||!editRecipeId)return;if(recipeOutputConflict||recipeDuplicateInputs){setStatus('Revise a ficha: o produto final não pode ser ingrediente e cada ingrediente principal deve aparecer uma vez.');return;}setBusy(true);setStatus('');
  try{
   await call('/api/production/manage','saveRecipe',{
    id:editRecipeId,expectedVersion:recipeVersion,method,name,yieldQuantity:Number(yieldQuantity),outputProductId:outputProductId||null,
    lines:lines.map(l=>({productId:l.productId,quantity:Number(l.quantity),location:l.location||(outputProductId?'reserva':'giro'),substitutes:l.substitutes}))});
   setEditRecipeId('');setRecipeVersion(null);setName('');setMethod('');setYield('1');setOutputProductId('');setLines([{productId:'',quantity:'',substitutes:[]}]);setStatus('Ficha técnica salva no Firebase.');notify('Ficha técnica salva com sucesso.','success');await load();
  }catch(e){setStatus(e.message);notify(e.message,'error')}finally{setBusy(false)}
 };
 const archiveRecipe=async()=>{
  if(!editRecipeId||!Number.isInteger(recipeVersion))return;
  if(!await askConfirmation('Arquivar esta ficha? Ela não aparecerá mais para novas produções, mas o histórico será preservado.'))return;
  setBusy(true);setStatus('');
  try{
   await call('/api/production/manage','archiveRecipe',{id:editRecipeId,expectedVersion:recipeVersion});
   setEditRecipeId('');setRecipeVersion(null);setRecipeId('');setName('');setMethod('');setYield('1');setOutputProductId('');setLines([{productId:'',quantity:'',substitutes:[]}]);
   await Promise.all([load(),loadTasks()]);
   notify('Ficha arquivada. O histórico foi preservado.','success');
  }catch(e){setStatus(e.message);notify(e.message,'error')}finally{setBusy(false)}
 };
 const finish=async e=>{
  e.preventDefault();if(busy||!confirmed||!selected)return;
  if(!await askConfirmation(selected?.outputProductId?'Confirmar a transformação? Os ingredientes sairão dos locais definidos na ficha e o produto preparado entrará na reserva.':'Confirmar a produção e descontar os ingredientes utilizados dos locais indicados na prévia?'))return;
  setBusy(true);setStatus('');setExecutionError('');
  const id=requestId||crypto.randomUUID();setRequestId(id);
  try{
   const data=await call('/api/production/manage','finish',{recipeId,requestId:id,portions:Number(portions),
    items:items.map(i=>({productId:i.productId,quantity:Number(i.quantity)})),notes,outputLot,expiryDate,taskId:activeTaskId});
   setStatus(data.message);notify(data.message,'success');closeExecution();await Promise.all([load(),loadTasks()]);
  }catch(e){setExecutionError(e.message)}finally{setBusy(false)}
 };
 const option=(id)=>products.find(p=>p.id===id);
 const inputUnit=id=>{const p=option(id);return p?.operationalUnitOverride||p?.physicalUnit||p?.unit||'un';};
 const inputStep=id=>['un','pacote','porcao','duzia'].includes(inputUnit(id))?'1':'.001';
 const activeTask=dailyTasks.find(task=>task.id===activeTaskId);
 const openTasks=dailyTasks.filter(task=>task.status!=='completed');
 const inProgress=openTasks.filter(task=>task.status==='partial');
 const pending=openTasks.filter(task=>task.status!=='partial');
 const completedTasks=dailyTasks.filter(task=>task.status==='completed');
 const canPlanToday=canPlan&&recipes.length>0;
 const planned=recipes.find(recipe=>recipe.id===plannedRecipe);
 const amount=(number,unit)=>Number(number)>0?historyQuantity(Number(number),unit):'A informar';
 const inspectPreview=e=>{const form=e.currentTarget.form;if(form?.reportValidity())form.querySelector('.ti-production-lote-preview h3')?.focus();};
 const library=reviewRecipes.filter(r=>!r.archivedAt&&(r.preparationConfig||r.configurationDraft));
 const readyLibrary=library.filter(r=>r.available&&r.preparationConfig);
 const preparationType=r=>r.preparationConfig?.type||r.configurationDraft?.type||'';
 const typeName=t=>({portion:'Porcionamento',transform:'Transformação',recipe:'Receita'})[t]||'Ficha técnica';
 const visiblePreparations=library.filter(r=>{const t=preparationType(r);const query=preparationSearch.trim().toLocaleLowerCase('pt-BR');const name=(r.configurationDraft?.name||r.name||'').toLocaleLowerCase('pt-BR');return (!query||name.includes(query)||typeName(t).toLocaleLowerCase('pt-BR').includes(query))&&(preparationFilter==='all'||(preparationFilter==='ready'&&r.available&&r.preparationConfig)||(preparationFilter==='pending'&&!(r.available&&r.preparationConfig))||preparationFilter===t);});
 return <section className="inventory-page production-page" data-unsaved-navigation={setupDirty||hasStageEdits}>
  {confirmationSheet}
  {(view!=='today'||stage==='queue')&&<PageHeading className="ti-production-lote-hero" eyebrow={"OPERAÇÃO · UNIDADE "+membership.unitId.toUpperCase()} title="Produção da cozinha" description="Veja o que produzir, o que está em andamento e o que já foi registrado." actions={view==='today'&&canPlanToday?<button type="button" className="ti-production-plan-trigger" onClick={()=>openPlanner()}><Plus size={17}/> Planejar preparação</button>:null}><LiveStatus state={live}/></PageHeading>}
  <nav className="production-tabs" aria-label="Seções da produção">{[['today','Hoje'],...(admin?[['preparations','Preparações']]:[]),['history','Histórico']].map(([key,label])=><button key={key} type="button" aria-pressed={view===key} onClick={()=>switchView(key)}>{label}</button>)}</nav>
  {view==='today'&&blockedRecipes.length>0&&<aside className="production-attention"><div><strong>{blockedRecipes.length} {blockedRecipes.length===1?'preparação precisa':'preparações precisam'} de revisão</strong><p>Vínculos ou unidades pendentes impedem novas produções.</p></div>{admin?<button type="button" onClick={()=>switchView('preparations')}>Revisar</button>:<span>Solicite à gestão</span>}</aside>}
  {admin&&view==='preparations'&&!preparationEditor&&<section className="receiving-card production-catalog" aria-label="Biblioteca de preparações">
   <div className="production-library-head"><div><span className="production-library-eyebrow">BIBLIOTECA DA COZINHA</span><h2>Preparações da unidade</h2><p>Encontre, consulte e planeje os processos da sua cozinha.</p></div><button type="button" className="production-library-create" onClick={()=>openPreparation('')}><Plus size={17}/> Nova preparação</button></div>
   <div className="production-library-summary" aria-label="Resumo das preparações"><div><span>Cadastradas</span><strong>{library.length}</strong></div><div><span>Disponíveis</span><strong>{readyLibrary.length}</strong></div><div><span>Para revisar</span><strong>{library.length-readyLibrary.length}</strong></div></div>
   <div className="production-library-tools"><label className="production-library-search"><Search size={18}/><input aria-label="Buscar preparação" type="search" placeholder="Buscar preparação" value={preparationSearch} onChange={e=>setPreparationSearch(e.target.value)}/></label><label className="production-library-filter"><SlidersHorizontal size={17}/><select aria-label="Filtrar preparações" value={preparationFilter} onChange={e=>setPreparationFilter(e.target.value)}><option value="all">Todas</option><option value="ready">Disponíveis</option><option value="pending">Para revisar</option><option value="portion">Porcionamento</option><option value="transform">Transformação</option><option value="recipe">Receitas</option></select></label></div>
   <div className="production-recipe-list">{visiblePreparations.map(r=>{const config=r.preparationConfig||r.configurationDraft||{};const ready=Boolean(r.available&&r.preparationConfig);const t=preparationType(r);const p=products.find(x=>x.id===config.outputProductId);const img=p?.imageUrl||p?.photoUrl||p?.image?.url||p?.photo?.url;const name=r.configurationDraft?.name||r.name;const portion=t!=='recipe'&&Number(config.portionWeight)>0?`${config.portionWeight} ${config.weightUnit||'g'}/porção`:t==='recipe'&&Number(config.batchYield)>0?`Rendimento: ${config.batchYield} ${config.resultUnit||''}`:null;const location=config.location==='giro'?'Giro':'Reserva';const label=t==='portion'?'Porcionamento':typeName(t);return <article key={r.id} className="production-library-item"><div className="production-library-item-main"><div className="production-library-image">{img?<img src={img} alt="" loading="lazy" onError={e=>{e.currentTarget.hidden=true}}/>:<ChefHat size={22}/>}</div><div className="production-library-item-copy"><strong>{name}</strong><div className="production-library-labels"><span className={ready?'recipe-ready':'recipe-pending'}>{ready?'Disponível':!r.preparationConfig?'Cadastro pendente':r.active?'Revisar vínculos':'Em revisão'}</span><span className="production-library-type">{label}</span></div><small>{portion||'Confira a ficha técnica'} · {location}</small></div></div><div className="production-library-item-bottom"><span className="production-library-count">{t==='portion'&&config.countMode?'Contagem: '+({weight:'peso',portions:'porções + avulso',both:'peso ou porções'})[config.countMode]:t==='transform'?'Rendimento real na execução':t==='recipe'?'Ingredientes vinculados':'Ficha disponível para revisão'}</span><div className="production-library-buttons"><button type="button" className="production-library-review" onClick={()=>openPreparation(r.id)}><BookOpen size={15}/> Ver ficha</button>{ready&&<button type="button" className="production-library-plan" onClick={()=>{openPlanner(r.id);}}><PackageCheck size={15}/> Planejar</button>}</div></div>{!ready&&r.errors?.length>0&&<small className="production-library-issue">{r.errors[0]}</small>}</article>})}</div>
   {visiblePreparations.length===0&&<div className="production-library-empty"><ChefHat size={24}/><strong>{library.length?'Nenhuma preparação corresponde à busca.':'Nenhuma preparação cadastrada.'}</strong><p>{library.length?'Altere os filtros ou o termo pesquisado.':'Crie uma preparação para organizar o trabalho da cozinha.'}</p></div>}
  </section>}
  {status&&<p role="status" className="receiving-notice">{status}</p>}
  {view==='today'&&stage==='queue'&&<section className="ti-production-lote-day" aria-label="Central de produção do dia" ref={queueHeading} tabIndex={-1}>
   <h2 ref={stageHeading} tabIndex={-1} className="ti-production-lote-summary-title">Tarefas de hoje</h2>
   <div className="ti-production-pulse" aria-label="Resumo do dia"><div><strong>{pending.length}</strong><small>A produzir</small></div><div><strong>{inProgress.length}</strong><small>Em andamento</small></div><div><strong>{completedTasks.length}</strong><small>Concluídas</small></div></div>
   {!loading&&recipes.length===0&&<p className="production-empty">Ainda não há preparações disponíveis. {admin?'Abra Preparações para revisar e ativar o cadastro.':'A gestão precisa revisar e ativar as preparações.'}</p>}
   <div className="ti-production-lote-grid">
    <section className="receiving-card ti-v4-daily-tasks" aria-label="Fila de hoje"><h2>Fila de hoje</h2><p className="ti-production-lote-hint">Veja o próximo passo de cada preparação.</p>
   {openTasks.length===0?<div className="ti-production-day-empty"><ClipboardList size={28}/><strong>{completedTasks.length?'Tudo pronto na fila de hoje':'Nenhuma preparação planejada'}</strong></div>:<ul className="ti-v4-daily-task-list ti-production-checklist">{[...inProgress,...pending].map(task=>{
    const partial=task.status==='partial',available=recipes.some(r=>r.id===task.recipeId);
    const completed=Number(task.completedQuantity)||0,goal=Number(task.plannedQuantity)||0,progress=goal>0?Math.max(0,Math.min(100,Math.round(completed/goal*100))):null;
    return <li key={task.id} className={'ti-production-check-card'+(partial?' is-current':'')}>
     <span className="ti-production-check-icon" aria-hidden="true"><Clock3 size={20}/></span>
     <div className="ti-production-check-info"><div className="ti-production-card-heading"><strong>{task.recipeName}</strong><span className="ti-production-task-status">{partial?'Em andamento':'Pendente'}</span></div>
     <small>{task.day&&task.day<today?'Planejada ontem · ':''}{goal>0?new Intl.NumberFormat('pt-BR').format(Math.min(completed,goal))+' de '+historyQuantity(goal,task.unit||'un')+' produzidas':historyQuantity(completed,task.unit||'un')+' registradas · meta livre'}</small>
     {progress!==null&&<><div className="ti-production-progress" role="progressbar" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100" aria-label={'Progresso de '+task.recipeName}><span style={{width:progress+'%'}}/></div><small className="ti-production-progress-detail">{historyQuantity(Math.max(0,goal-completed),task.unit||'un')} restantes · {progress}%</small></>}
     </div>
     {<button type="button" disabled={!available} title={!available?'Preparação indisponível; solicite revisão à gestão':undefined} onClick={()=>openExecution(task)}>{available?(partial?'Continuar produção':'Registrar produção'):'Indisponível'}</button>}
    </li>})}</ul>}
    </section>
    <section className="receiving-card ti-production-lote-side" aria-label="Mais ações e tarefas concluídas">
     <h2>Mais ações</h2><p className="ti-production-lote-hint">Fora da fila de tarefas planejadas.</p>
     {recipes.length>0&&<div className="ti-production-lote-action"><div><strong>Produção avulsa</strong><small>Registre o que já foi preparado.</small></div><button type="button" className="ti-production-photo-trigger" onClick={openUnplanned}><PlayCircle size={16}/> Registrar produção não planejada</button></div>}
     {canPlanToday&&<div className="ti-production-lote-action"><div><strong>Importar por foto</strong><small>Revise antes de incluir na fila.</small></div><button type="button" className="ti-production-photo-trigger" onClick={openPhoto}><Camera size={16}/> Importar planejamento por foto</button></div>}
     {completedTasks.length>0&&<div className="ti-production-lote-done"><h3>Concluídas</h3><ul>{completedTasks.map(task=><li key={task.id}><CheckCircle2 size={17} aria-hidden="true"/><div><strong>{task.recipeName}</strong><small>{historyQuantity(Number(task.completedQuantity)||0,task.unit||'un')} registradas</small></div></li>)}</ul></div>}
    </section>
   </div>
  </section>}
  {view==='today'&&stage==='planner'&&canPlanToday&&<section className="ti-production-lote-focus" aria-labelledby="production-planner-title">
   <div className="ti-production-lote-focus-head"><div><h2 id="production-planner-title" ref={stageHeading} tabIndex={-1}>Planejar preparação</h2><p>Escolha a preparação e, se quiser, informe a meta.</p></div>{!registerBack&&<button className="ti-production-lote-back" type="button" disabled={taskLoading} onClick={returnToQueue}><ArrowLeft size={16}/> Voltar à fila</button>}</div>
   <div className="ti-production-lote-grid">
    <section className="receiving-card ti-production-lote-side"><h3>Adicionar à fila</h3>
     <form className="ti-v4-daily-task-form ti-production-planner" onSubmit={addDailyTask}>
      <label>Preparação<select required value={plannedRecipe} onChange={e=>setPlannedRecipe(e.target.value)}><option value="">Escolher preparação</option>{recipes.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label>Meta opcional ({planned?.outputUnit||'un'})<input type="number" min="0.001" max="10000" step="0.001" value={plannedQuantity} onChange={e=>setPlannedQuantity(e.target.value)}/></label>
      <p className="ti-production-lote-notice">A preparação vai para a fila de hoje. Nenhum insumo será baixado.</p>
      <button type="submit" disabled={!plannedRecipe||taskLoading||loading}>{taskLoading?'Adicionando…':'Adicionar à lista'}</button>
     </form>
    </section>
    <section className="receiving-card ti-production-lote-side"><h3>Antes de adicionar</h3>
     {planned&&<div className="ti-production-lote-note"><strong>{planned.name}</strong><p>{planned.stockEffect==='portion_same_product'?'Porcionamento do mesmo insumo':planned.stockEffect==='measured_transformation'?'Transformação com rendimento medido':planned.outputProductId?'Produção com entrada do preparado':'Produção com consumo de ingredientes'}</p></div>}
     <p className="ti-production-lote-hint">A meta é uma referência. No registro, confira o que foi usado e o que realmente rendeu.</p>
     <button className="ti-production-photo-trigger" type="button" disabled={taskLoading} onClick={openPhoto}><Camera size={16}/> Importar planejamento por foto</button>
    </section>
   </div>
  </section>}
  {view==='today'&&stage==='photo'&&canPlanToday&&<section className="ti-production-lote-focus" aria-labelledby="production-photo-title">
   <div className="ti-production-lote-focus-head"><h2 id="production-photo-title" ref={stageHeading} tabIndex={-1}>Planejamento por foto</h2></div>
   <ProductionPhotoImport key={membership.unitId} recipes={recipes} onRecognize={(image,signal)=>requestJson('/api/production/manage',{action:'photoRecognize',image},{signal})} onImport={importPhotoTasks} onClose={()=>openStage('queue')} onBack={()=>openStage(photoOrigin.current)} backLabel={photoOrigin.current==='planner'?'Planejamento':'Fila de produção'} registerBack={registerBack}/>
  </section>}
  <div className="production-layout ti-v4-production-layout">
   {view==='today'&&stage==='execution'&&<section className="receiving-card ti-production-execution" aria-label="Registrar produção" onChangeCapture={()=>setExecutionDirty(true)}><div className="ti-production-lote-focus-head"><div><h2 ref={stageHeading} tabIndex={-1}><ClipboardList size={19} aria-hidden="true"/> Registrar produção</h2><p>{activeTaskId?'Tarefa planejada'+(Number(activeTask?.plannedQuantity)>0?' · faltam '+historyQuantity(Math.max(0,Number(activeTask.plannedQuantity)-(Number(activeTask.completedQuantity)||0)),activeTask.unit||selected?.outputUnit||'un'):' · meta livre'):'Registro avulso · sem vínculo com uma tarefa planejada'}</p></div>{!registerBack&&<button type="button" className="ti-production-lote-back" disabled={busy} onClick={returnToQueue}><ArrowLeft size={16}/> Voltar à fila</button>}</div>
    {executionError&&<p className="v3-error ti-form-error" role="alert">{executionError}</p>}
    {!canRecord?<p role="status">Seu perfil pode consultar a produção, mas não registrar novas execuções.</p>:selected?.stockEffect==='portion_same_product'?<><label>Preparação<select aria-label="Preparação para registrar produção" disabled={Boolean(activeTaskId)} value={recipeId} onChange={e=>choose(e.target.value)}><option value="">Selecione a preparação</option>{recipes.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><SameProductPortioning key={membership.unitId+recipeId+(activeTaskId||'')} taskId={activeTaskId} recipe={selected} call={call} management={admin} onSaved={async message=>{setStatus(message);notify(message,'success');closeExecution();await Promise.all([load(true),loadTasks()])}}/></>:<form className="stock-action-form ti-production-lote-form" onSubmit={finish} onChange={()=>setExecutionError('')}>
     <div className="ti-production-lote-fields"><label>Preparação<select aria-label="Preparação para registrar produção" required disabled={Boolean(activeTaskId)} value={recipeId} onChange={e=>choose(e.target.value)}>
      <option value="">Selecione a preparação</option>
      {recipes.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
     </select></label>
     {selected&&<>
      <label>Quantidade produzida ({selected.outputUnit||'un'})<input type="number" required min={['un','porcao','pacote','duzia'].includes(selected.outputUnit||'un')?'1':'0.001'} step={['un','porcao','pacote','duzia'].includes(selected.outputUnit||'un')?'1':'0.001'} value={portions} onChange={e=>{const n=Number(e.target.value);setPortions(e.target.value);setRequestId(null);setConfirmed(false);
       if(n>0&&selected&&selected.stockEffect!=='measured_transformation')setItems(selected.lines.map(line=>({productId:line.productId,
        quantity:String(suggestedQuantity(line.quantity,n,selected.yieldQuantity,{individual:false})??'')})))}}/></label>
      <p>{selected.stockEffect==='measured_transformation'?'Informe quanto da matéria-prima foi realmente separado para esta transformação e quantas porções ficaram prontas. Não inclua a parte destinada a grelhar ou empanar. A confirmação desconta somente o que foi separado e adiciona o rendimento final.':selected.outputProductId?'Esta ficha transforma os ingredientes dos locais definidos em um produto preparado na reserva. As quantidades precisam respeitar a ficha validada.':'Revise as quantidades reais. Os valores iniciais vêm da ficha técnica e podem ser corrigidos.'}</p>
      {(!selected.outputProductId||selected.stockEffect==='measured_transformation')&&items.map((item,i)=>{
       const original=selected.lines[i];const allowed=[original.productId,...(original.substitutes||[])];
       return <div className="stock-lot-row" key={i}>
        <label>Ingrediente {i+1}<select value={item.productId} onChange={e=>selectProduct(i,e.target.value)}>
         {allowed.map(id=><option key={id} value={id}>{option(id)?.name||id}</option>)}
        </select></label>
        <label>Quantidade realmente utilizada ({inputUnit(item.productId)})<input type="number" required min={inputStep(item.productId)} step={inputStep(item.productId)} value={item.quantity}
          onChange={e=>{setItems(a=>a.map((x,j)=>j===i?{...x,quantity:e.target.value}:x));setRequestId(null);setConfirmed(false)}}/></label>
       </div>})}
      {selected.method&&<details><summary>Consultar modo de preparo</summary><p>{selected.method}</p></details>}
      {selected.outputProductId&&option(selected.outputProductId)?.lotTrackingMode==='per_lot'&&<div className="stock-lot-row"><label>Lote do preparo final<input required maxLength={80} value={outputLot} onChange={e=>{setOutputLot(e.target.value);setRequestId(null);setConfirmed(false)}}/></label><label>Validade do preparo<input type="date" required value={expiryDate} onChange={e=>{setExpiryDate(e.target.value);setRequestId(null);setConfirmed(false)}}/></label></div>}
      <label>Observações<input maxLength={240} value={notes} onChange={e=>{setNotes(e.target.value);setRequestId(null);setConfirmed(false)}}/></label>
      <button type="button" className="ti-production-lote-review" onClick={inspectPreview} disabled={busy}>Revisar registro</button>
     </>}
     </div>
     {selected&&<section className="ti-production-lote-preview" aria-label="Prévia do estoque">
      <h3 tabIndex={-1}>Prévia do estoque</h3><p className="ti-production-lote-hint">O saldo só muda se você confirmar e o app aceitar o registro.</p>
      <ul className="ti-production-lote-movements">{items.map((item,i)=><li key={i}><span className="ti-production-lote-flag">Saída</span><div><strong>{option(item.productId)?.name||'Insumo da ficha'}</strong><small>{(selected.lines[i]?.location||(selected.outputProductId?'reserva':'giro'))==='reserva'?'Reserva':'Giro'}</small></div><b>{amount(item.quantity,inputUnit(item.productId))}</b></li>)}
      {selected.outputProductId&&<li><span className="ti-production-lote-flag is-entry">Entrada</span><div><strong>{option(selected.outputProductId)?.name||'Preparação final'}</strong><small>Reserva{outputLot?' · lote '+outputLot:''}</small></div><b>{amount(portions,selected.outputUnit||'un')}</b></li>}</ul>
      <p className="ti-production-lote-notice">Ao confirmar, o app verifica saldo e os campos exigidos pela preparação.</p>
      <label className="production-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> {selected.outputProductId?'Confirmo a quantidade produzida e os locais de origem conforme ficha técnica validada.':'Conferi os ingredientes e as quantidades reais utilizadas, não apenas as sugestões da ficha.'}</label>
      <button type="submit" className="stock-action-save" disabled={busy||!items.length||!confirmed}>{busy?'Registrando...':selected.outputProductId?'Confirmar transformação na reserva':'Finalizar e descontar os ingredientes'}</button>
     </section>}
    </form>}
   </section>}
   {admin&&view==='preparations'&&preparationEditor&&<section className="production-preparation-editor" aria-label="Editor de preparação"><div className="production-preparation-editor-top">{!registerBack&&<button type="button" onClick={closePreparation}><ArrowLeft size={17}/> Voltar à biblioteca</button>}<span>{setupRecipe?.id?'Revisar ficha':'Nova preparação'}</span></div><PreparationSetup key={membership.unitId} unitId={membership.unitId} products={products} requestedRecipe={setupRecipe} onDirtyChange={setSetupDirty} call={call} onSaved={async saved=>{const updated=await load(true);if(saved?.available&&updated){setSetupDirty(false);setPreparationEditor(false);setSetupRecipe(null);openPlanner(saved.id);notify('Preparação salva. Você já pode adicioná-la à produção de hoje.','success');}return updated;}}/></section>}

  </div>
  {view==='history'&&<section className="receiving-card"><TriamicciHistory title="Histórico de produção" records={runs} loading={loading}
   getTitle={r=>r.recipeName||'Produção'} getDate={r=>r.at} getQuantity={r=>historyQuantity(r.portions,r.outputUnit||'un')}
   getDescription={r=>r.stockEffect==='portion_same_product'?`Porcionado: ${historyQuantity(r.portionedWeight,r.stockUnit)} · saldo total preservado`:(r.items||[]).map(i=>i.productName+' · '+historyQuantity(i.quantity,i.unit)).join(' · ')}
   getPerson={r=>r.actorName||r.actorUid}
   renderDetails={r=><>{r.notes&&<div>Observação: {r.notes}</div>}<div>Registro: {r.id}</div></>}
   empty="Nenhuma produção registrada para o período. A lista planejada não movimenta estoque."/></section>}

 </section>;
}
