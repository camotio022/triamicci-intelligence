import {preparationCursorRef,preparationCursor} from './preparation-cursor.js';
import {canUseAction} from '../permissions/role-control-store.js';
import {readOperationalCatalog} from '../operations/read-catalog.js';
import {recipeAvailability,recipeProducts,lightRecipeProducts} from './readiness.js';
import {send} from '../_lib.js';
import {isManagement} from '../permissions/v31-policy.js';
const iso=x=>x?.toDate?.()?.toISOString?.()||null;
const clean=d=>({id:d.id,...d.data(),at:iso(d.data().at),updatedAt:iso(d.data().updatedAt)});
const activeView=({configurationDraft,draftVersion,draftUpdatedBy,draftUpdatedAt,...active})=>active;
function recipeResponse(docs,products,member){
 const reviewed=docs.filter(d=>!d.data().archivedAt&&(d.data().preparationConfig||d.data().configurationDraft)).map(d=>({...clean(d),...recipeAvailability(d.data(),products)}));
 return {recipes:reviewed.filter(r=>r.available&&r.preparationConfig).map(activeView),blockedRecipes:reviewed.filter(r=>r.active===true&&(!r.available||!r.preparationConfig)).map(r=>({id:r.id,name:r.name,errors:r.errors})),...(isManagement(member.role)?{reviewRecipes:reviewed}:{})};
}
export async function productionHistory(res,unit){
 const runs=await unit.collection('productionRuns').orderBy('at','desc').limit(30).get();
 return send(res,200,'Histórico de produção consultado.',{runs:runs.docs.map(clean)});
}
export async function preparationWorkspace(req,res,{db,unit,member}){
 const {since}=req.body||{};
 if(since!==undefined&&(typeof since!=='string'||!/^(initial|[a-f0-9-]{36})$/.test(since)))return send(res,400,'Versão de sincronização inválida.');
 // Record the revision before reading business data; a concurrent later commit
 // cannot cause an unseen revision to be acknowledged by this response.
 const state=await preparationCursorRef(unit).get(),{recipeId,previous,wasActive}=state.data()||{},cursor=preparationCursor(state);
 if(since===cursor)return send(res,200,'Fichas já atualizadas.',{cursor,unchanged:true});
 if(since===previous&&recipeId){
  const one=await unit.collection('productionRecipes').doc(recipeId).get();
  const docs=one.exists&&!one.data().archivedAt&&(isManagement(member.role)||one.data().active===true)?[one]:[];
  const products=await lightRecipeProducts(db,unit,docs.map(d=>d.data()));
  const visible=docs.length||wasActive||isManagement(member.role);
  return send(res,200,'Ficha atualizada.',{cursor,delta:true,...(visible?{changedId:recipeId}:{}),...recipeResponse(docs,products,member)});
 }
 const snap=await unit.collection('productionRecipes').orderBy('name').limit(101).get();
 if(snap.size>100)return send(res,409,'Limite de cem preparações atingido.');
 const docs=snap.docs.filter(d=>!d.data().archivedAt&&(isManagement(member.role)||d.data().active===true));
 const products=await lightRecipeProducts(db,unit,docs.map(d=>d.data()));
 return send(res,200,'Fichas atualizadas.',{cursor,...recipeResponse(docs,products,member)});
}
// Authenticated dispatcher owns the tenant; only read composition lives here.
export default async function productionWorkspace(req,res,{db,unit,member}){
 const recipes=unit.collection('productionRecipes'),runs=unit.collection('productionRuns');
   const referenceOnly=req.body?.catalogReferenceOnly===true&&process.env.PRODUCTION_48_ENABLED!=='false';
   const includeProducts=req.body?.includeProducts===true&&!referenceOnly;
   const cursor=preparationCursor(await preparationCursorRef(unit).get());
   const [r,p,available]=await Promise.all([recipes.orderBy('name').limit(100).get(),req.body?.omitRuns===true?null:runs.orderBy('at','desc').limit(30).get(),referenceOnly?null:includeProducts?readOperationalCatalog(db,unit):unit.collection('products').limit(201).get()]);
   if(available?.tooLarge||available?.size>200)return send(res,409,'Catálogo acima do limite desta consulta.');
   const products=referenceOnly?await lightRecipeProducts(db,unit,r.docs.map(d=>d.data())):includeProducts?available.contextProducts:await recipeProducts(db,unit,r.docs.filter(d=>d.data().active===true).map(d=>d.data()),available.docs);
   return send(res,200,'Produção carregada.',{cursor,...(referenceOnly?{referenceOnly:true}:{}),productionWorkflow:process.env.PRODUCTION_48_ENABLED==='false'?null:48,canRecordProduction:await canUseAction(unit,member,'production.record'),...(includeProducts?{products:available.products}:{}),...recipeResponse(r.docs,products,member),runs:p?.docs.map(clean)||[]});
}
