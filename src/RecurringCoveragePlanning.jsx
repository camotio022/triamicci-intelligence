import {coverageIdentity,coveragePlanningRows,decideCoverage,replaceCoverage} from '../server/schedules/coverage-contract.js';
import {fixedResponsibilities} from '../server/schedules/fixed-responsibility.js';
import React,{useMemo,useState} from 'react';
import {ArrowRight,CalendarClock,ChefHat,CircleAlert,ShieldCheck,Store} from 'lucide-react';
import {recurringCoverageForecast,recurringJourneyIssues} from '../server/schedules/recurring-coverage.js';
import {restaurantDay} from '../server/schedules/restaurant-today.js';
import './triamicci-history.css';
import './coverage-occurrences-compact.css';
const labels={ready:'Remanejamento possível',blocked:'Revisão necessária',scheduled:'Jornada planejada',covered:'Turno já coberto',extra_review:'Reforço adicional a revisar'};
const duration=n=>Math.floor(n/60)+'h'+String(n%60).padStart(2,'0');
const money=n=>n==null?'Taxa a definir':n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateFormatter=new Intl.DateTimeFormat('pt-BR',{weekday:'short',day:'2-digit',month:'short',timeZone:'UTC'});
export const formatDate=date=>dateFormatter.format(new Date(date+'T12:00:00Z'));
export const shiftName=shift=>shift==='manha'?'Manhã':shift==='noite'?'Noite':'Turno a confirmar';
export const area=sector=>sector==='cozinha'?'Cozinha':sector==='gestao'?'Gestão':'Frente';
export function planningStatus(f,state){
 if(f?.planningState==='confirmed')return {text:'Planejamento confirmado · execução separada',tone:'positive'};
 if(f?.planningState==='dismissed')return {text:'Indicação dispensada',tone:'neutral'};
 if(f?.status==='fixed_planned')return {text:'Substituto definido · execução a validar',tone:'neutral'};
 if(f)return {text:'Indicação indisponível',tone:'warning'};
 return {text:labels[state]||'Em revisão',tone:state==='blocked'||state==='extra_review'?'warning':state==='scheduled'||state==='covered'?'positive':'neutral'};
}
export function CoverageNames({absent,replacement}){
 return <span className="ti-co-names"><span>{absent&&<span className="ti-co-sr">Ausência: </span>}{absent||'Ausência sem identificação'}</span><ArrowRight size={15} aria-hidden="true"/><strong>{replacement&&<span className="ti-co-sr">Substituto: </span>}{replacement||'Sem substituto'}</strong></span>;
}
export function CoverageAmount({estimate}){
 return <span className="ti-co-money">{estimate===0?'Sem taxa':money(estimate)}{estimate!=null&&estimate!==0&&<small> previstos</small>}</span>;
}
export function CoverageAreaIcon({sector}){
 const Icon=sector==='cozinha'?ChefHat:sector==='gestao'?ShieldCheck:Store;
 return <span className="ti-co-area-icon"><Icon size={21} strokeWidth={1.65} aria-hidden="true"/></span>;
}
export function CoverageStatus({status,blocked}){
 return <span className="ti-co-status" data-tone={status.tone}>{status.text}{blocked&&status.tone!=='warning'&&<span className="ti-co-status-note">Revisar execução</span>}</span>;
}
const areaChoices=[['all','Todas as áreas'],['cozinha','Cozinha'],['gestao','Gestão'],['frente','Frente']];
const statusChoices=[['all','Todas'],['ready','Elegíveis'],['blocked','Bloqueadas'],['extra_review','Reforços'],['scheduled','Aplicadas'],['covered','Já cobertas']];
export default function RecurringCoveragePlanning({period,people,entries,plans,policy,rates,individualRates,roster,editable,updateRoster,reconcile,initialOpen=false,onSave,hasUnsaved=false,canSave=true,onReviewExtra}){
 const [reviewKey,setReviewKey]=useState(''),[message,setMessage]=useState(''),[filter,setFilter]=useState('all');
 const today=restaurantDay();
 const input={period,people,plans,policy,rates,individualRates,today};
 const rows=useMemo(()=>recurringCoverageForecast({...input,entries}),[period,people,plans,policy,rates,individualRates,entries,today]);
 const fixed=useMemo(()=>fixedResponsibilities({...input,entries}),[period,people,plans,policy,rates,individualRates,entries,today]);
 const planned=coveragePlanningRows(fixed,roster.coverageDecisions).filter(r=>r.date>=today);
 const assigned=planned.filter(r=>r.status==='fixed_planned'&&r.planningState!=='dismissed');
 const decide=(id,state)=>{const next=decideCoverage(fixed,roster.coverageDecisions,id,state);if(editable&&next)updateRoster({...roster,coverageDecisions:next});};
 const dismissed=new Set(planned.filter(r=>r.planningState==='dismissed'||r.originalStaffId).map(r=>r.coverageId));
 const ready=rows.filter(r=>r.state==='ready'&&!dismissed.has(coverageIdentity(r))),blocked=rows.filter(r=>r.state==='blocked'&&!dismissed.has(coverageIdentity(r)));
 const extra=rows.filter(r=>r.state==='extra_review'&&!dismissed.has(coverageIdentity(r)));
 const [sector,setSector]=useState('all');
 const key=r=>r.coverageId||coverageIdentity(r);
 const combined=new Map();
 for(const r of planned)combined.set(key(r),{fixed:r});
 for(const r of rows){const k=key(r),item=combined.get(k)||{};if(item.fixed?.originalStaffId)continue;combined.set(k,{...item,row:r});}
 const cards=[...combined.entries()].map(([id,{fixed:f,row:r}])=>({id,f,r,date:f?.date||r.date,sector:(f?.sector||(people.find(p=>p.uid===r?.absentId)?.professional||people.find(p=>p.uid===r?.absentId))?.sector||r?.sector),estimate:f?.estimate??r?.estimate??null})).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 const visible=cards.filter(c=>(sector==='all'||(sector==='frente'?!['cozinha','gestao'].includes(c.sector):c.sector===sector))&&(filter==='all'||(c.r?.state||(c.f?.status==='fixed_unavailable'?'blocked':'extra_review'))===filter));
 const forecast=cards.filter(c=>(c.f?.status==='fixed_planned'&&c.f.planningState!=='dismissed')||(!c.f&&['ready','scheduled','extra_review'].includes(c.r?.state)));
 const forecastTotal=forecast.reduce((sum,c)=>sum+(c.estimate??0),0);
 const forecastMissing=forecast.filter(c=>c.estimate==null).length;
 const reviewSignature=JSON.stringify([period,ready.map(r=>[r.journey,r.estimate]),entries]);
 const reviewed=reviewKey===reviewSignature;
 if(!fixed.length&&!(policy.recurring||[]).some(r=>r.planning===true)&&!(roster.journeys||[]).some(j=>j.recurringFor))return null;
 const issues=recurringJourneyIssues({...input,roster,entries});
 const apply=()=>{
  if(!editable||!reviewed)return;
  const candidates=recurringCoverageForecast({...input,entries:reconcile(roster).entries}).filter(r=>r.state==='ready'&&!dismissed.has(coverageIdentity(r)));
  const next={...roster,journeys:[...(roster.journeys||[]),...candidates.map(r=>r.journey)]};
  const resolved=reconcile(next);
  if(resolved.conflicts.length||recurringJourneyIssues({...input,roster:next,entries:resolved.entries}).length){setReviewKey('');setMessage('As coberturas juntas criaram um conflito. Confira as jornadas e as regras antes de aplicar.');return;}
  if(candidates.length)updateRoster(next);
  setReviewKey('');setMessage(candidates.length+' jornada(s) aplicada(s) ao rascunho. As demais permanecem para revisão.');
 };
 return <details id="recurring-coverage-review" className="ti-planning-card ti-roster-record ti-recurring-review ti-co-panel" open={initialOpen||undefined}>
  <summary className="ti-co-panel-heading">Coberturas fixas previstas · {cards.length}</summary>
  <p className="ti-co-muted">Planejamento não altera a jornada habitual nem confirma execução ou pagamento.</p>
  <section aria-label="Resumo das coberturas" className="ti-co-overview ti-operations-primary" role={issues.length>0?'alert':undefined}>
   <span className="ti-operations-status-icon">{issues.length>0||blocked.length>0?<CircleAlert size={23} aria-hidden="true"/>:<CalendarClock size={23} aria-hidden="true"/>}</span>
   <div className="ti-operations-status-copy">
    <strong>{issues.length>0?'Jornadas a revisar':'Planejamento de coberturas'}</strong>
    <span><span>Substitutos definidos</span>: {assigned.length} de {cards.length}</span>
    {issues.length>0&&<span>{issues.join(' · ')} Remova ou revise as jornadas antigas antes de salvar.</span>}
   </div>
   <div className="ti-co-overview-amount"><strong>{money(forecastTotal)}</strong><small>Taxas previstas{forecastMissing>0&&<span> · {forecastMissing} sem valor</span>}</small></div>
  </section>
  <div className="ti-co-filters">
   <label>Área<select aria-label="Área" value={sector} onChange={e=>setSector(e.target.value)}>{areaChoices.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
   <label>Situação<select aria-label="Situação" value={filter} onChange={e=>setFilter(e.target.value)}>{statusChoices.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
  </div>
  <section aria-label="Substitutos fixos definidos" className="ti-recurring-review-list ti-coverage-unified ti-co-list">
   {visible.map((c,i)=>{
    const {f,r}=c;
    const first=f?.first||r?.extra?.first,second=f?.second||r?.extra?.target||r?.journey;
    const state=r?.state||(f?.status==='fixed_unavailable'?'blocked':'extra_review');
    const review=r&&['blocked','extra_review'].includes(r.state)?r:f?{...f,sector:f.sector==='cozinha'?'cozinha':'frente'}:null;
    const status=planningStatus(f,state);
    const proposed=editable&&f?.status==='fixed_planned'&&f.planningState==='proposed';
    const canReopen=editable&&f?.status==='fixed_planned'&&!proposed;
    const reopenFirst=canReopen&&(f.planningState==='dismissed'||!review||!onReviewExtra);
    const runReview=()=>onReviewExtra?.({...review,coverageId:c.id,staffId:f?.staffId||r?.coverId,absentId:f?.absentId||r?.absentId});
    const choose=staffId=>{
     const next=replaceCoverage(fixed,roster.coverageDecisions,c.id,staffId);
     if(next){updateRoster({...roster,coverageDecisions:next});setMessage('Substituto alterado. Salve o rascunho.');}
     else setMessage('Esta alternativa está em conflito com outra responsabilidade.');
    };
    const alternatives=(f?.alternatives||[]).filter(a=>a.staffId!==f.staffId);
    return <React.Fragment key={c.id}>
     {(i===0||visible[i-1].date!==c.date)&&<h4 className="ti-co-date"><time dateTime={c.date}>{formatDate(c.date)}</time></h4>}
     <article className="ti-co-row">
      <header className="ti-co-row-heading">
       <CoverageAreaIcon sector={c.sector}/>
       <div className="ti-co-main">
        <CoverageNames absent={f?.absentName||r?.absentName} replacement={f?.name||r?.coverName}/>
        <span className="ti-co-meta">{area(c.sector)} · {shiftName(f?.shift||r?.shift)}</span>
        <CoverageStatus status={status} blocked={f&&r?.state==='blocked'}/>
       </div>
       <CoverageAmount estimate={c.estimate}/>
      </header>
      <div className="ti-co-row-actions">
       {proposed?<button type="button" className="ti-co-primary" onClick={()=>decide(c.id,'confirmed')}>Confirmar planejamento</button>
        :reopenFirst?<button type="button" className="ti-co-primary" onClick={()=>decide(c.id,'proposed')}>Reabrir indicação</button>
        :review&&onReviewExtra?<button type="button" className="ti-co-primary" onClick={runReview}>Analisar execução da cobertura</button>:null}
      </div>
      <details className="ti-co-details">
       <summary>Detalhes e validação</summary>
       <div className="ti-co-details-body">
        {(first||second)&&<dl className="ti-co-hours">{[[first,'Jornada habitual'],[second,'Turno de referência']].map(([slot,label])=><div key={label}><dt>{label}</dt><dd>{slot?slot.start+' – '+slot.end:'Não informado'}</dd>{slot?.breakStart&&slot?.breakEnd&&<dd className="ti-co-muted">Pausa {slot.breakStart} – {slot.breakEnd}</dd>}</div>)}</dl>}
        {f?.reason&&<p>{f.reason}</p>}
        {r&&<>
         <p><strong>{r.planningOnly?'Taxa prevista · jornada a revisar':labels[state]}</strong></p>
         {r.reason!==f?.reason&&<p>{r.reason}</p>}
         {r.moveReason&&r.mode==='smart'&&<p>Remanejamento: {r.moveReason}</p>}
         {r.additionalReason&&r.state==='blocked'&&<p>Reforço: {r.additionalReason}</p>}
         {r.extra&&<div className="ti-co-extra">
          <span>Habitual · {r.extra.first.start}–{r.extra.first.end}</span>
          <span>Adicional · {r.extra.second.start}–{r.extra.second.end}</span>
          <strong>{duration(r.extra.totalMinutes)} de trabalho estimado no dia</strong>
          {r.extra.coveredStartRequired&&<small>Sem comprovação de cobertura adicional no início do turno: {r.extra.target.start}–{r.extra.second.start}.</small>}
         </div>}
         {r.journey&&<p>Remanejamento: {r.journey.start}–{r.journey.end} · {money(r.estimate)}</p>}
         {r.state==='blocked'&&<>
          <p>{r.alternatives?.length?'Alternativas possíveis: '+r.alternatives.join(', ')+'.':'Nenhum remanejamento ou reforço automático elegível.'}</p>
          {r.offDayAlternatives?.length>0&&<p>Revisar folgas de: {r.offDayAlternatives.join(', ')}. Não altera folga nem autoriza convocação.</p>}
         </>}
        </>}
        {alternatives.length>0&&<div className="ti-co-alternatives">
         <strong>Alternativas para planejamento</strong>
         <ul>{alternatives.map(a=><li key={a.staffId}>
          <div><strong>{a.name}</strong><small>{a.first?a.first.start+'–'+a.first.end+' · ':''}{money(a.estimate)}</small>{a.review&&<small>{a.review}</small>}</div>
          {editable&&a.eligible!==false&&<button type="button" className="ti-co-quiet" onClick={()=>choose(a.staffId)}>Escolher {a.name}</button>}
         </li>)}</ul>
         <small>Indicações compatíveis por função e escala; execução ainda depende de revisão.</small>
        </div>}
        <div className="ti-co-detail-actions">
         {proposed&&<button type="button" className="ti-co-quiet" onClick={()=>decide(c.id,'dismissed')}>Dispensar indicação</button>}
         {canReopen&&!reopenFirst&&<button type="button" className="ti-co-quiet" onClick={()=>decide(c.id,'proposed')}>Reabrir indicação</button>}
         {review&&onReviewExtra&&(proposed||reopenFirst)&&<button type="button" className="ti-co-quiet" onClick={runReview}>Analisar execução da cobertura</button>}
        </div>
        {review&&!onReviewExtra&&<small>Salve o rascunho para abrir a análise.</small>}
       </div>
      </details>
     </article>
    </React.Fragment>;
   })}
  </section>
  {!visible.length&&<p className="ti-co-muted">Nenhuma cobertura para os filtros selecionados.</p>}
  <div className="ti-co-batch">
   <p><strong>{ready.length} possível(is) · {blocked.length} para revisão</strong>{rows.some(r=>r.state==='scheduled')&&<span> · {rows.filter(r=>r.state==='scheduled').length} aplicada(s)</span>}</p>
   {editable&&ready.length===0&&<p role="status" className="ti-co-muted">Nenhum remanejamento elegível agora. {extra.length?'Revise os reforços adicionais no quadro.':'Confira os motivos acima.'}</p>}
   {editable&&<>
    <label className="ti-recurring-confirm"><input type="checkbox" checked={reviewed} disabled={!ready.length||issues.length>0} onChange={e=>setReviewKey(e.target.checked?reviewSignature:'')}/> Conferi disponibilidade, intervalos, descanso, aceite e acordo de jornada dos remanejamentos elegíveis.</label>
    <button className="ti-co-quiet" type="button" disabled={!ready.length||!reviewed||issues.length>0} onClick={apply}>Aplicar remanejamentos elegíveis</button>
   </>}
  </div>
  {message&&<p role="status">{message}</p>}
  {editable&&hasUnsaved&&onSave&&<div className="ti-co-batch ti-co-save"><p>As alterações ainda não foram salvas. O quadro de cobertura usa a última versão gravada.</p><button className="ti-co-primary" type="button" disabled={!canSave||issues.length>0} onClick={onSave}>Salvar rascunho com coberturas</button></div>}
 </details>;
}
