import {configuredProduct} from '../operations/configured-product.js';
import {isOperationalProduct} from '../operations/catalog-identity.js';
import {countUnit} from '../operations/logic.js';

export function balanceProblem(product){
 const b=product?.physicalBalance;
 if(!b)return null; // Cadastro/planejamento não inventam uma contagem inicial.
 const unit=product.physicalUnit||countUnit(product);
 if(b.unit!==unit)return `${product.name||'Produto'}: saldo em ${b.unit||'unidade não informada'} e cadastro em ${unit}. Revise a unidade e concilie o saldo e os lotes antes de produzir.`;
 if(!['reserve','rotation','total'].every(k=>Number.isFinite(b[k])&&b[k]>=0)||Math.abs(b.total-b.reserve-b.rotation)>.001)return `${product.name||'Produto'}: saldo físico inconsistente; solicite conciliação à gestão.`;
 return null;
}
export function recipeAvailability(recipe,products){
 const errors=[];
 if(recipe.active!==true)errors.push('Preparação em revisão ou arquivada.');
 const ids=[...new Set([...(recipe.lines||[]).flatMap(l=>[l.productId,...(l.substitutes||[])]),...(recipe.preparationConfig?.extraOutputProductIds||[]),recipe.outputProductId].filter(Boolean))];
 for(const id of ids){
  const p=products.find(p=>p.id===id);
  if(!p||!isOperationalProduct(p)){errors.push(`${p?.name||'Insumo vinculado'}: indisponível no catálogo operacional desta unidade.`);continue;}
  // Cadastro e planejamento independem dos saldos físicos; a execução valida a contagem.
 }
 const output=products.find(p=>p.id===recipe.outputProductId);
 if(output&&recipe.stockEffect!=='portion_same_product'&&recipe.outputUnit&&recipe.outputUnit!==(output.physicalUnit||countUnit(output)))errors.push('A unidade de saída da ficha mudou no catálogo. Revise e ative novamente a preparação.');
 return {available:errors.length===0,errors};
}
// Apenas dependências das fichas desta página, deduplicadas. Não cria listeners.
export async function recipeProducts(db,root,recipes,productDocs,reader=db){
 const ids=new Set(recipes.flatMap(r=>[...(r.lines||[]).flatMap(l=>[l.productId,...(l.substitutes||[])]),...(r.preparationConfig?.extraOutputProductIds||[]),r.outputProductId].filter(Boolean)));
 const docs=productDocs.filter(d=>ids.has(d.id));
 const catalogIds=[...new Set(docs.map(d=>d.data().catalogId).filter(Boolean))];
 const [catalogs,balances,profiles]=await Promise.all([
  catalogIds.length?reader.getAll(...catalogIds.map(id=>db.collection('productCatalog').doc(id))):[],
  docs.length?reader.getAll(...docs.map(d=>root.collection('physicalBalances').doc(d.id))):[],
  docs.length?reader.getAll(...docs.map(d=>root.collection('operationalProfiles').doc(d.id))):[]
 ]);
 const catalogMap=new Map(catalogs.map(d=>[d.id,d.data()]));
 return docs.map((d,i)=>{const p=configuredProduct(d.data(),profiles[i]?.data());return {id:d.id,...p,physicalUnit:countUnit(p,catalogMap.get(p.catalogId)),physicalBalance:balances[i]?.data()||null};});
}

// Recipe projections only need catalog identity and units, never inventory balances.
export async function lightRecipeProducts(db,root,recipes){
 const ids=[...new Set(recipes.flatMap(r=>[...(r.lines||[]).flatMap(l=>[l.productId,...(l.substitutes||[])]),...(r.preparationConfig?.extraOutputProductIds||[]),r.outputProductId].filter(Boolean)))];
 if(!ids.length)return [];
 // The number of recipes is bounded by the callers; chunk batched reads for broad units.
 async function fetch(collection,keys){
  const docs=[];
  for(let i=0;i<keys.length;i+=150)docs.push(...await db.getAll(...keys.slice(i,i+150).map(id=>collection.doc(id))));
  return docs;
 }
 const [raw,profiles]=await Promise.all([fetch(root.collection('products'),ids),fetch(root.collection('operationalProfiles'),ids)]);
 const present=raw.filter(d=>d.exists),profileMap=new Map(profiles.map(d=>[d.id,d.data()]));
 const definitions=await fetch(db.collection('productCatalog'),[...new Set(present.map(d=>d.data().catalogId).filter(Boolean))]);
 const central=new Map(definitions.map(d=>[d.id,d.data()]));
 return present.map(d=>{const p=configuredProduct(d.data(),profileMap.get(d.id));return {id:d.id,...p,physicalUnit:countUnit(p,central.get(d.data().catalogId))};});
}
