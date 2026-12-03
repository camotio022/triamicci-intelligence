import React,{useEffect,useState} from 'react';
import {historyQuantity} from './operation-time.js';
export default function SameProductPortioning({recipe,call,management,onSaved,taskId=null}){
 const [stock,setStock]=useState(null),[quantity,setQuantity]=useState(''),[notes,setNotes]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[requestId,setRequestId]=useState(null),[reviewWeight,setReviewWeight]=useState(''),[reviewConfirmed,setReviewConfirmed]=useState(false);
 const load=async()=>{try{const r=await call('/api/production/manage','portionStatus',{recipeId:recipe.id});setStock(r);setError('');}catch(e){setStock(null);setError(e.message)}};
 useEffect(()=>{load();},[recipe]);
 const portions=Number(quantity);
 const requestedWeight=Math.round(portions*recipe.portionSize*1000)/1000;
 const exceedsAvailable=stock?.ready&&requestedWeight>stock.unmarkedWeight;
 const canSubmit=stock?.ready&&Number.isInteger(portions)&&portions>=1&&portions<=10000&&!exceedsAvailable&&confirmed&&!busy;
 const submit=async e=>{e.preventDefault();if(!canSubmit)return;setBusy(true);const id=requestId||crypto.randomUUID();setRequestId(id);try{const r=await call('/api/production/manage','finishPortioning',{recipeId:recipe.id,requestId:id,portions,notes,taskId});setQuantity('');setConfirmed(false);setRequestId(null);await load();await onSaved(r.message);}catch(e){setError(e.message)}finally{setBusy(false)}};
 const review=async e=>{e.preventDefault();if(busy||!reviewConfirmed||!stock?.basis)return;setBusy(true);try{const r=await call('/api/production/manage','reconcilePortioning',{recipeId:recipe.id,requestId:crypto.randomUUID(),portionedWeight:Number(reviewWeight),expectedBasis:stock.basis});setReviewWeight('');setReviewConfirmed(false);await load();await onSaved(r.message);}catch(e){setError(e.message)}finally{setBusy(false)}};
 return <section aria-label="Porcionar o mesmo insumo" className="stock-action-form"><p className="v3-info">Temperar e porcionar o mesmo insumo. O estoque total não aumenta nem diminui; o peso já porcionado é identificado separadamente.</p>{error&&<p role="alert" className="v3-error">{error}</p>}{!stock&&!error&&<p role="status">Consultando saldo disponível…</p>}
 {stock?.ready&&<form className="stock-action-form ti-production-lote-form" onSubmit={submit}>
  <div className="ti-production-lote-fields">
   <label>Quantidade de porções feitas<input aria-label="Quantidade de porções feitas" type="number" min="1" max="10000" step="1" required value={quantity} onChange={e=>{setQuantity(e.target.value);setConfirmed(false);setRequestId(null)}}/></label>
   <label>Observações do porcionamento<input maxLength={240} value={notes} onChange={e=>{setNotes(e.target.value);setConfirmed(false);setRequestId(null)}}/></label>
   {exceedsAvailable&&<p role="alert" className="v3-error">Para {portions} porções, são necessários {historyQuantity(requestedWeight,stock.unit)}. Há {historyQuantity(stock.unmarkedWeight,stock.unit)} ainda não porcionados neste local.</p>}
   <button type="button" className="ti-production-lote-review" disabled={busy||exceedsAvailable} onClick={e=>{const form=e.currentTarget.form;if(form?.reportValidity())form.querySelector('.ti-production-lote-preview h3')?.focus();}}>Revisar registro</button>
  </div>
  <section className="ti-production-lote-preview" aria-label="Prévia do estoque">
   <h3 tabIndex={-1}>Prévia do estoque</h3>
   <p className="ti-production-lote-hint"><strong>Saldo total preservado.</strong> O registro só identifica o peso já porcionado.</p>
   <ul className="ti-production-lote-movements"><li><span className="ti-production-lote-flag is-entry">Marcação</span><div><strong>{recipe.name}</strong><small>{stock.location==='reserva'?'Reserva':'Giro'}</small></div><b>{portions>0?historyQuantity(requestedWeight,stock.unit):'A informar'}</b></li></ul>
   <div className="ti-production-lote-balance"><p className="ti-production-lote-hint">Saldo total: {historyQuantity(stock.total,stock.unit)}</p><p className="ti-production-lote-hint">Já marcado como porcionado: {historyQuantity(stock.portionedWeight,stock.unit)}</p><p className="ti-production-lote-hint">Disponível para porcionar: {historyQuantity(stock.unmarkedWeight,stock.unit)}</p></div>
   <p className="ti-production-lote-notice">Porção padrão: {recipe.preparationConfig.portionWeight} {recipe.preparationConfig.weightUnit}. Se já houver porções físicas sem registro, peça à gestão para conferi-las antes de continuar.</p>
   <label className="production-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Conferi as porções feitas e não estou repetindo um registro anterior.</label>
   <button className="stock-action-save" type="submit" disabled={!canSubmit}>{busy?'Registrando...':'Registrar porcionamento'}</button>
  </section>
 </form>}
 {stock&&!stock.ready&&<p role="alert" className="v3-info">{stock.reason}</p>}
 {management&&stock?.basis&&<details><summary>Conferir peso já porcionado neste local</summary><form className="stock-action-form" onSubmit={review}><p>Informe o peso total que já está fisicamente porcionado, incluindo os registros anteriores. Esta conferência não muda o saldo físico total.</p><label>Peso total já porcionado ({stock.unit})<input type="number" min="0" max={stock.total} step="0.001" required value={reviewWeight} onChange={e=>{setReviewWeight(e.target.value);setReviewConfirmed(false)}}/></label><label className="production-confirm"><input type="checkbox" checked={reviewConfirmed} onChange={e=>setReviewConfirmed(e.target.checked)}/>Conferi fisicamente o peso porcionado deste insumo no local indicado.</label><button type="submit" disabled={busy||!reviewConfirmed}>Confirmar conferência do porcionamento</button></form></details>}
 </section>;
}
