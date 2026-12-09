import {createHash} from 'node:crypto';
import {restaurantDay} from '../../shared/operation-day.js';
import {authenticate,checkRequest,getDb,membership,send} from '../_lib.js';
import {requireRoleAction,canUseAction} from '../permissions/role-control-store.js';
import {MANAGEMENT_ROLES} from '../permissions/v31-policy.js';
import {signalUnitChange} from '../live-signal.js';
import {sendQuotaError} from '../quota-error.js';
import {configuredProduct} from '../operations/configured-product.js';
import {isOperationalProduct,usesPhysicalLots} from '../operations/catalog-identity.js';
import {countUnit,validQuantity} from '../operations/logic.js';
import {planKitchenMovement,fieldFor,round} from './origin-plan.js';
import {productionWindowMs,productionCalendarDays,productionDeadline,timeValue,productionTaskState} from './rolling.js';
import {portionStatus} from './portioning-handler.js';
import {recipeProducts,recipeAvailability} from './readiness.js';
import {progressAfterProduction} from './daily-task.js';

const roles=['admin','manager','submanager','cook','auxiliar'];
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(x);
const recipeId=x=>typeof x==='string'&&/^[a-z0-9-]{3,64}$/.test(x);
const productId=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const requestId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/i.test(x);
const area=x=>x==='reserva'||x==='giro';
const iso=x=>Number.isFinite(timeValue(x))?new Date(timeValue(x)).toISOString():null;
const hash=x=>createHash('sha256').update(x).digest('hex');
const person=(m,u)=>m.displayName||m.name||u.name||u.uid;
const stop=(message,code=409)=>{throw Object.assign(Error(message),{status:code})};
const effects=r=>r.stockEffect==='portion_same_product'?'portion':r.preparationConfig?.type==='recipe'?'recipe':'transform';
const outputsFor=r=>r.stockEffect==='portion_same_product'?[]:[...new Set([r.outputProductId,...(r.preparationConfig?.extraOutputProductIds||[])].filter(Boolean))];
const dependencies=r=>[...new Set([...(r.lines||[]).flatMap(l=>[l.productId,...(l.substitutes||[])]),r.preparationConfig?.sourceProductId,...outputsFor(r)].filter(Boolean))];
const keyFor=(u,p)=>u.collection('physicalLots').doc(p).collection('lots');
async function stockContext(tx,db,u,ids,{ledger=true}={}){
 const read=ref=>typeof tx.get==='function'?tx.get(ref):ref.get();
 if(ids.length>48)stop('Divida a lista em grupos menores de preparações.',400);
 const data=await Promise.all(ids.map(async p=>{
  const docs=await tx.getAll(u.collection('products').doc(p),u.collection('operationalProfiles').doc(p),u.collection('physicalBalances').doc(p),
    u.collection('portioningState').doc(p+'-reserva'),u.collection('portioningState').doc(p+'-giro'));
  const [raw,profile,b,...marks]=docs;
  if(!raw.exists||!isOperationalProduct(raw.data()))stop('Um item da ficha não está disponível nesta unidade.');
  const exact=configuredProduct(raw.data(),profile.data()),central=exact.catalogId?await read(db.collection('productCatalog').doc(exact.catalogId)):null;
  const tracked=usesPhysicalLots(raw.data()),ls=tracked&&ledger?await read(keyFor(u,p).limit(101)):null;
  return [p,{name:exact.name,unit:countUnit(exact,central?.data()),tracked,raw:raw.data(),balance:b.data()||null,bRef:b.ref,
   lots:ls?.docs.map(d=>({...d.data(),id:d.id}))||[],portioning:{reserva:marks[0].data(),giro:marks[1].data()},
   basis:b.updateTime?`${b.updateTime.seconds}:${b.updateTime.nanoseconds}`:null}];
 }));
 return new Map(data);
}
function approveReceiptData(raw,line,match){
 if(!match||!area(match.location)||match.productId!==raw.productId||!(match.stockQuantity>0))stop('Recebimento não corresponde ao insumo ou não controla saldo.');
 const name=typeof match.lot==='string'?match.lot.trim():'', exp=match.expiryDate||'';
 return {status:line.status,location:match.location,lotId:name&&exp?hash(name+'|'+exp):null,quantity:match.stockQuantity,lot:name};
}
async function resolveSources(tx,u,items){
 const resolved=await Promise.all(items.map(async x=>{
  if(x.kind!=='receipt')return x;
  const [key,index]=x.receiptId.split(':');
  const ref=index===undefined?u.collection('v3ReceiptInspections').doc(key):u.collection('receiptShipments').doc(key);
  const doc=await tx.get(ref);const r=doc.data();
  if(!doc.exists||!['pending','approved'].includes(r.status))stop('Entrega indisponível ou recusada.');
  const entry=index===undefined?r:r.lines?.[Number(index)];
  const receipt=approveReceiptData(x,r,entry);
  if(x.quantity!==null&&x.quantity>receipt.quantity)stop('Quantidade informada supera a quantidade desta entrega.');
  return {...x,area:receipt.location,lotId:receipt.lotId,receipt};
 }));
 for(const row of resolved.filter(x=>x.kind==='receipt')){
  if(resolved.filter(x=>x.receiptId===row.receiptId).reduce((sum,x)=>sum+(x.quantity||0),0)>row.receipt.quantity)stop('A soma das retiradas supera a quantidade da entrega.');
 }
 return resolved;
}
function compactTask(d,day=''){
 const a=d.data();
 return {id:d.id,day:day||null,recipeId:a.recipeId,recipeName:a.recipeName,unit:a.unit,plannedQuantity:a.plannedQuantity??null,
  goals:a.goals||null,plannedBatches:a.plannedBatches??null,completedQuantity:a.completedQuantity??0,actuals:a.actuals||null,status:a.status,
  createdAt:iso(a.createdAt),completedAt:iso(a.completedAt),dueAt:productionDeadline(a)===null?null:new Date(productionDeadline(a)).toISOString(),displayState:productionTaskState(a)};
}
const cleanRun=d=>{const {at,finalizedAt,voidAt,actorUid,payloadHash,...raw}=d.data();return {...raw,id:d.id,at:iso(at),finalizedAt:iso(finalizedAt),voidAt:iso(voidAt)}};
const ops=['opsList','opsMural','opsOrigins','opsPlan','opsTask','opsRecord','opsReconcile','opsVoid'];
export const isWorkflow48Action=a=>ops.includes(a);
function validateClientSources(input){
 if(!Array.isArray(input)||!input.length||input.length>16)stop('Informe os insumos usados.',400);
 return input.map(x=>{
  if(!productId(x?.productId)||x.lineProductId!=null&&!productId(x.lineProductId)||!['stock','receipt','unknown'].includes(x?.kind)||x.quantity!==null&&!validQuantity(x.quantity)||x.kind==='stock'&&!area(x.area)||
   x.lotId!=null&&!/^[a-f0-9]{64}$/.test(x.lotId)||x.kind==='receipt'&&!/^[A-Za-z0-9_-]{1,80}(:[0-9]{1,2})?$/.test(x.receiptId||''))stop('Revise as origens e quantidades.',400);
  return {productId:x.productId,lineProductId:x.lineProductId??null,kind:x.kind,quantity:x.quantity,area:area(x.area)?x.area:null,lotId:x.lotId??null,receiptId:x.kind==='receipt'?x.receiptId:null};
 });
}
function normalizeExecution(r,items,results,stock,origin){
 const effect=effects(r);
 if(effect==='portion'){
  const p=r.preparationConfig?.sourceProductId,portion=results[0]?.quantity;
  if(results.length!==1||results[0].productId!==p||!Number.isInteger(portion)||portion<1||portion>10000||items.length!==1||items[0].productId!==p||!Number.isFinite(r.portionSize)||r.portionSize<=0)stop('Revise a quantidade de porções ou a ficha.',400);
  items[0].quantity=round(portion*r.portionSize);
  if(!validQuantity(items[0].quantity,{unit:stock.get(p)?.unit}))stop('O peso das porções não é válido.');
  return {portion,items,outputs:[]};
 }
 const defs=r.lines||[];
 const usedLines=new Set();
 for(const x of items){
  const permitted=defs.filter(l=>(!x.lineProductId||x.lineProductId===l.productId)&&(x.productId===l.productId||(l.substitutes||[]).includes(x.productId)));
  if(permitted.length!==1)stop('Identifique a linha da ficha correspondente a cada insumo e substituição.',400);
  usedLines.add(permitted[0].productId);
 }
 if(!defs.length||defs.some(l=>!usedLines.has(l.productId)))stop('Informe todos os ingredientes controlados da ficha.',400);
 if(effect==='recipe'&&items.some(x=>x.quantity===null))stop('Informe a quantidade realmente utilizada de cada ingrediente controlado.',400);
 if(items.some(x=>x.quantity!==null&&!validQuantity(x.quantity,{unit:stock.get(x.productId)?.unit})))stop('Quantidade utilizada incompatível com a unidade do insumo.',400);
 const outs=outputsFor(r);
 if(results.length!==outs.length||new Set(results.map(x=>x.productId)).size!==outs.length||results.some(x=>!outs.includes(x.productId)))stop('Os resultados não correspondem à ficha ativa.',400);
 if(results.some(x=>!validQuantity(x.quantity,{unit:stock.get(x.productId)?.unit,allowZero:true})))stop('Use a unidade física de cada resultado.',400);
 const output=results.filter(x=>x.quantity>0).map(x=>({...x,area:'reserva',lotId:x.lot&&x.expiryDate?hash(x.lot+'|'+x.expiryDate):null}));
 if(!output.length)stop('Informe ao menos um resultado produzido.',400);
 return {items,outputs:output,portion:results.find(x=>x.productId===outs[0])?.quantity??0};
}
async function applyExecution(tx,db,u,{recipe:r,items,results,requestKey,datetime}){
 const inputs=await resolveSources(tx,u,items);
 const stock=await stockContext(tx,db,u,dependencies(r));
 if(inputs.some(x=>stock.get(x.productId)?.raw?.catalogId==='alcatra'))stop('Use o cadastro operacional de bife ou cubos de alcatra, não o cadastro legado.');
 const n=normalizeExecution(r,inputs,results,stock);
 for(const a of n.items.filter(x=>x.kind==='receipt')){
  if(n.items.filter(x=>x.receiptId===a.receiptId).reduce((x,y)=>x+(y.quantity||0),0)>a.receipt.quantity)
   stop('A quantidade utilizada supera o saldo recebido.');
 }
 if(effects(r)==='portion'){
  const a=n.items[0],p=stock.get(a.productId),sourceArea=a.area;
  if(a.kind==='unknown'||!area(sourceArea)||!p.balance||a.kind==='receipt'&&a.receipt.status!=='approved')return {error:'A origem ou o recebimento ainda precisa ser conferido.',normalized:n};
  let trackedLot=null,byLot={};
  if(p.tracked){
   trackedLot=p.lots.find(l=>l.id===a.lotId&&l.expiryDate>=restaurantDay(datetime));
   if(!trackedLot||p.lots.length>100)return {error:'Selecione um lote válido para porcionar.',normalized:n};
   const marked=p.portioning[sourceArea];byLot=marked?.byLot||{};
   if(marked?.weight>0&&round(Object.values(byLot).reduce((x,y)=>x+y,0))!==marked.weight)return {error:'Concilie a marcação anterior com os lotes antes de continuar.',normalized:n};
   if(trackedLot[sourceArea]-Number(byLot[trackedLot.id]||0)<a.quantity)return {error:'O lote não tem peso avulso suficiente para a produção.',normalized:n};
   byLot={...byLot,[trackedLot.id]:round(Number(byLot[trackedLot.id]||0)+a.quantity)};
  }
  if(p.unit!==r.stockUnit||p.balance.unit!==p.unit)return {error:'O cadastro e a unidade do saldo não conferem.',normalized:n};
  if(a.lotId&&!p.tracked&&a.kind==='stock')return {error:'A origem informada não possui um lote registrado.',normalized:n};
  const status=portionStatus(p.balance,p.portioning[sourceArea],sourceArea,p.basis);
  if(!status.ready||a.quantity>status.unmarkedWeight)return {error:status.reason||'Saldo avulso insuficiente para porcionar.',normalized:n};
  tx.set(u.collection('portioningState').doc(a.productId+'-'+sourceArea),{productId:a.productId,location:sourceArea,unit:p.unit,basis:p.basis,
   weight:round(status.portionedWeight+a.quantity),...(trackedLot?{byLot}:{}),updatedAt:datetime,lastRunId:requestKey},{merge:true});
  return {normalized:n,origins:[{productId:a.productId,productName:p.name,quantity:a.quantity,unit:p.unit,location:sourceArea,receiptId:a.receiptId,lots:trackedLot?[{id:trackedLot.id,lot:trackedLot.lot,expiryDate:trackedLot.expiryDate,quantity:a.quantity}]:[]}],destinations:[]};
 }
 const plan=planKitchenMovement({items:n.items,outputs:n.outputs,stock,today:restaurantDay(datetime)});
 if(!plan.ok)return {error:plan.message,normalized:n};
 for(const b of plan.balances){
  tx.set(b.p.bRef,{productId:b.id,unit:b.p.unit,reserve:b.b.reserve,rotation:b.b.rotation,total:b.b.total,
   ...(Number.isFinite(b.b.countedTotal)?{entriesSinceCount:round((b.b.entriesSinceCount||0)+b.in),exitsSinceCount:round((b.b.exitsSinceCount||0)+b.out)}:{}),
   lastProductionId:requestKey,lastMovementAt:datetime},{merge:true});
 }
 for(const l of plan.lots)tx.set(keyFor(u,l.productId).doc(l.id),{productId:l.productId,lot:l.lot,unit:l.unit,expiryDate:l.expiryDate,
  reserva:l.reserva,giro:l.giro,availableQuantity:round(l.reserva+l.giro),updatedAt:datetime},{merge:true});
 return {normalized:n,origins:plan.origins,destinations:plan.destinations};
}
function compatibleGoals(r,goals){
 const count=r.stockEffect==='portion_same_product'?1:outputsFor(r).length;
 if(!Array.isArray(goals)||goals.length!==count||goals.some(x=>x!==null&&!validQuantity(x)))stop('Revise as metas de cada preparação.',400);
}
export default async function workflow48(req,res){
 if(!checkRequest(req,res))return;
 res.setHeader('Cache-Control','no-store');
 try{
 const actor=await authenticate(req),m=await membership(actor.uid);if(!m?.unitId||!roles.includes(m.role))stop('Sem acesso à produção desta unidade.',403);
 if(req.body?.action==='opsList'&&req.body.detectWorkflow===true&&process.env.PRODUCTION_48_ENABLED==='false')return send(res,200,'Fluxo de produção da unidade consultado.',{workflow:null});
 const db=getDb(),u=db.collection('units').doc(m.unitId),runs=u.collection('productionRuns'),recipes=u.collection('productionRecipes'),rolling=u.collection('productionTasks48');
 const changes=u.collection('productionRequests48'),member=db.doc('memberships/'+actor.uid),query=req.body,action=query.action;
 const datetime=new Date(),lookup=(taskId,day)=>day?u.collection('productionDays').doc(day).collection('tasks').doc(taskId):rolling.doc(taskId);
 const permitted=(a,list=roles)=>{if(!a.exists||a.data().status!=='active'||a.data().unitId!==m.unitId||!list.includes(a.data().role))stop('Sem permissão para esta ação.',403)};
 const saveAudit=(tx,event,details)=>tx.create(db.collection('auditLogs').doc(),{event,unitId:m.unitId,actorUid:actor.uid,at:datetime,details});
 if(action==='opsList'||action==='opsMural'){
  const forMural=action==='opsMural';
  const days=productionCalendarDays(datetime);
  const [open,completed,dayRuns,pending,old]=await Promise.all([
   rolling.where('status','in',['pending','partial']).limit(151).get(),
   rolling.where('completedAt','>=',new Date(+datetime-productionWindowMs)).limit(101).get(),
   forMural?null:runs.where('at','>=',new Date(+datetime-productionWindowMs)).orderBy('at','desc').limit(101).get(),
   runs.where('status','==','awaiting_stock').limit(101).get(),
   Promise.all(days.map(day=>u.collection('productionDays').doc(day).collection('tasks').limit(101).get()))
  ]);
  const tasks=[...open.docs.map(d=>compactTask(d)),...completed.docs.filter(d=>d.data().status==='completed').map(d=>compactTask(d)),...old.flatMap((s,i)=>s.docs.filter(d=>['pending','partial','completed'].includes(d.data().status)).map(d=>compactTask(d,days[i])))];
  const taskKey=(taskId,day)=>[day||'',taskId].join(':');
  const stockPending=new Set(pending.docs.map(d=>d.data()).filter(d=>d.taskId).map(d=>taskKey(d.taskId,d.taskDay)));
  const queue=tasks.map(task=>({...task,stockPending:stockPending.has(taskKey(task.id,task.day))}));
  const limited=[open,completed,dayRuns,pending,...old].some(s=>s?.size>=101);
  if(forMural)return send(res,200,'Fila de produção consultada.',{workflow:48,tasks:queue,limited,canRecord:await canUseAction(u,m,'production.record')});
  return send(res,200,'Central de produção consultada.',{workflow:48,tasks:queue,runs:dayRuns.docs.map(cleanRun),pending:pending.docs.map(cleanRun),
   canRecord:await canUseAction(u,m,'production.record'),canPlan:m.role==='cook',canReview:MANAGEMENT_ROLES.includes(m.role),limited});
 }
 if(action==='opsOrigins'){
  if(!recipeId(query.recipeId))stop('Ficha inválida.',400);
  const d=await recipes.doc(query.recipeId).get();if(!d.exists||d.data().active!==true)stop('Ficha indisponível.',404);
  const ids=dependencies(d.data());
  const [stock,ship,ins]=await Promise.all([stockContext(db,db,u,ids),u.collection('receiptShipments').orderBy('createdAt','desc').limit(20).get(),u.collection('v3ReceiptInspections').orderBy('inspectedAt','desc').limit(20).get()]);
  return send(res,200,'Origens recentes consultadas.',{products:[...stock].map(([productId,p])=>({productId,name:p.name,unit:p.unit,tracked:p.tracked,balance:p.balance?{reserva:p.balance.reserve,giro:p.balance.rotation}:null,lots:p.lots.filter(l=>l.expiryDate>=restaurantDay(datetime)).map(l=>({id:l.id,lot:l.lot,reserva:l.reserva,giro:l.giro,expiryDate:l.expiryDate}))})),
   receipts:[...ship.docs.flatMap(d=>(d.data().lines||[]).map((l,i)=>({...l,id:d.id+':'+i,status:d.data().status}))),...ins.docs.map(d=>({...d.data(),id:d.id}))].filter(r=>ids.includes(r.productId)&&['pending','approved'].includes(r.status)&&r.stockQuantity>0).map(r=>({id:r.id,productId:r.productId,status:r.status,area:r.location,lot:r.lot||'',quantity:r.stockQuantity}))});
 }
 if(action==='opsPlan'){
  const {key,entries}=query;
  if(!requestId(key)||!Array.isArray(entries)||!entries.length||entries.length>12||entries.some(x=>!recipeId(x?.recipeId)||x.plannedBatches!=null&&!validQuantity(x.plannedBatches)))stop('Revise os itens da lista.',400);
  const fingerprint=hash(JSON.stringify(entries));const taskIds=entries.map((_,i)=>hash(key+':'+i).slice(0,20));let duplicate=false;
  await db.runTransaction(async tx=>{
   const [a,previous,...rs]=await tx.getAll(member,changes.doc(key),...entries.map(e=>recipes.doc(e.recipeId)));permitted(a,['cook']);
   if(previous.exists){if(previous.data().hash!==fingerprint||previous.data().actorUid!==actor.uid)stop('Esta lista já foi enviada com outros dados.');duplicate=true;return;}
   if(rs.some(r=>!r.exists||r.data().active!==true||!r.data().preparationConfig))stop('Uma das fichas está indisponível.');
   const ids=[...new Set(rs.flatMap(r=>dependencies(r.data())))],ps=await tx.getAll(...ids.map(p=>u.collection('products').doc(p)));
   const context=await recipeProducts(db,u,rs.map(r=>r.data()),ps.filter(x=>x.exists),tx);
   const stock=await stockContext(tx,db,u,ids,{ledger:false});
   entries.forEach((x,i)=>{const r=rs[i].data();compatibleGoals(r,x.goals);if(x.plannedBatches!=null&&r.preparationConfig.type!=='recipe')stop('Quantidade de lotes só é usada em receitas.',400);if(!recipeAvailability(r,context).available)stop('Uma das fichas está indisponível.');
    const targets=outputsFor(r);if(x.goals.some((q,j)=>q!==null&&!validQuantity(q,{unit:targets.length?stock.get(targets[j])?.unit:'porcao'})))stop('Use a unidade de cada meta.',400);
   });
   entries.forEach((x,i)=>{const r=rs[i].data();tx.create(rolling.doc(taskIds[i]),{recipeId:x.recipeId,recipeName:r.name,recipeVersion:r.version,outputIds:outputsFor(r),unit:r.outputUnit,
    goals:x.goals,plannedBatches:x.plannedBatches??null,plannedQuantity:x.goals[0]??null,actuals:x.goals.map(()=>0),status:'pending',createdBy:actor.uid,createdAt:datetime,dueAt:new Date(+datetime+productionWindowMs)});});
   tx.create(changes.doc(key),{hash:fingerprint,actorUid:actor.uid,at:datetime});saveAudit(tx,'production.48_planned',{count:entries.length});signalUnitChange(tx,db,m.unitId,['production']);
  });
  return send(res,200,duplicate?'Lista já salva.':'Lista de 48 horas salva.',{duplicate,taskIds});
 }
 if(action==='opsTask'){
  if(!id(query.id)||query.day&&!/^\d{4}-\d{2}-\d{2}$/.test(query.day)||!['renew','close'].includes(query.mode))stop('Tarefa inválida.',400);
  await db.runTransaction(async tx=>{
   const [a,t]=await tx.getAll(member,lookup(query.id,query.day));permitted(a,['cook']);
   if(!t.exists||!['pending','partial'].includes(t.data().status))stop('A tarefa não está mais aberta.');
   tx.update(t.ref,query.mode==='close'?{status:'cancelled',closedAt:datetime,closedBy:actor.uid}:{dueAt:new Date(+datetime+productionWindowMs),renewedAt:datetime,renewedBy:actor.uid});
   saveAudit(tx,'production.48_task_'+query.mode,{taskId:t.id});signalUnitChange(tx,db,m.unitId,['production']);
  });
  return send(res,200,'Fila atualizada.');
 }
 const {key}=query;
 if(!requestId(key))stop('Identificador de registro inválido.',400);
 const ref=runs.doc(key);
 let status,duplicate=false;
 if(action==='opsVoid'){
  const reason=typeof query.reason==='string'?query.reason.trim():'';
  if(reason.length<5||reason.length>240)stop('Informe o motivo do estorno.',400);
  await db.runTransaction(async tx=>{
   const [a,old]=await tx.getAll(member,ref);permitted(a,MANAGEMENT_ROLES);
   if(!old.exists||old.data().workflow!==48)stop('Registro não encontrado.',404);
   const run=old.data();if(run.status==='void'){duplicate=true;return;}
   if(!['awaiting_stock','posted'].includes(run.status))stop('O estado deste registro não permite estorno.');
   const t=run.taskId?await tx.get(lookup(run.taskId,run.taskDay)):null;
   if(run.taskId&&(!t.exists||t.data().productionRunId!==key||t.data().status==='cancelled'))stop('Esta tarefa tem lançamentos posteriores ou foi encerrada. Confira antes de estornar.');
   const recipeDoc=await tx.get(recipes.doc(run.recipeId)),r=recipeDoc.data();
   if(!r||r.version!==run.recipeVersion)stop('A ficha mudou. Concilie o registro antes de estornar.');
   let writes=[];
   if(run.status==='posted'){
    if(run.stockEffect==='portion_same_product'){
     const item=run.items[0],mark=u.collection('portioningState').doc(item.productId+'-'+item.location);
     const [d,b]=await tx.getAll(mark,u.collection('physicalBalances').doc(item.productId));
     const st=d.data(),basis=b.updateTime?`${b.updateTime.seconds}:${b.updateTime.nanoseconds}`:null;
     if(!d.exists||st.lastRunId!==key||st.basis!==basis||st.weight<item.quantity)stop('O peso porcionado mudou depois desse registro.');
     const byLot={...(st.byLot||{})};if(item.lots?.length){
      const l=basis&&run.resolvedItems?.[0]?.lotId||run.requestedItems?.[0]?.lotId||item.lots[0].id;
      if(!l||Number(byLot[l]||0)<item.quantity)stop('Não foi possível confirmar a marcação do lote anterior.');
      byLot[l]=round(byLot[l]-item.quantity);
     }
     writes.push([mark,{weight:round(st.weight-item.quantity),byLot,updatedAt:datetime,lastRunId:null}]);
    }else{
     const ids=[...new Set([...run.items,...run.outputs].map(i=>i.productId))];
     const stock=await stockContext(tx,db,u,ids);
     const lotDeltas=new Map(),balances=new Map(),stamp=timeValue(run.finalizedAt||run.at);
     for(const move of [...run.items.map(x=>({...x,delta:x.quantity})),...run.outputs.map(x=>({...x,delta:-x.quantity}))]){
      const {productId:p,location,delta,quantity}=move,x=stock.get(p),fd=fieldFor(location);
      if(!fd||!x?.balance||x.balance.lastProductionId!==key||timeValue(x.balance.lastMovementAt)!==stamp)stop('Houve outra movimentação no estoque depois deste preparo. Não foi possível estornar automaticamente.');
      const b=balances.get(p)||{...x.balance};
      b[fd]=round(b[fd]+delta);b.total=round(b.total+delta);
      if(b[fd]<0||b.total<0)stop('O saldo atual não permite estornar este registro.');
      if(Number.isFinite(b.countedTotal)){if(delta>0)b.entriesSinceCount=round((b.entriesSinceCount||0)+delta);else b.exitsSinceCount=round((b.exitsSinceCount||0)-delta);}
      balances.set(p,b);
      if(x.tracked){
       const rows=delta>0?move.lots:[{id:hash(move.lot+'|'+move.expiryDate),quantity}];
       if(!rows?.length)stop('O histórico não identifica todos os lotes necessários para estornar.');
       for(const part of rows){
        const id=p+'/'+part.id,d=lotDeltas.get(id)||{...x.lots.find(l=>l.id===part.id),productId:p};
        if(!d.id||!Number.isFinite(d[location]))stop('Lote indisponível para estorno.');
        d[location]=round(d[location]+Math.sign(delta)*part.quantity);
        if(d[location]<0)stop('O saldo do lote atual não permite estornar.');
        lotDeltas.set(id,d);
       }
      }
     }
     for(const [p,b] of balances)writes.push([stock.get(p).bRef,{reserve:b.reserve,rotation:b.rotation,total:b.total,lastProductionId:null,lastMovementAt:datetime,...(Number.isFinite(b.countedTotal)?{entriesSinceCount:b.entriesSinceCount||0,exitsSinceCount:b.exitsSinceCount||0}:{})}]);
     for(const x of lotDeltas.values())writes.push([keyFor(u,x.productId).doc(x.id),{reserva:x.reserva,giro:x.giro,availableQuantity:round(x.reserva+x.giro),updatedAt:datetime}]);
    }
   }
   for(const [doc,patch] of writes)tx.update(doc,patch);
   if(t?.exists){const d=t.data();
    if(Array.isArray(d.goals)){
     const ids=outputsFor(r),productIds=ids.length?ids:[r.preparationConfig.sourceProductId];
     const actuals=productIds.map((p,i)=>Math.max(0,round((d.actuals?.[i]||0)-(run.requestedResults.find(x=>x.productId===p)?.quantity||0))));
     tx.update(t.ref,{actuals,completedQuantity:actuals[0]||0,status:actuals.some(Boolean)?'partial':'pending',completedAt:null,productionRunId:null});
    }else{const q=Math.max(0,round((d.completedQuantity||0)-run.portions));tx.update(t.ref,{completedQuantity:q,status:q?'partial':'pending',completedAt:null,productionRunId:null});}
   }
   tx.update(ref,{status:'void',voidAt:datetime,voidBy:actor.uid,voidReason:reason});saveAudit(tx,'production.48_voided',{runId:key,reason});
   signalUnitChange(tx,db,m.unitId,run.status==='posted'?['production','stock']:['production']);
  });
  return send(res,200,duplicate?'Registro já estornado.':'Registro estornado. Histórico preservado.',{duplicate});
 }
 if(action==='opsReconcile'){
  await db.runTransaction(async tx=>{
   const [a,old]=await tx.getAll(member,ref);permitted(a,MANAGEMENT_ROLES);
   if(!old.exists||old.data().workflow!==48)stop('Registro não encontrado.',404);
   const r=old.data();if(r.status==='posted'){duplicate=true;status='posted';return;}
   if(r.status!=='awaiting_stock')stop('Registro não pode ser conciliado.');
   const d=await tx.get(recipes.doc(r.recipeId));if(!d.exists||d.data().version!==r.recipeVersion||d.data().active!==true)stop('A ficha foi alterada desde o registro. Revise antes de aplicar o saldo.');
   const fixed=query.items===undefined?r.requestedItems:validateClientSources(query.items);
   if(fixed.length!==r.requestedItems.length||fixed.some((x,i)=>x.productId!==r.requestedItems[i].productId||x.lineProductId!==r.requestedItems[i].lineProductId||r.requestedItems[i].quantity!==null&&x.quantity!==r.requestedItems[i].quantity))stop('A conferência só pode corrigir origem e quantidades ainda não medidas.');
   const applied=await applyExecution(tx,db,u,{recipe:d.data(),items:fixed,results:r.requestedResults,requestKey:key,datetime});
   if(applied.error)stop(applied.error);
   tx.update(ref,{status:'posted',stockPendingReason:null,items:applied.origins,outputs:applied.destinations,
    finalizedAt:datetime,finalizedBy:actor.uid,resolvedItems:fixed,sourceArea:new Set(applied.origins.map(x=>x.location)).size===1?applied.origins[0].location:'mixed'});
   status='posted';saveAudit(tx,'production.48_stock_reconciled',{runId:key});signalUnitChange(tx,db,m.unitId,['production','stock']);
  });
  return send(res,200,duplicate?'A baixa já foi aplicada.':'Baixa aplicada uma vez, sem alterar o progresso da tarefa.',{status,duplicate});
 }
 if(action!=='opsRecord')stop('Ação inválida.',400);
 const {recipeId:rid,taskId=null,taskDay=null,notes='',allowPending=false}=query;
 if(!recipeId(rid)||taskId!==null&&!id(taskId)||taskDay!==null&&(!taskId||!/^\d{4}-\d{2}-\d{2}$/.test(taskDay))||typeof notes!=='string'||notes.length>240||
  typeof allowPending!=='boolean'||!Array.isArray(query.results)||!query.results.length||query.results.length>5)stop('Revise a ficha e o rendimento.',400);
 const items=validateClientSources(query.items);
 const results=query.results.map(x=>{if(!productId(x?.productId)||!validQuantity(x.quantity,{allowZero:true})||typeof (x.lot??'')!=='string'||(x.lot||'').trim().length>80||
   typeof (x.expiryDate??'')!=='string'||(x.expiryDate||'').length>10)stop('Revise o lote ou a quantidade produzida.',400);
   return {productId:x.productId,quantity:x.quantity,lot:(x.lot||'').trim(),expiryDate:x.expiryDate||''};});
 const fingerprint=hash(JSON.stringify({rid,items,results,taskId,taskDay,notes}));
 await db.runTransaction(async tx=>{
  const [a,d,old,t]=await Promise.all([tx.get(member),tx.get(recipes.doc(rid)),tx.get(ref),taskId?tx.get(lookup(taskId,taskDay)):null]);permitted(a);
  await requireRoleAction(tx,u,a.data(),'production.record');
  if(old.exists){if(old.data().actorUid!==actor.uid||old.data().payloadHash!==fingerprint)stop('Este envio já foi usado com outros dados.');duplicate=true;status=old.data().status;return;}
  if(!d.exists||d.data().active!==true||!d.data().preparationConfig)stop('Ficha indisponível.');
  const r=d.data();
  if(taskId&&(!t?.exists||!['pending','partial'].includes(t.data().status)||t.data().recipeId!==rid||(t.data().recipeVersion??r.version)!==r.version))stop('Tarefa encerrada ou incompatível com a versão atual da ficha.');
  const applied=await applyExecution(tx,db,u,{recipe:r,items,results,requestKey:key,datetime});
  if(applied.error&&!allowPending)stop(applied.error);
  const n=applied.normalized;
  status=applied.error?'awaiting_stock':'posted';
  let progress=null;
  if(t){
   const data=t.data();
   if(Array.isArray(data.goals)){
    const targets=outputsFor(r);
    const next=(targets.length?targets:[r.preparationConfig.sourceProductId]).map((p,i)=>round((data.actuals?.[i]||0)+(results.find(x=>x.productId===p)?.quantity||0)));
    const done=data.goals.every((g,i)=>g===null||next[i]>=g);
    progress={actuals:next,status:done?'completed':'partial',completedQuantity:next[0]||0};
   }else progress=n.portion>0?progressAfterProduction(data,n.portion):{status:'partial',completedQuantity:data.completedQuantity||0};
  }
  tx.create(ref,{workflow:48,status,stockPendingReason:applied.error||null,recipeId:rid,recipeName:r.name,recipeVersion:r.version,
   stockEffect:r.stockEffect||'transformation',outputProductId:r.outputProductId||null,outputUnit:r.outputUnit,portions:n.portion,
   items:applied.origins||[],outputs:applied.destinations||[],requestedItems:items,requestedResults:results,notes,taskId,taskDay,
   sourceArea:applied.origins?.length&&new Set(applied.origins.map(x=>x.location)).size===1?applied.origins[0].location:null,
   destinationArea:n.outputs.length?'reserva':null,actorUid:actor.uid,actorName:person(a.data(),actor),unitId:m.unitId,at:datetime,payloadHash:fingerprint});
  if(progress)tx.update(t.ref,{...progress,productionRunId:key,completedBy:actor.uid,...(progress.status==='completed'?{completedAt:datetime}:{})});
  saveAudit(tx,'production.48_recorded',{runId:key,status,taskId});signalUnitChange(tx,db,m.unitId,status==='posted'?['production','stock']:['production']);
 });
 return send(res,200,duplicate?'Produção já registrada.':status==='posted'?'Produção registrada com saldo atualizado.':'Produção registrada; a baixa ficou a conferir.',{status,duplicate});
 }catch(error){
  if(error.status)return send(res,error.status,error.message);
  if(error.message==='UNAUTHENTICATED')return send(res,401,'Faça login.');
  if(error.message==='ROLE_ACTION_DISABLED')return send(res,403,'O perfil não tem permissão para registrar produção.');
  if(sendQuotaError(res,error))return;
  console.error('Production48:',error.message);
  return send(res,500,'Não foi possível concluir a operação de produção.');
 }
}
