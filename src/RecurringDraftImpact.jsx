import React,{useEffect,useState} from 'react';
import {restaurantDay} from '../shared/operation-day.js';
const states={ready:'Remanejamento possível',blocked:'Revisão necessária',scheduled:'Jornada aplicada',covered:'Turno já coberto',extra_review:'Reforço adicional a revisar'};
const dateLabel=d=>d.split('-').reverse().join('/');
export default function RecurringDraftImpact({plans=[],preferredId,policy,request,onOpenDraft,refreshKey='',compact=false}){
 const [selected,setSelected]=useState(''),[result,setResult]=useState(null),[error,setError]=useState(''),[attempt,retry]=useState(0);
 const drafts=plans.filter(p=>p.status==='draft'&&p.period>=restaurantDay().slice(0,7));
 const chosen=drafts.find(p=>p.id===selected)||drafts.find(p=>p.id===preferredId)||drafts[0];
 const id=chosen?.id;
 const policyKey=JSON.stringify(policy||{});
 const enabled=Boolean(id)||(policy?.recurring||[]).some(r=>r.planning===true);
 const key=JSON.stringify([id,chosen?.revision,policyKey,refreshKey,attempt]);
 useEffect(()=>{
  if(!id||!enabled)return;
  let active=true;setError('');
  request('recurringImpact',{planId:id}).then(d=>{if(active)setResult({key,impact:d.impact,message:d.message})}).catch(e=>{if(active)setError(e.message)});
  return()=>{active=false};
 },[key,id,enabled,request]);
 if(!enabled)return null;
 const impact=result?.key===key?result.impact:null;
 const message=result?.key===key?result.message:null;
 return <section className="ti-settings-block ti-recurring-impact" aria-label="Impacto das coberturas fixas">
  <header><div><h4>Impacto das coberturas fixas</h4><p>As regras atuais também valem para rascunhos criados antes da configuração. A análise não altera a escala.</p></div></header>
  {!chosen?<p>Nenhum rascunho futuro ou deste mês. Escalas em análise ou aprovadas precisam voltar ao rascunho para receber jornadas.</p>:<>
   {drafts.length>1&&<label>Rascunho<select value={id} onChange={e=>setSelected(e.target.value)}>{drafts.map(p=><option key={p.id} value={p.id}>{p.title} · {p.period.split('-').reverse().join('/')}</option>)}</select></label>}
   <p><strong>{chosen.title}</strong> · {chosen.period.split('-').reverse().join('/')}</p>
   {error?<p role="alert">{error}</p>:!impact?<p role="status">{message||'Analisando folgas e jornadas atuais…'}</p>:<>
    <div className="ti-recurring-metrics">{[['Elegíveis',impact.counts.eligible],['A revisar',impact.counts.blocked],['Aplicadas',impact.counts.scheduled],['Já cobertas',impact.counts.covered]].map(([label,count])=><div key={label}><strong>{count}</strong><small>{label}</small></div>)}</div>
    {impact.fixed&&<p>{impact.fixed.filter(r=>r.planningState==='confirmed').length} planejamento(s) confirmado(s) · {impact.fixed.filter(r=>r.planningState==='unavailable').length} indisponível(is) · {impact.fixed.filter(r=>r.planningState==='proposed').length} a confirmar.</p>}
    {impact.counts.extraReview>0&&<p>{impact.counts.extraReview} reforço(s) adicional(is) a revisar no quadro. Não incluídos nas pendências resolvidas pela simulação.</p>}
    <p>Estimativa de pendências essenciais: <strong>{impact.essential.before} → {impact.essential.after}</strong>. Não inclui todas as vagas extras ou habilidades exigidas.</p>
    {!impact.canApply&&<p role="alert">Há conflitos que impedem aplicar o conjunto automaticamente.</p>}
    {impact.diagnostics.map((d,i)=><p key={i}>{d}</p>)}
    {impact.issues.map((d,i)=><p role="alert" key={i}>{d}</p>)}
    {impact.rows.length>0&&<details open={!compact&&impact.counts.eligible===0||undefined}><summary>Ver datas e motivos ({impact.rows.length})</summary><div className="ti-recurring-dates">{impact.rows.map((row,i)=><article key={row.date+'|'+row.coverId+'|'+i}><strong>{dateLabel(row.date)} · {row.coverName}</strong><small>{row.absentName} de folga · {row.shift==='manha'?'Manhã':'Noite'}</small><p>{states[row.state]} — {row.reason}</p>{row.alternatives?.length>0&&<small>Alternativas: {row.alternatives.join(', ')}</small>}</article>)}</div></details>}
    <p>Remanejamento troca o turno habitual; reforço adicional mantém o turno original. Propostas de reforço precisam de validação e aceite no quadro de Cobertura.</p>
   </>}
   <div className="ti-recurring-actions"><button type="button" className="ti-settings-primary" onClick={()=>onOpenDraft?.(id)} disabled={!onOpenDraft}>Revisar e aplicar ao rascunho existente</button><button className="ti-settings-action" type="button" onClick={()=>retry(v=>v+1)}>Recalcular impacto</button></div>
  </>}
 </section>;
}
