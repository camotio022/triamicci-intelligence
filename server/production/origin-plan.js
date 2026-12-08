import {validQuantity} from '../operations/logic.js';
import {balanceProblem} from './readiness.js';
import {areaTotals,allocateFEFO} from '../operations/lot-logic.js';

export const round=x=>Math.round(x*1000)/1000;
export const fieldFor=area=>area==='reserva'?'reserve':area==='giro'?'rotation':null;
const expOk=(v,today)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T12:00:00Z'))&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v&&v>=today;
const fail=(message)=>({ok:false,message});
// Pure plan; all quantities come from a server-validated catalogue. No partial writes.
export function planKitchenMovement({items,outputs,stock,today}){
 const products=new Map(),lots=new Map(),origins=[],destinations=[];
 const setup=id=>{
  const p=stock.get(id);if(!p)return null;
  if(!products.has(id)){
   const b=p.balance;
   if(b&&balanceProblem({physicalBalance:b,physicalUnit:p.unit}))return null;
   if(p.tracked&&(!p.lots||p.lots.length>100))return null;
   if(p.tracked&&p.lots.length){
    const totals=areaTotals(p.lots);
    if(!totals||!b||totals.reserva!==b.reserve||totals.giro!==b.rotation||p.lots.some(l=>l.unit!==p.unit||!/^\d{4}-\d{2}-\d{2}$/.test(l.expiryDate||'')))return null;
    for(const l of p.lots)lots.set(id+'/'+l.id,{...l,productId:id});
   }else if(p.tracked&&b?.total>0)return null;
   products.set(id,{id,p,b:{...(b||{unit:p.unit,reserve:0,rotation:0,total:0})},in:0,out:0});
  }
  return products.get(id);
 };
 for(const entry of items){
  if(entry.quantity===null)return fail('Falta medir a quantidade retirada.');
  if(entry.kind==='unknown')return fail('Falta confirmar a origem do insumo.');
  const x=setup(entry.productId);if(!x)return fail('Concilie a unidade, o saldo e os lotes do insumo.');
  const area=entry.area,field=fieldFor(area),amount=entry.quantity;
  if(!field||!validQuantity(amount,{unit:x.p.unit})||amount<=0)return fail('Quantidade ou local de origem inválido.');
  if(entry.kind==='receipt'&&entry.receipt?.status!=='approved')return fail('A entrega informada ainda não foi confirmada.');
  if(x.b[field]<amount)return fail('Saldo insuficiente no local de origem.');
  // An independent portion counter must not be consumed as loose raw stock.
  const marked=x.p.portioning?.[area];
  if(marked?.weight>0 && (marked.unit!==x.p.unit||marked.basis!==x.p.basis||marked.weight>x.b[field]-amount))return fail('A gestão precisa conferir o peso já porcionado neste local.');
  const allocations=[];
  if(x.p.tracked){
   const current=[...lots.values()].filter(y=>y.productId===entry.productId);
   const wanted=entry.lotId?current.filter(l=>l.id===entry.lotId):current;
   const parts=allocateFEFO(wanted,{area,quantity:amount,today});if(!parts)return fail('Lote indisponível, vencido ou com saldo insuficiente.');
   for(const part of parts){const l=lots.get(entry.productId+'/'+part.id);l[area]=round(l[area]-part.quantity);l.dirty=true;allocations.push({id:l.id,lot:l.lot,expiryDate:l.expiryDate,quantity:part.quantity});}
  }
  x.b[field]=round(x.b[field]-amount);x.b.total=round(x.b.total-amount);x.out=round(x.out+amount);
  origins.push({productId:entry.productId,productName:x.p.name,unit:x.p.unit,location:area,quantity:amount,receiptId:entry.receiptId||null,lots:allocations});
 }
 for(const output of outputs){
  const x=setup(output.productId),area=output.area||'reserva',field=fieldFor(area),amount=output.quantity;
  if(!x||!field||!validQuantity(amount,{unit:x.p.unit})||amount<=0)return fail('Confira o rendimento e as unidades dos produtos preparados.');
  if(x.p.tracked){
   if(!output.lot?.trim()||!output.lotId||!expOk(output.expiryDate,today))return fail('Informe lote e validade do produto preparado.');
   const key=output.productId+'/'+output.lotId;
   const l=lots.get(key)||{id:output.lotId,productId:output.productId,unit:x.p.unit,lot:output.lot,expiryDate:output.expiryDate,reserva:0,giro:0};
   l[area]=round(l[area]+amount);l.dirty=true;lots.set(key,l);
  }
  x.b[field]=round(x.b[field]+amount);x.b.total=round(x.b.total+amount);x.in=round(x.in+amount);
  destinations.push({productId:output.productId,productName:x.p.name,unit:x.p.unit,location:area,quantity:amount,lot:output.lot||null,expiryDate:output.expiryDate||null});
 }
 return {ok:true,balances:[...products.values()],lots:[...lots.values()].filter(x=>x.dirty),origins,destinations};
}
