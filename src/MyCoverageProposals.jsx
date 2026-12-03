import CoverageMiniatures from './CoverageMiniatures.jsx';
import useAppConfirmation from './useAppConfirmation.jsx';
import {apiFetch} from './api-fetch.js';
import {useUnitLive} from './useUnitLive.js';
import React,{useEffect,useState} from 'react';
import {sessionAuth as auth} from './firebase.js';
import {pastProposal} from './operation-time.js';
import {useOperationDay} from './useOperationDay.js';
export default function MyCoverageProposals({unitId}){
 const {askConfirmation,confirmationSheet}=useAppConfirmation();
 const today=useOperationDay();
 const [canRequest,setCanRequest]=useState(true);
 const [items,setItems]=useState([]),[scheduled,setScheduled]=useState([]),[requests,setRequests]=useState([]),[requestKind,setRequestKind]=useState('coverage'),[requestDate,setRequestDate]=useState(''),[requestReason,setRequestReason]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState('');
 async function api(action,extra={}){const token=await auth.currentUser?.getIdToken();if(!token)throw Error('Sessão expirada');const r=await apiFetch('/api/coverage/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,...extra})});const d=await r.json();if(!r.ok)throw Error(d.message);return d;}
 async function load(){try{const d=await api('myProposals');setItems(d.proposals||[]);setRequests(d.requests||[]);setCanRequest(d.canRequestChange!==false);setError('')}catch(e){setError(e.message)}}
 async function loadSchedule(){
  try{
   const token=await auth.currentUser?.getIdToken();if(!token)return;
   const r=await apiFetch('/api/members/manage',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({module:'schedules',action:'mine'})});
   if(!r.ok)return;
   const d=await r.json();setScheduled((d.schedules||[]).flatMap(s=>s.coverageAssignments||[]).filter(r=>r.status==='fixed_planned'));
  }catch{setScheduled([]);}
 }
 useUnitLive(unitId,()=>Promise.all([load(),loadSchedule()]),{domains:['coverage','schedules']});

 async function sendRequest(e){e.preventDefault();if(busy||!canRequest)return;setBusy('request');setError('');setNotice('');try{const d=await api('requestChange',{kind:requestKind,date:requestDate,reason:requestReason.trim()});setNotice(d.message);setRequestReason('');setRequestDate('');await load()}catch(e){setError(e.message)}finally{setBusy('')}}
 async function respond(id,decision){if(!await askConfirmation(decision==='accepted'?'Confirmar aceite desta proposta?':'Recusar esta proposta?'))return;setBusy(id);try{await api('respond',{id,decision});await load()}catch(e){setError(e.message)}finally{setBusy('')}}
 const active=p=>!pastProposal(p,today)&&['pending_acceptance','pending_approval','accepted','approved'].includes(p.status);
 const current=items.filter(active),past=items.filter(p=>!active(p)&&!['completed','paid'].includes(p.status));
 const [feeMonth,setFeeMonth]=useState('');
 const month=feeMonth||today.slice(0,7);
 const forecasts=scheduled.filter(r=>r.date>=today&&!items.some(p=>p.coverageId&&p.coverageId===r.coverageId&&['approved','completed','paid'].includes(p.status)));
 const fees=items.filter(p=>['completed','paid'].includes(p.status)&&p.date.startsWith(month)).sort((a,b)=>b.date.localeCompare(a.date));
 const money=n=>n==null?'Valor a definir':Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 return <section className="ti-premium-card"><h2>Trocas de turno e coberturas</h2>
 <p>{canRequest?'A gestão analisa pedidos de troca ou cobertura antes de publicar uma alteração.':'Seu perfil pode acompanhar pedidos existentes, mas não abrir novos pedidos nesta unidade.'}</p>
 {canRequest&&<details><summary>Solicitar troca ou cobertura</summary><form className="ti-cov-fields" onSubmit={sendRequest}><label>Tipo de solicitação<select value={requestKind} onChange={e=>setRequestKind(e.target.value)}><option value="coverage">Precisarei de cobertura</option><option value="swap">Solicitar troca de turno</option></select></label><label>Data solicitada<input type="date" required value={requestDate} onChange={e=>setRequestDate(e.target.value)}/></label><label>Motivo<textarea required minLength={10} maxLength={500} value={requestReason} onChange={e=>setRequestReason(e.target.value)}/></label><button type="submit" disabled={busy==='request'||requestReason.trim().length<10}>{busy==='request'?'Enviando…':'Enviar solicitação'}</button></form></details>}
 {notice&&<p role="status">{notice}</p>}
 <details><summary>Minhas solicitações ({requests.length})</summary><h3>Minhas solicitações</h3>{requests.length===0?<p>Nenhuma solicitação registrada.</p>:requests.map(r=><article key={r.id}><strong>{r.date} · {r.kind==='swap'?'Troca de turno':'Cobertura'}</strong><p>Situação: {({pending:'Em análise',approved:'Aprovada pela gestão',rejected:'Recusada'})[r.status]||r.status}</p>{r.note&&<p>Retorno gerencial: {r.note}</p>}</article>)}
 </details><h3>Convites para dobra · {current.filter(x=>x.status==='pending_acceptance').length} aguardando resposta</h3><p>O aceite não confirma regularidade da jornada nem publica uma escala. A gerência precisa validar e aprovar a cobertura.</p>
 {forecasts.length>0&&<details open><summary>Previsões na escala publicada ({forecasts.length})</summary><p>Uma previsão não é convite, autorização de jornada nem confirmação de pagamento.</p><CoverageMiniatures schedule={{coverageAssignments:forecasts}} showDate/></details>}
 {error&&<p role="alert">{error}</p>}{current.length===0&&<p>Nenhuma proposta enviada para sua ficha vinculada.</p>}
 {current.map(p=><article key={p.id} style={{borderTop:'1px solid #ddd',padding:'12px 0'}}><strong>{p.date} · {p.window?p.window.start+'–'+p.window.end:[p.first,p.second].filter(Boolean).map(slot=>slot.start+'–'+slot.end).join(' / ')}</strong><p>{p.reason}</p>{p.operational&&<p>Período previsto da taxa · {p.second.start}–{p.second.end}</p>}<p>Valor previsto: {money(p.practicePayment)} · Situação: {({pending_acceptance:'Aguardando sua resposta',pending_approval:'Aguardando aprovação gerencial',approved:'Aprovada pela gestão',rejected:'Recusada pela gestão',declined:'Recusada pelo convidado',accepted:'Aceita; aguardando gestão'})[p.status]||'Consulte a gestão'}</p>
 {p.status==='pending_acceptance'&&<div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button disabled={busy===p.id} type="button" onClick={()=>respond(p.id,'accepted')}>Aceitar proposta</button><button disabled={busy===p.id} type="button" onClick={()=>respond(p.id,'declined')}>Recusar</button></div>}</article>)}
 <details className="ti-history-disclosure"><summary>Convites anteriores ({past.length})</summary>{past.map(p=><article key={p.id}><strong>{p.date} · {p.first?.start}–{p.second?.end}</strong><p>{['pending_acceptance','pending_approval','accepted'].includes(p.status)?'Vencido · o turno já passou; consulte a gestão.':({approved:'Aprovada pela gestão',rejected:'Recusada pela gestão',declined:'Recusada pelo convidado'})[p.status]||p.status}</p></article>)}</details>
  <details className="ti-history-disclosure" open><summary>Taxas realizadas</summary>
   <label>Mês <input type="month" value={month} onChange={event=>setFeeMonth(event.target.value)}/></label>
   <p>{fees.length} realizadas · {money(fees.reduce((total,fee)=>total+(fee.status==='completed'?(fee.fee?.amount||0):0),0))} com valor apurado a receber</p>
   {fees.map(p=><article key={p.id}><strong>{p.date} · {p.shift==='manha'?'Manhã':'Noite'} · {p.sector==='cozinha'?'Cozinha':'Frente'}</strong>
    <p>{p.actualStart}–{p.actualEnd} · {money(p.fee?.amount)}</p>
    <p>{p.status==='paid'?'Pago em '+p.paidDate:p.fee?.dueDate?'A receber · previsão '+p.fee.dueDate:'Previsão de pagamento pendente'}</p></article>)}
  </details>
  {confirmationSheet}
 </section>;
}
