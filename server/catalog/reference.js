import {randomUUID} from 'node:crypto';
import {belongsToOperationalCatalog,usesPhysicalLots} from '../operations/catalog-identity.js';
import {configuredProduct} from '../operations/configured-product.js';
import {countUnit} from '../operations/logic.js';
import {send} from '../_lib.js';

const START='initial';
const ID=/^[a-f0-9]{40}$/;
const CURSOR=/^(?:initial|[a-f0-9-]{36})$/;
const HISTORY_LIMIT=16;
export const referenceRef=unit=>unit.collection('syncState').doc('catalogReference');
export const centralReferenceRef=db=>db.collection('syncState').doc('catalogReference');
export function markCentralCatalog(tx,db){tx.set(centralReferenceRef(db),{revision:randomUUID()});}
export function markProductReference(tx,unit,prior,ids){
 const state=prior.data()||{},revision=randomUUID(),from=state.revision||START;
 const history=[...(state.history||[]),{from,to:revision,ids:[...new Set(ids)]}].slice(-HISTORY_LIMIT);
 tx.set(referenceRef(unit),{revision,history});
}

export function changesSince(state,since){
 const target=state.revision||START;
 if(since===target)return [];
 const history=state.history||[],first=history.findIndex(s=>s.from===since);
 if(first<0)return null;
 let at=since;
 const ids=new Set();
 for(const step of history.slice(first)){
  if(step.from!==at||!Array.isArray(step.ids)||step.ids.some(id=>!ID.test(id)))return null;
  step.ids.forEach(id=>ids.add(id));
  at=step.to;
 }
 return at===target&&ids.size<=200?[...ids]:null;
}
export function productReference(id,raw,profile,central){
 const p=configuredProduct(raw,profile);
 return {id,name:p.name,category:p.category||null,status:p.status||null,unit:p.unit||null,physicalUnit:countUnit(p,central),
  aliases:(p.aliases||[]).filter(x=>typeof x==='string'),labelCategory:p.labelCategory||null,catalogId:p.catalogId||null,
  operationalCatalogVersion:p.operationalCatalogVersion||null,trackExpiry:p.trackExpiry===true,lotTrackingMode:usesPhysicalLots(p)?'per_lot':p.lotTrackingMode||null,
  portionWeight:p.portionWeight??null,weightUnit:p.weightUnit||null,source:p.source||null,profile:p.profile?{controlMode:p.profile.controlMode||null,countUnit:p.profile.countUnit||null}:null,operationalUnitOverride:p.operationalUnitOverride||null,
  receivingUnitOverride:p.receivingUnitOverride||null,minStock:p.minStock??null};
}
async function findReferences(reader,db,unit,docs){
 const products=docs.filter(d=>d.exists&&belongsToOperationalCatalog(d.data()));
 if(!products.length)return [];
 const centralIds=[...new Set(products.map(d=>d.data().catalogId).filter(Boolean))];
 const [profiles,central]=await Promise.all([
  reader.getAll(...products.map(d=>unit.collection('operationalProfiles').doc(d.id))),
  centralIds.length?reader.getAll(...centralIds.map(id=>db.collection('productCatalog').doc(id))):[]
 ]);
 const byProfile=new Map(profiles.map(d=>[d.id,d.data()])),byCentral=new Map(central.map(d=>[d.id,d.data()]));
 return products.map(d=>productReference(d.id,d.data(),byProfile.get(d.id),byCentral.get(d.data().catalogId)))
  .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
}
export async function readProductReference(req,res,{db,unit,actor,member}){
 const {since,centralSince}=req.body;
 if(since!==undefined&&(typeof since!=='string'||!CURSOR.test(since))||centralSince!==undefined&&(typeof centralSince!=='string'||!CURSOR.test(centralSince)))
  return send(res,400,'Revisão de catálogo inválida.');
 // Authorize the projection at the same consistent snapshot as its revision and rows.
 const result=await db.runTransaction(async reader=>{
  const [current,local,central]=await reader.getAll(db.doc('memberships/'+actor.uid),referenceRef(unit),centralReferenceRef(db));
  const currentMember=current.data();
  if(!currentMember||currentMember.status!=='active'||currentMember.unitId!==unit.id||currentMember.role!==member.role)return {status:403};
  const state=local.data()||{},cursor=state.revision||START,centralCursor=central.data()?.revision||START;
  const changed=centralSince===centralCursor&&since!==undefined?changesSince(state,since):null;
  if(changed?.length===0)return {status:200,cursor,centralCursor,unchanged:true};
  const collection=unit.collection('products');
  const docs=changed?await reader.getAll(...changed.map(id=>collection.doc(id))):(await reader.get(collection.limit(201))).docs;
  if(docs.length>200)return {status:409};
  const products=await findReferences(reader,db,unit,docs);
  const ids=new Set(products.map(p=>p.id));
  return {status:200,cursor,centralCursor,products,...(changed?{delta:true,removed:changed.filter(id=>!ids.has(id))}:{})};
 },{readOnly:true});
 if(result.status!==200)return send(res,result.status,result.status===403?'Vínculo ativo necessário.':'Catálogo acima do limite de 200 itens.');
 const {status,...data}=result;
 return send(res,200,'Referência de produtos consultada.',{protocol:1,unitId:unit.id,role:member.role,...data});
}
