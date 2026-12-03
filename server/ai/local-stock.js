import {belongsToOperationalCatalog} from '../operations/catalog-identity.js';
import {configuredProduct} from '../operations/configured-product.js';
import {countUnit} from '../operations/logic.js';
import {STOCK_UNITS} from '../operations/unit-engine.js';

// Equivalent to the catalog's current read bound; only read the matched balance.
const LIMIT=200;
const stockWords=/\b(estoque|saldos?|giro|reserva|quantidade|insumos?|produto|quanto|tem|disponivel)\b/;
const stockContext=/\b(?:saldo|saldos|estoque|giro|reserva|quanto (?:tem|resta|sobrou)|quantidade de)\b/;
const referenceWords=/\b(?:(?:desse|deste|nesse|neste|do mesmo|mesmo|dessa|desta|nessa|nesta|da mesma) (?:produto|insumo|item|coisa)|dele|dela|desse mesmo|desse item)\b/;
const normalize=(value='')=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
const exactNames=(row)=>[row.name,row.profile?.displayName,...(Array.isArray(row.aliases)?row.aliases:[]),...(Array.isArray(row.profile?.aliases)?row.profile.aliases:[])].filter(x=>typeof x==='string'&&x.trim());
const number=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;
const printable=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});
const clarification={answer:'Qual insumo você quer consultar no estoque? Informe o nome cadastrado.',card:null};
const stamp=value=>{
 const d=value instanceof Date?value:value?.toDate?.()??(typeof value==='string'?new Date(value):null);
 return d&&Number.isFinite(d.getTime())?d:null;
};
function targetPhrase(message){
 const quoted=String(message).match(/["“]([^"”]{2,100})["”]/);
 if(quoted)return normalize(quoted[1]);
 const n=normalize(message);
 const tail=n.match(/\b(?:chamad[oa]|(?:saldo|quantidade)(?: (?:atual|total|registrad[oa]|de estoque))* (?:de|do|da)|quanto (?:tem|resta|sobrou)(?:os)?(?: de)?|quanto (?:de|do|da)|(?:tem|ha|existe) (?:o produto|o item|o insumo))\s+(.+)/)?.[1]??n.match(/^(?:tem|ha|existe)\s+(.+)/)?.[1];
 if(!tail)return '';
 const t=tail.split(/\s+(?:(?:so|apenas|somente)\s+)?(?:na|no|nas|nos|da|do)\s+(?:minha unidade|unidade|estoque|giro|reserva)\b|\s+(?:quanto|informe|separe|mostre|agora|hoje|por area|em estoque)\b/)[0].trim();
 const clean=t.replace(/^(?:o|a|do|da|de)\s+/,'');
 return /^(?:giro|reserva|estoque|total|produto|insumo|item)(?: e (?:giro|reserva))?$/.test(clean)?'':clean;
}
function matchProducts(rows,message){
 const q=normalize(message);
 const phrase=targetPhrase(message);
 const names=rows.flatMap(row=>row.names.map(name=>({row,name})));
 const exact=names.filter(x=>x.name&&(x.name===phrase||x.name===q));
 if(exact.length)return [...new Map(exact.map(x=>[x.row.doc.id,x.row])).values()];
 // Don't silently substitute a real product for an unmatched explicit name.
 if(phrase&&!/\b(e|ou)\b/.test(phrase))return [];
 const padded=' '+(phrase||q)+' ';
 const spans=names.flatMap(({name,row})=>{
  if(!name)return [];
  const needle=' '+name+' ', hits=[];
  for(let i=padded.indexOf(needle);i>=0;i=padded.indexOf(needle,i+1))hits.push({start:i,end:i+needle.length,row});
  return hits;
 });
 const maximal=spans.filter(x=>!spans.some(y=>y.start<=x.start&&y.end>=x.end&&(y.start<x.start||y.end>x.end)));
 return [...new Map(maximal.map(x=>[x.row.doc.id,x.row])).values()];
}
export function summarizeLocalBalance(product,balance,catalog){
 const candidate=countUnit(product,catalog);
 const unit=STOCK_UNITS.includes(candidate)?candidate:null;
 const compatible=unit&&balance?.unit===unit;
 const hasValue=compatible&&balance&&balance.quality!=='NOT_COUNTED';
 const partial=hasValue&&balance.quality==='PARTIAL_LOCATION_COUNT';
 // The ledger initializes the uncounted area to zero during a partial count;
 // don't expose that placeholder as a confirmed zero.
 const area=(field,legacy)=>hasValue&&(!partial||balance.lastCountAtByArea?.[legacy]||balance.countSessions?.[legacy])?number(balance[field]):null;
 const reserve=area('reserve','reserva'),rotation=area('rotation','giro');
 let total=hasValue&&(!partial||reserve!==null&&rotation!==null)?number(balance.total):null;
 if(total!==null&&reserve!==null&&rotation!==null&&Math.abs(total-reserve-rotation)>0.001)total=null;
 const counted=stamp(balance?.at),moved=stamp(balance?.lastMovementAt);
 const known=[total,reserve,rotation].some(x=>x!==null);
 const source=!known?'Saldo não confirmado':partial?'Conferência parcial':
  balance.quality==='ESTIMATED_BY_MOVEMENTS'||(counted&&moved&&moved>counted)?'Saldo calculado por movimentos':
  'Último saldo registrado';
 return {unit,total,reserve,rotation,source};
}
export async function localStock(db,member,message,{previousMessages=[]}={}){
 const query=normalize(message);
 if(!member?.unitId||!query)return clarification;
 const reference=referenceWords.test(query);
 const currentPhrase=targetPhrase(message);
 if(!stockWords.test(query)&&!reference)return clarification;
 const previous=reference?Array.isArray(previousMessages)?previousMessages.slice(-6).reverse().find(m=>m?.role==='user'&&typeof m.text==='string')?.text:'':'';
 const unit=db.collection('units').doc(member.unitId);
 const snap=await unit.collection('products').limit(LIMIT+1).get();
 const rows=snap.docs.slice(0,LIMIT).filter(doc=>{const p=doc.data();return belongsToOperationalCatalog(p)&&p.status==='active'}).map(doc=>({doc,names:[...new Set(exactNames(doc.data()).map(normalize))]}));
 if(snap.size>LIMIT)return {answer:'Não consegui confirmar o insumo: o catálogo é maior que o limite desta consulta. Confira o nome no módulo Estoque.',card:null};
 const search=reference&&!currentPhrase?previous:message;
 if(!search||(reference&&!currentPhrase&&!stockContext.test(normalize(search))))return clarification;
 const matches=matchProducts(rows,search);
 if(matches.length>1){
  const suggest=matches.slice(0,4).map(x=>x.doc.data().profile?.displayName||x.doc.data().name).join(', ');
  return {answer:'Encontrei mais de um insumo possível: '+suggest+'. Qual deles você quer consultar?',card:null};
 }
 if(!matches.length)return currentPhrase&&!reference?{answer:'Não encontrei esse insumo no catálogo ativo da unidade. Confira o nome cadastrado.',card:null}:clarification;
 const {doc}=matches[0],raw=doc.data();
 const [balance,profile,catalog]=await Promise.all([
  unit.collection('physicalBalances').doc(doc.id).get(),
  unit.collection('operationalProfiles').doc(doc.id).get(),
  raw.catalogId?db.collection('productCatalog').doc(raw.catalogId).get():null
 ]);
 const product=configuredProduct(raw,profile?.data());
 const title=(product.name||'Insumo').slice(0,120);
 const card={type:'stock',title,...summarizeLocalBalance(product,balance?.data(),catalog?.data())};
 const f=v=>v===null?'não confirmado':printable.format(v)+' '+card.unit;
 return {answer:title+': Reserva '+f(card.reserve)+'; Giro '+f(card.rotation)+'; total '+f(card.total)+'. '+card.source+'.',card};
}
