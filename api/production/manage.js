import {requireRoleAction} from '../../server/permissions/role-control-store.js';
import photoOcrHandler from '../../server/production/photo-ocr-handler.js';
import chatHandler from '../../server/ai/chat-handler.js';
import historyHandler from '../../server/ai/history-handler.js';
import aiDraftsHandler from '../../server/ai/drafts-handler.js';
import {restaurantDay} from '../../shared/operation-day.js';
import {preparationCursorRef,writePreparationCursor} from '../../server/production/preparation-cursor.js';
import productionWorkspace,{preparationWorkspace,productionHistory} from '../../server/production/workspace.js';
import {MANAGEMENT_ROLES} from '../../server/permissions/v31-policy.js';
import {balanceProblem} from '../../server/production/readiness.js';
import portioningHandler from '../../server/production/portioning-handler.js';
import preparationHandler from '../../server/production/preparation-handler.js';
import {sendQuotaError} from '../../server/quota-error.js';
import {isOperationalProduct,usesPhysicalLots} from '../../server/operations/catalog-identity.js';
import {hasRecipeCycle} from '../../server/production/recipe-graph.js';
import {signalUnitChange} from '../../server/live-signal.js';
import {getDb,authenticate,membership,checkRequest,send} from '../../server/_lib.js';
import dayListHandler from '../../server/production/day-list.js';
import workflow48,{isWorkflow48Action} from '../../server/production/workflow48.js';
import {countUnit,validQuantity} from '../../server/operations/logic.js';
import {areaTotals,allocateFEFO} from '../../server/operations/lot-logic.js';
import {validProductionSelection} from '../../server/production/logic.js';
import {transformationPreview} from '../../server/production/transformation.js';
import {progressAfterProduction,readProductionTask} from '../../server/production/daily-task.js';
import {createHash} from 'node:crypto';

const productIdPattern=/^[a-f0-9]{40}$/;
const idPattern=/^[a-z0-9-]{3,64}$/;
const requestPattern=/^[a-f0-9-]{36}$/i;
const round=x=>Math.round(x*1000)/1000;
const iso=x=>x?.toDate?.()?.toISOString?.()||null;
function validLine(x){
 return (x?.location===undefined||['reserva','giro'].includes(x.location))&&productIdPattern.test(x?.productId||'')&&validQuantity(x?.quantity)&&
  (x?.substitutes===undefined||Array.isArray(x.substitutes)&&x.substitutes.length<=4&&x.substitutes.every(id=>productIdPattern.test(id)));
}
export default async function handler(req,res){
 if(req.body?.action==='opsMural'&&process.env.PRODUCTION_48_ENABLED==='false')return dayListHandler({...req,body:{...req.body,action:'dayList'}},res);
 if(isWorkflow48Action(req.body?.action)){if(process.env.PRODUCTION_48_ENABLED==='false'&&!(req.body.action==='opsList'&&req.body.detectWorkflow===true))return send(res,503,'A central de 48 horas está temporariamente desativada.');return workflow48(req,res);}
 if(['assistantDraftList','assistantDraftCreate','assistantDraftGet','assistantDraftDelete'].includes(req.body?.action))return aiDraftsHandler(req,res);
 if(['assistantHistoryList','assistantHistoryGet','assistantHistoryDelete'].includes(req.body?.action))return historyHandler(req,res);
 if(req.body?.action==='assistantChat')return chatHandler(req,res);
 if(req.body?.action==='photoRecognize')return photoOcrHandler(req,res);
 if(['portionStatus','finishPortioning','reconcilePortioning'].includes(req.body?.action))return portioningHandler(req,res);
 if(['preparationList','preparationCountGuide','savePreparation'].includes(req.body?.action))return preparationHandler(req,res);
 if(['dayList','dayAdd','dayImport'].includes(req.body?.action))return dayListHandler(req,res);
 if(!checkRequest(req,res))return;
 res.setHeader('Cache-Control','no-store');
 try{
  const actor=await authenticate(req),member=await membership(actor.uid);
  if(!member?.unitId)return send(res,403,'Vínculo ativo necessário.');
  const db=getDb(),unit=db.collection('units').doc(member.unitId);
  const recipes=unit.collection('productionRecipes'),runs=unit.collection('productionRuns');
  const action=req.body?.action;
  if(action==='list')return await productionWorkspace(req,res,{db,unit,member});
  if(action==='productionHistory')return await productionHistory(res,unit);
  if(action==='recipeSnapshot')return await preparationWorkspace(req,res,{db,unit,member});
  if(action==='archiveRecipe'){
   if(!MANAGEMENT_ROLES.includes(member.role))return send(res,403,'Somente gestão pode arquivar fichas.');
   const {id,expectedVersion}=req.body||{};
   if(!idPattern.test(id||'')||!Number.isInteger(expectedVersion)||expectedVersion<0)return send(res,400,'Ficha ou versão inválida.');
   const ref=recipes.doc(id),actorRef=db.doc('memberships/'+actor.uid);
   await db.runTransaction(async tx=>{
    const [a,old,cursor]=await tx.getAll(actorRef,ref,preparationCursorRef(unit));
    if(!a.exists||a.data().status!=='active'||a.data().unitId!==member.unitId||
       !MANAGEMENT_ROLES.includes(a.data().role))throw Error('FORBIDDEN');
    if(!old.exists)throw Error('RECIPE_NOT_FOUND');
    if((old.data().version||0)!==expectedVersion)throw Error('CONFLICT');
    if(old.data().archivedAt)throw Error('CONFLICT');
    const now=new Date();
    tx.update(ref,{active:false,version:expectedVersion+1,archivedAt:now,archivedBy:actor.uid,updatedAt:now});
    tx.create(db.collection('auditLogs').doc(),{event:'production.recipe_archived',unitId:member.unitId,recipeId:id,actorUid:actor.uid,at:now});
    writePreparationCursor(tx,unit,cursor,id,old.data().active===true);
    signalUnitChange(tx,db,member.unitId,['production','preparations']);
   });
   return send(res,200,'Ficha arquivada, histórico preservado.');
  }
  if(action==='saveRecipe'){
   if(!MANAGEMENT_ROLES.includes(member.role))return send(res,403,'Somente administração pode definir preparações.');
   const {id,name,yieldQuantity,lines,outputProductId=null,method='',expectedVersion=null}=req.body||{};
   if(!idPattern.test(id||'')||typeof name!=='string'||name.trim().length<3||name.length>100||
    typeof method!=='string'||method.length>2000||!validQuantity(yieldQuantity)||yieldQuantity<=0||yieldQuantity>10000||
    !Array.isArray(lines)||lines.length<1||lines.length>12||!lines.every(validLine)||
    new Set(lines.map(x=>x.productId)).size!==lines.length||
    lines.some(x=>x.substitutes?.includes(x.productId))||
    (outputProductId!==null&&(!productIdPattern.test(outputProductId)||lines.some(x=>x.productId===outputProductId||x.substitutes?.includes(outputProductId)))))return send(res,400,'Revise a ficha técnica.');
   const ref=recipes.doc(id),actorRef=db.doc('memberships/'+actor.uid);
   await db.runTransaction(async tx=>{
    const [a,prev,cursor,...products]=await Promise.all([tx.get(actorRef),tx.get(ref),tx.get(preparationCursorRef(unit)),
     ...[...new Set(lines.flatMap(x=>[x.productId,...(x.substitutes||[])]))].map(id=>tx.get(unit.collection('products').doc(id)))]);
    if(!a.exists||a.data().status!=='active'||!MANAGEMENT_ROLES.includes(a.data().role)||a.data().unitId!==member.unitId)throw Error('FORBIDDEN');
    if(products.some(x=>!x.exists||!isOperationalProduct(x.data())))throw Error('PRODUCT_NOT_FOUND');
    if(prev.exists&&(prev.data().preparationConfig||prev.data().configurationDraft))throw Error('CONFLICT');
    if(prev.exists&&expectedVersion!==prev.data().version)throw Error('CONFLICT');
    let outputUnit='un';
    if(outputProductId){const output=await tx.get(unit.collection('products').doc(outputProductId));
     if(!output.exists||!isOperationalProduct(output.data()))throw Error('INVALID_OUTPUT');
     const balance=await tx.get(unit.collection('physicalBalances').doc(outputProductId));
     const catalog=output.data().catalogId?await tx.get(db.collection('productCatalog').doc(output.data().catalogId)):null;
     outputUnit=countUnit(output.data(),catalog?.data());
     if(!validQuantity(yieldQuantity,{unit:outputUnit})||balance.exists&&(balance.data().unit!==outputUnit||!Number.isFinite(balance.data().reserve)||!Number.isFinite(balance.data().total)))throw Error('INVALID_OUTPUT');}

    const graph=await tx.get(recipes.limit(101));
    if(graph.size>100)throw Error('RECIPE_GRAPH_LIMIT');
    if(hasRecipeCycle([...graph.docs.filter(d=>d.id!==id&&d.data().active!==false).map(d=>d.data()),{outputProductId,lines}]))throw Error('RECIPE_CYCLE');
    const now=new Date();
    tx.set(ref,{name:name.trim(),method:method.trim(),outputUnit,outputProductId,yieldQuantity,lines:lines.map(x=>({productId:x.productId,
      location:x.location||(outputProductId?'reserva':'giro'),quantity:x.quantity,substitutes:x.substitutes||[]})),version:(prev.data()?.version||0)+1,
      updatedAt:now,updatedBy:actor.uid,active:true});
    writePreparationCursor(tx,unit,cursor,id,prev.data()?.active===true);
    signalUnitChange(tx,db,member.unitId,['production','preparations']);
    tx.create(db.collection('auditLogs').doc(),{event:'production.recipe_saved',unitId:member.unitId,
      recipeId:id,actorUid:actor.uid,at:now});
   });
   return send(res,200,'Ficha técnica salva.');
  }
  if(action!=='finish')return send(res,400,'Ação inválida.');
  const {recipeId,requestId,portions,items,notes='',taskId=null,outputLot='',expiryDate=''}=req.body||{};
  if(!idPattern.test(recipeId||'')||!requestPattern.test(requestId||'')||
   !validQuantity(portions)||portions<=0||portions>10000||
   !Array.isArray(items)||items.length<1||items.length>12||
   items.some(i=>!productIdPattern.test(i?.productId||'')||!validQuantity(i.quantity))||
   new Set(items.map(i=>i.productId)).size!==items.length||
   typeof notes!=='string'||notes.length>240||typeof outputLot!=='string'||outputLot.length>80||typeof expiryDate!=='string'||
   (taskId!==null&&(typeof taskId!=='string'||!/^[A-Za-z0-9]{20}$/.test(taskId))))return send(res,400,'Revise os insumos realmente utilizados.');
  const ref=runs.doc(requestId);
  const payloadHash=createHash('sha256').update(JSON.stringify({recipeId,portions,items,notes,taskId,outputLot,expiryDate})).digest('hex');
  let duplicate=false;
  await db.runTransaction(async tx=>{
   const recipeRef=recipes.doc(recipeId),actorRef=db.doc('memberships/'+actor.uid);
   const productRefs=items.map(i=>unit.collection('products').doc(i.productId));
   const balanceRefs=items.map(i=>unit.collection('physicalBalances').doc(i.productId));
   const now=new Date();
   const today=restaurantDay(now);
   const [a,recipe,existing,task,...docs]=await Promise.all([tx.get(actorRef),tx.get(recipeRef),tx.get(ref),readProductionTask(tx,unit,today,taskId),
    ...productRefs.map(p=>tx.get(p)),...balanceRefs.map(b=>tx.get(b))]);
   if(!a.exists||a.data().status!=='active'||a.data().unitId!==member.unitId||
     !['admin','manager','submanager','cook','auxiliar'].includes(a.data().role))throw Error('FORBIDDEN');
   await requireRoleAction(tx,unit,a.data(),'production.record');
   if(existing.exists){
    if(existing.data().payloadHash!==payloadHash||existing.data().actorUid!==actor.uid)throw Error('CONFLICT');
    duplicate=true;return;
   }
   if(!recipe.exists||recipe.data().active!==true)throw Error('RECIPE_NOT_FOUND');
   if(taskId&&(!task?.exists||task.data().recipeId!==recipeId||!['pending','partial'].includes(task.data().status)))throw Error('TASK_NOT_PENDING');
   if(recipe.data().stockEffect==='portion_same_product')throw Error('INVALID_TRANSFORMATION');
   if(recipe.data().preparationConfig?.extraOutputProductIds?.length)throw Error('MULTI_OUTPUT');
   const recipeData=recipe.data(),productDocs=docs.slice(0,items.length),balanceDocs=docs.slice(items.length);
   const transformed=Boolean(recipeData.outputProductId);
   const outputRef=transformed?unit.collection('products').doc(recipeData.outputProductId):null;
   const outputBalanceRef=transformed?unit.collection('physicalBalances').doc(recipeData.outputProductId):null;
   const [outputDoc,outputBalanceDoc]=transformed?await Promise.all([tx.get(outputRef),tx.get(outputBalanceRef)]):[null,null];
   if(transformed&&(!outputDoc.exists||!isOperationalProduct(outputDoc.data())))throw Error('INVALID_OUTPUT');
   const outputCatalog=transformed&&outputDoc.data().catalogId?await tx.get(db.collection('productCatalog').doc(outputDoc.data().catalogId)):null;
   if(productDocs.some(p=>!p.exists||!isOperationalProduct(p.data()))||balanceDocs.some(b=>!b.exists))throw Error('MISSING_STOCK');
   if(productDocs.some(p=>p.data().catalogId==='alcatra'))throw Error('LEGACY_CUT');
   if(!validProductionSelection(recipeData.lines,items))
      throw Error('UNAUTHORIZED_SUBSTITUTE');
   if(transformed&&items.some((item,i)=>item.productId!==recipeData.lines[i].productId))throw Error('INVALID_TRANSFORMATION');
   // Fetch all lot snapshots and catalog definitions BEFORE any transaction writes.
   const centralDocs=await Promise.all(productDocs.map(p=>p.data().catalogId?
     tx.get(db.collection('productCatalog').doc(p.data().catalogId)):Promise.resolve(null)));
   const lots=await Promise.all(items.map((item,index)=>usesPhysicalLots(productDocs[index].data())?
    tx.get(unit.collection('physicalLots').doc(item.productId).collection('lots').orderBy('expiryDate').limit(101)):Promise.resolve(null)));
   const outputUnit=transformed?countUnit(outputDoc.data(),outputCatalog?.data()):'un';
   if(transformed&&recipeData.outputUnit&&recipeData.outputUnit!==outputUnit)throw Error('INVALID_OUTPUT');
   if(!validQuantity(portions,{unit:outputUnit}))throw Error('INVALID_UNIT_QUANTITY');
   const trackedOutput=transformed&&usesPhysicalLots(outputDoc.data());
   if(trackedOutput&&(!outputLot.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)||!Number.isFinite(Date.parse(expiryDate+'T12:00:00Z'))||new Date(expiryDate+'T12:00:00Z').toISOString().slice(0,10)!==expiryDate||expiryDate<today))throw Error('OUTPUT_LOT_REQUIRED');
   const outputLotRef=trackedOutput?unit.collection('physicalLots').doc(recipeData.outputProductId).collection('lots').doc(createHash('sha256').update(outputLot.trim()+'|'+expiryDate).digest('hex')):null;
   const outputLotDoc=outputLotRef?await tx.get(outputLotRef):null;
   if(outputLotDoc?.exists&&outputLotDoc.data().unit!==outputUnit)throw Error('INVALID_OUTPUT');
   if(recipeData.stockEffect==='measured_transformation'){
    const c=recipeData.preparationConfig;
    if(!c||c.type!=='transform'||!transformed||items.length!==1||items[0].productId!==c.sourceProductId||recipeData.outputProductId!==c.outputProductId||c.sourceProductId===c.outputProductId||!['un','porcao'].includes(outputUnit)||recipeData.lines[0].location!==c.location)throw Error('INVALID_TRANSFORMATION');
   }
   if(transformed){
    const unitMap=Object.fromEntries(productDocs.map((p,i)=>[items[i].productId,countUnit(p.data(),centralDocs[i]?.data())]));
    if(recipeData.stockEffect!=='measured_transformation'){
     const check=transformationPreview({...recipeData,outputUnit},portions,unitMap);
     if(!check.valid||check.inputs.some((x,i)=>x.productId!==items[i].productId||Math.abs(x.quantity-items[i].quantity)>0.000001))throw Error('INVALID_TRANSFORMATION');
    }
    if(outputBalanceDoc.exists&&balanceProblem({name:outputDoc.data().name,physicalUnit:outputUnit,physicalBalance:outputBalanceDoc.data()}))throw Error('INVALID_OUTPUT');
   }
   const updates=[],lotUpdates=[],used=[];
   for(let i=0;i<items.length;i++){
    const item=items[i],p=productDocs[i].data(),b=balanceDocs[i].data();
    const physicalUnit=countUnit(p,centralDocs[i]?.data());
    const sourceArea=recipeData.lines[i].location||(transformed?'reserva':'giro');
    const sourceField=sourceArea==='reserva'?'reserve':'rotation';
    if(balanceProblem({name:p.name,physicalUnit,physicalBalance:b}))throw Error('INVALID_STOCK');
    if(!validQuantity(item.quantity,{unit:physicalUnit})||b.unit!==physicalUnit||
      b[sourceField]<item.quantity||b.total<item.quantity)throw Error('INSUFFICIENT');
    const allocations=[];
    if(usesPhysicalLots(p)){
     const snap=lots[i];if(snap.size>100)throw Error('LOT_LIMIT');
     const list=snap.docs.map(d=>({id:d.id,...d.data()}));
     const totals=areaTotals(list);
     if(!totals||totals.reserva!==b.reserve||totals.giro!==b.rotation)throw Error('LOTS_NOT_READY');
     const parts=allocateFEFO(list,{area:sourceArea,quantity:item.quantity,today});
     if(!parts)throw Error('LOTS_NOT_READY');
     for(const part of parts){
      const d=snap.docs.find(d=>d.id===part.id),v=d.data();
      lotUpdates.push({ref:d.ref,data:{[sourceArea]:round(v[sourceArea]-part.quantity),
       availableQuantity:round(v.reserva+v.giro-part.quantity),updatedAt:new Date()}});
      allocations.push({lot:v.lot,expiryDate:v.expiryDate,quantity:part.quantity});
     }
    }
    updates.push({ref:balanceRefs[i],data:{[sourceField]:round(b[sourceField]-item.quantity),
     total:round(b.total-item.quantity),...(Number.isFinite(b.countedTotal)?{
      exitsSinceCount:round((b.exitsSinceCount||0)+item.quantity)}:{}),
     lastProductionId:requestId,lastMovementAt:new Date()}});
    used.push({productId:item.productId,productName:p.name,quantity:item.quantity,
     unit:physicalUnit,location:sourceArea,substituted:!recipeData.lines.some(l=>l.productId===item.productId),
     lots:allocations});
   }
   for(const x of lotUpdates)tx.update(x.ref,x.data);
   for(const x of updates)tx.update(x.ref,x.data);
   if(transformed){const b=outputBalanceDoc.data()||{reserve:0,rotation:0,total:0};tx.set(outputBalanceRef,{productId:recipeData.outputProductId,unit:outputUnit,rotation:b.rotation,reserve:round(b.reserve+portions),total:round(b.total+portions),...(Number.isFinite(b.countedTotal)?{entriesSinceCount:round((b.entriesSinceCount||0)+portions)}:{}),lastProductionId:requestId,lastMovementAt:now},{merge:true});}
   if(outputLotRef){const old=outputLotDoc.data()||{};tx.set(outputLotRef,{productId:recipeData.outputProductId,unit:outputUnit,lot:outputLot.trim(),expiryDate,reserva:round((old.reserva||0)+portions),giro:old.giro||0,availableQuantity:round((old.reserva||0)+(old.giro||0)+portions),updatedAt:now},{merge:true});}
   const record={stockEffect:recipeData.stockEffect||'transformation',recipeId,recipeName:recipeData.name,recipeVersion:recipeData.version,
    outputUnit,outputLot:outputLot.trim(),expiryDate,portions,items:used,outputProductId:recipeData.outputProductId||null,sourceArea:new Set(used.map(i=>i.location)).size===1?used[0].location:'mixed',destinationArea:transformed?'reserva':null,payloadHash,notes,actorUid:actor.uid,
    actorName:a.data().displayName||a.data().name||actor.name||actor.email||actor.uid,
    unitId:member.unitId,at:now};
   tx.create(ref,record);
   if(task){const progress=progressAfterProduction(task.data(),portions);
    tx.update(task.ref,{...progress,...(progress.status==='completed'?{completedAt:now}:{}),completedBy:actor.uid,productionRunId:requestId});}
   signalUnitChange(tx,db,member.unitId,['production', 'stock']);
   tx.create(db.collection('auditLogs').doc(),{event:'production.finished',unitId:member.unitId,
    operationId:requestId,actorUid:actor.uid,at:now,details:record});
  });
  return send(res,200,duplicate?'Produção já registrada.':'Produção registrada com os saldos atualizados.',{duplicate});
 }catch(e){
  if(e.message==='RECIPE_CYCLE')return send(res,409,'As fichas formam um ciclo de preparações. Revise as origens.');
  if(e.message==='RECIPE_GRAPH_LIMIT')return send(res,409,'Mais de cem fichas: revisão administrativa necessária.');
  const errors={MULTI_OUTPUT:[409,'Use Já fiz na Central de Produção para registrar todos os resultados do corte.'],ROLE_ACTION_DISABLED:[403,'A gestão desativou esta ação para o seu perfil nesta unidade.'],UNAUTHENTICATED:[401,'Faça login.'],OUTPUT_LOT_REQUIRED:[409,'Informe lote e validade reais do preparo final.'],FORBIDDEN:[403,'Sem permissão.'],PRODUCT_NOT_FOUND:[409,'Produto da receita não está ativo.'],
   LEGACY_CUT:[409,'Alcatra genérica é cadastro legado; selecione bife ou cubos de alcatra com contagem própria.'],
   INVALID_UNIT_QUANTITY:[409,'Peças devem ser inteiras; revise a quantidade da ficha técnica.'],
   RECIPE_NOT_FOUND:[404,'Preparação não encontrada.'],MISSING_STOCK:[409,'Faça a contagem física antes de produzir.'],
   UNAUTHORIZED_SUBSTITUTE:[409,'Produto não autorizado nesta ficha técnica.'],
   INSUFFICIENT:[409,'Saldo insuficiente no local de origem ou unidade incompatível.'],
   LOTS_NOT_READY:[409,'Concilie os lotes do ingrediente antes de confirmar a produção.'],
   LOT_LIMIT:[409,'Há muitos lotes para baixa automática.'],CONFLICT:[409,'Identificador já utilizado.'],
   INVALID_OUTPUT:[409,'Produto preparado ou unidade da ficha incompatível com o saldo físico. A gestão precisa revisar o catálogo, o saldo e os lotes antes de produzir.'],
   INVALID_STOCK:[409,'Saldo físico do ingrediente incompatível com a unidade do catálogo ou com os totais. Solicite conciliação à gestão.'],
   INVALID_TRANSFORMATION:[409,'Revise as quantidades e unidades de transformação da ficha técnica.'],
   TASK_NOT_PENDING:[409,'Tarefa inexistente, já concluída ou incompatível com a preparação.']};
  if(errors[e.message])return send(res,...errors[e.message]);
  if(sendQuotaError(res,e))return;console.error('Production:',e.message);return send(res,500,'Não foi possível registrar a produção.');
 }
}
