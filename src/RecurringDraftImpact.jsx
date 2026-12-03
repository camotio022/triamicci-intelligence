import React,{useEffect,useState} from 'react';
import {Activity,CircleAlert} from 'lucide-react';
import {restaurantDay} from '../shared/operation-day.js';
import {coverageIdentity} from '../server/schedules/coverage-contract.js';
import {area,CoverageAmount,CoverageAreaIcon,CoverageNames,CoverageStatus,formatDate,planningStatus,shiftName} from './RecurringCoveragePlanning.jsx';
import './coverage-occurrences-compact.css';

const monthLabel=period=>period.split('-').reverse().join('/');
function impactRows(impact){
 const combined=new Map();
 for(const fixed of impact.fixed||[])combined.set(fixed.coverageId||coverageIdentity(fixed),{fixed});
 for(const row of impact.rows||[]){
  const key=coverageIdentity(row),item=combined.get(key)||{};
  if(item.fixed?.originalStaffId)continue;
  combined.set(key,{...item,row});
 }
 return [...combined.entries()].map(([id,{fixed,row}])=>({id,fixed,row,date:fixed?.date||row.date}))
  .sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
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
 const occurrences=impact?impactRows(impact):[];
 return <section className="ti-settings-block ti-recurring-impact ti-co-panel ti-co-impact" aria-label="Impacto das coberturas fixas">
  <header className="ti-co-impact-heading"><div><h4>Impacto das coberturas fixas</h4><p className="ti-co-muted">Simulação com as regras atuais. Não altera o rascunho.</p></div></header>
  {!chosen?<p className="ti-co-muted">Nenhum rascunho deste mês ou futuro. Uma escala em análise ou aprovada precisa voltar ao rascunho para receber jornadas.</p>:<>
   {drafts.length>1?<label className="ti-co-plan-select">Rascunho<select value={id} onChange={e=>setSelected(e.target.value)}>{drafts.map(p=><option key={p.id} value={p.id}>{p.title} · {monthLabel(p.period)}</option>)}</select></label>
    :<p className="ti-co-plan-title"><strong>{chosen.title}</strong> <span>{monthLabel(chosen.period)}</span></p>}
   {error?<p className="ti-co-notice" role="alert">{error}</p>:!impact?<p role="status">{message||'Analisando folgas e jornadas atuais…'}</p>:<>
    <div className="ti-co-overview ti-operations-primary" role={!impact.canApply||impact.issues.length>0?'alert':undefined}>
     <span className="ti-operations-status-icon">{!impact.canApply||impact.issues.length>0?<CircleAlert size={23} aria-hidden="true"/>:<Activity size={23} aria-hidden="true"/>}</span>
     <div className="ti-operations-status-copy">
      <strong>Pendências essenciais simuladas</strong>
      <span>Não inclui todas as vagas extras nem habilidades exigidas.</span>
      {!impact.canApply&&<span>Há conflitos que impedem aplicar o conjunto automaticamente.</span>}
      {impact.issues.map((d,i)=><span key={i}>{d}</span>)}
     </div>
     <span className="ti-operations-fraction">{impact.essential.before} → {impact.essential.after}</span>
    </div>
    <div className="ti-co-totals" aria-label="Resultados da simulação">{[['Elegíveis',impact.counts.eligible],['A revisar',impact.counts.blocked],['Aplicadas',impact.counts.scheduled],['Já cobertas',impact.counts.covered]].map(([label,count])=><div key={label}><strong>{count}</strong><span>{label}</span></div>)}</div>
    {impact.fixed?.length>0&&<p className="ti-co-muted">{impact.fixed.filter(r=>r.planningState==='confirmed').length} planejamento(s) confirmado(s) · {impact.fixed.filter(r=>r.planningState==='unavailable').length} indisponível(is) · {impact.fixed.filter(r=>r.planningState==='proposed').length} a confirmar.</p>}
    {impact.counts.extraReview>0&&<p className="ti-co-muted">{impact.counts.extraReview} reforço(s) adicional(is) a validar no quadro. Não contam como pendências resolvidas.</p>}
    {impact.diagnostics.map((d,i)=><p className="ti-co-muted" key={i}>{d}</p>)}
    {occurrences.length>0&&<details className="ti-co-impact-list" open={!compact&&impact.counts.eligible===0||undefined}>
     <summary>Ver datas e motivos ({occurrences.length})</summary>
     <div className="ti-co-list">
      {occurrences.map(({id,fixed,row,date},i)=>{
       const status=planningStatus(fixed,row?.state);
       const label=area(fixed?.sector||row?.sector)+' · '+shiftName(fixed?.shift||row?.shift);
       const hasDetails=Boolean(row?.reason||fixed?.reason||row?.alternatives?.length||fixed?.alternatives?.length);
       const heading=<>
        <CoverageAreaIcon sector={fixed?.sector||row?.sector}/>
        <span className="ti-co-main">
         <CoverageNames absent={fixed?.absentName||row?.absentName} replacement={fixed?.name||row?.coverName}/>
         <span className="ti-co-meta">{label}</span>
         <CoverageStatus status={status} blocked={fixed&&row?.state==='blocked'}/>
        </span>
        {(fixed||row?.estimate!=null)&&<CoverageAmount estimate={fixed?.estimate??row?.estimate}/>}
       </>;
       return <React.Fragment key={id}>
        {(i===0||occurrences[i-1].date!==date)&&<h5 className="ti-co-date"><time dateTime={date}>{formatDate(date)}</time></h5>}
        <article className="ti-co-row ti-co-impact-row">
         {hasDetails?<details className="ti-co-impact-disclosure">
          <summary aria-label={(fixed?.absentName||row?.absentName||'Ausência')+' → '+(fixed?.name||row?.coverName||'Sem substituto')+', motivos e alternativas'}>
           <span className="ti-co-row-heading">{heading}</span>
          </summary>
          <div className="ti-co-details-body">
           {fixed?.reason&&<p>{fixed.reason}</p>}{row?.reason&&row.reason!==fixed?.reason&&<p>{row.reason}</p>}
           {row?.alternatives?.length>0&&<p>Alternativas: {row.alternatives.join(', ')}</p>}
           {fixed?.alternatives?.length>0&&<ul className="ti-co-impact-options">{fixed.alternatives.filter(a=>a.staffId!==fixed.staffId).map(a=><li key={a.staffId}><strong>{a.name}</strong>{a.review&&<span>{a.review}</span>}</li>)}</ul>}
          </div>
         </details>:<header className="ti-co-row-heading">{heading}</header>}
        </article>
       </React.Fragment>;
      })}
     </div>
    </details>}
    <p className="ti-co-muted">Remanejamento troca o turno habitual. Reforço mantém o turno original e precisa de validação e aceite.</p>
   </>}
   <div className="ti-co-impact-actions"><button type="button" className="ti-co-primary" onClick={()=>onOpenDraft?.(id)} disabled={!onOpenDraft}>Abrir rascunho para revisão</button><button className="ti-co-quiet" type="button" onClick={()=>retry(v=>v+1)}>Recalcular impacto</button></div>
  </>}
 </section>;
}
