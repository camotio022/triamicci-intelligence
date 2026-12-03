import {coverageIdentity,coveragePlanningRows,decideCoverage,replaceCoverage} from '../server/schedules/coverage-contract.js';
import {fixedResponsibilities} from '../server/schedules/fixed-responsibility.js';
import React,{useMemo,useState} from 'react';
import {recurringCoverageForecast,recurringJourneyIssues} from '../server/schedules/recurring-coverage.js';
import {restaurantDay} from '../server/schedules/restaurant-today.js';
const labels={ready:'Remanejamento possível',blocked:'Revisão necessária',scheduled:'Jornada planejada',covered:'Turno já coberto',extra_review:'Reforço adicional a revisar'};
const duration=n=>Math.floor(n/60)+'h'+String(n%60).padStart(2,'0');
const money=n=>n==null?'Taxa a definir':n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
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
 return <details id="recurring-coverage-review" className="ti-planning-card ti-roster-record ti-recurring-review" open={initialOpen||undefined}>
  <summary>Coberturas fixas previstas · {cards.length}</summary>
  <p className="ti-coverage-intro">Previsão mensal por colaborador. A indicação não altera a jornada habitual nem confirma execução ou pagamento.</p>
  <section aria-label="Resumo das coberturas" className="ti-coverage-summary">
   <div><small>Ocorrências previstas</small><strong>{cards.length}</strong></div>
   <div><small>Substitutos definidos</small><strong>{assigned.length}</strong></div>
   <div><small>Taxas previstas</small><strong>{money(forecastTotal)}</strong>{forecastMissing>0&&<small>{forecastMissing} sem valor definido</small>}</div>
  </section>
  <small>Estimativa sem duplicar indicação e análise da mesma cobertura. Não representa pagamento aprovado.</small>
  <p><strong>{ready.length} possível(is) · {blocked.length} para revisão</strong>{rows.some(r=>r.state==='scheduled')&&<span> · {rows.filter(r=>r.state==='scheduled').length} aplicada(s)</span>}</p>
  {issues.length>0&&<p role="alert">{issues.join(' · ')} Remova ou revise as jornadas antigas antes de salvar.</p>}
  <nav className="ti-recurring-filters" aria-label="Filtrar por área">{[['all','Todas as áreas'],['cozinha','Cozinha'],['gestao','Gestão'],['frente','Frente']].map(([id,label])=><button key={id} type="button" aria-pressed={sector===id} onClick={()=>setSector(id)}>{label}</button>)}</nav>
  <nav className="ti-recurring-filters" aria-label="Filtrar coberturas previstas">{[['all','Todas'],['ready','Elegíveis'],['blocked','Bloqueadas'],['extra_review','Reforços'],['scheduled','Aplicadas'],['covered','Já cobertas']].map(([id,label])=><button key={id} type="button" aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}</nav>
  <section aria-label="Substitutos fixos definidos" className="ti-recurring-review-list ti-coverage-unified">
   {visible.map((c,i)=>{const {f,r}=c;const first=f?.first||r?.extra?.first,second=f?.second||r?.extra?.target||r?.journey;const state=r?.state||(f?.status==='fixed_unavailable'?'blocked':'extra_review');const review=r&&['blocked','extra_review'].includes(r.state)?r:f?{...f,sector:f.sector==='cozinha'?'cozinha':'frente'}:null;return <React.Fragment key={c.id}>
    {(i===0||visible[i-1].date!==c.date)&&<h4 className="ti-coverage-date">{new Date(c.date+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'short',timeZone:'UTC'})}</h4>}
    <article className="ti-coverage-card">
     <header className="ti-coverage-card-head"><div><strong>{f?.name||r?.coverName}</strong><small>{f?.status==='fixed_unavailable'?'Indicado para':'Substituto de'} {f?.absentName||r?.absentName} · {(f?.shift||r?.shift)==='manha'?'Manhã':'Noite'}</small></div><div className="ti-coverage-price"><strong>{money(c.estimate)}</strong><small>Taxa prevista</small></div></header>
     <div className="ti-coverage-card-status"><span className="ti-recurring-state" data-state={f?.status==='fixed_planned'?'ready':state}>{f?.planningState==='confirmed'?'Planejamento confirmado · execução separada':f?.planningState==='dismissed'?'Indicação dispensada':f?.status==='fixed_planned'?'Substituto definido · execução a validar':f?'Indicação indisponível':labels[state]}</span><small>{c.sector==='cozinha'?'Cozinha':c.sector==='gestao'?'Gestão':'Frente'}</small></div>
     {(first||second)&&<div className="ti-coverage-slots">{[[first,'Jornada habitual'],[second,'Turno de referência']].map(([h,label])=><div key={label}><small>{label}</small><strong>{h?h.start+' – '+h.end:'Não informado'}</strong>{h?.breakStart&&h?.breakEnd&&<small>Pausa {h.breakStart} – {h.breakEnd}</small>}</div>)}</div>}
     {editable&&f?.status==='fixed_planned'&&<div className="ti-recurring-filters">{f.planningState==='proposed'?<><button type="button" onClick={()=>decide(c.id,'confirmed')}>Confirmar planejamento</button><button type="button" onClick={()=>decide(c.id,'dismissed')}>Dispensar indicação</button></>:<button type="button" onClick={()=>decide(c.id,'proposed')}>Reabrir indicação</button>}</div>}
     <details className="ti-coverage-card-details"><summary>Detalhes e validação</summary>
      {f?.reason&&<p>{f.reason}</p>}{f?.alternatives?.length>0&&<div><strong>Alternativas para planejamento</strong>{f.alternatives.filter(a=>a.staffId!==f.staffId).map(a=><div key={a.staffId}><p>{a.name} · {a.first.start}–{a.first.end} · {money(a.estimate)}</p>{a.review&&<small>{a.review}</small>}{editable&&a.eligible!==false&&<button type="button" onClick={()=>{const next=replaceCoverage(fixed,roster.coverageDecisions,c.id,a.staffId);if(next){updateRoster({...roster,coverageDecisions:next});setMessage('Substituto alterado. Salve o rascunho.');}else setMessage('Esta alternativa está em conflito com outra responsabilidade.');}}>Escolher {a.name}</button>}</div>)}<small>Indicações compatíveis por função e escala; execução ainda depende de revisão.</small></div>}{r&&<><strong className="ti-recurring-state" data-state={state}>{r.planningOnly?'Taxa prevista · jornada a revisar':labels[state]}</strong><p>{r.reason}</p>{r.moveReason&&r.mode==='smart'&&<p>Remanejamento: {r.moveReason}</p>}{r.additionalReason&&r.state==='blocked'&&<p>Reforço: {r.additionalReason}</p>}{r.extra&&<div className="ti-recurring-hours"><span>Habitual · {r.extra.first.start}–{r.extra.first.end}</span><span>Adicional · {r.extra.second.start}–{r.extra.second.end}</span><strong>{duration(r.extra.totalMinutes)} de trabalho estimado no dia</strong>{r.extra.coveredStartRequired&&<small>Início do turno de destino sem comprovação de cobertura adicional: {r.extra.target.start}–{r.extra.second.start}.</small>}</div>}{r.journey&&<p>Remanejamento: {r.journey.start}–{r.journey.end} · {money(r.estimate)}</p>}{r.state==='blocked'&&<><p>{r.alternatives?.length?'Alternativas possíveis: '+r.alternatives.join(', ')+'.':'Nenhum remanejamento ou reforço automático elegível.'}</p>{r.offDayAlternatives?.length>0&&<p>Revisar folgas de: {r.offDayAlternatives.join(', ')}. Não altera folga nem autoriza convocação.</p>}</>}</>}
      {review&&<><button type="button" disabled={!onReviewExtra} onClick={()=>onReviewExtra({...review,coverageId:c.id,staffId:f?.staffId||r?.coverId,absentId:f?.absentId||r?.absentId})}>Analisar execução da cobertura</button>{!onReviewExtra&&<small>Salve o rascunho para abrir a análise.</small>}</>}
     </details>
    </article></React.Fragment>})}
  </section>
  {!visible.length&&<p>Nenhuma cobertura para os filtros selecionados.</p>}
  {editable&&ready.length===0&&<p role="status">Nenhum remanejamento elegível agora. A confirmação em lote não aprova reforços bloqueados. {extra.length?'Revise os reforços adicionais no quadro.':'Confira os motivos acima.'}</p>}
  {editable&&<><label className="ti-recurring-confirm"><input type="checkbox" checked={reviewed} disabled={!ready.length||issues.length>0} onChange={e=>setReviewKey(e.target.checked?reviewSignature:'')}/> Conferi disponibilidade, intervalos, descanso, aceite e acordo de jornada dos remanejamentos elegíveis.</label><button type="button" disabled={!ready.length||!reviewed||issues.length>0} onClick={apply}>Aplicar remanejamentos elegíveis</button></>}
  {message&&<p role="status">{message}</p>}
  {editable&&hasUnsaved&&onSave&&<><p>As alterações ainda não foram salvas. O quadro de cobertura usa a última versão gravada.</p><button type="button" disabled={!canSave||issues.length>0} onClick={onSave}>Salvar rascunho com coberturas</button></>}
 </details>;
}
