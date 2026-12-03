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
 const fixed=useMemo(()=>fixedResponsibilities({...input,entries}).filter(r=>r.date>=today),[period,people,plans,policy,rates,individualRates,entries,today]);
 const assigned=fixed.filter(r=>r.status==='fixed_planned');
 const ready=rows.filter(r=>r.state==='ready'),blocked=rows.filter(r=>r.state==='blocked');
 const extra=rows.filter(r=>r.state==='extra_review');
 const visible=rows.filter(r=>filter==='all'||r.state===filter);
 const costRows=rows.filter(r=>r.state==='ready'||r.state==='scheduled'||r.state==='extra_review'||r.planningOnly);
 const total=costRows.reduce((sum,r)=>sum+(r.estimate||0),0);
 const missing=costRows.filter(r=>r.estimate==null).length;
 const reviewSignature=JSON.stringify([period,ready.map(r=>[r.journey,r.estimate]),entries]);
 const reviewed=reviewKey===reviewSignature;
 if(!fixed.length&&!(policy.recurring||[]).some(r=>r.planning===true)&&!(roster.journeys||[]).some(j=>j.recurringFor))return null;
 const issues=recurringJourneyIssues({...input,roster,entries});
 const apply=()=>{
  if(!editable||!reviewed)return;
  const candidates=recurringCoverageForecast({...input,entries:reconcile(roster).entries}).filter(r=>r.state==='ready');
  const next={...roster,journeys:[...(roster.journeys||[]),...candidates.map(r=>r.journey)]};
  const resolved=reconcile(next);
  if(resolved.conflicts.length||recurringJourneyIssues({...input,roster:next,entries:resolved.entries}).length){setReviewKey('');setMessage('As coberturas juntas criaram um conflito. Confira as jornadas e as regras antes de aplicar.');return;}
  if(candidates.length)updateRoster(next);
  setReviewKey('');setMessage(candidates.length+' jornada(s) aplicada(s) ao rascunho. As demais permanecem para revisão.');
 };
 return <details id="recurring-coverage-review" className="ti-planning-card ti-roster-record ti-recurring-review" open={initialOpen||undefined}>
  <summary>Coberturas fixas previstas · {rows.length}</summary>
  <p>A previsão acompanha as folgas reais. Remanejamento troca o turno; reforço adicional mantém a jornada habitual e exige revisão no quadro de Cobertura. Previsões de taxa não alteram as folgas 5×2 nem confirmam presença, pagamento ou autorização de horas adicionais.</p>
  <section aria-label="Substitutos fixos definidos"><h4>Responsabilidades de cobertura · {assigned.length} indicadas</h4><p>Indicação automática pela regra cadastrada, sem alterar a jornada habitual. Não autoriza trabalho, não confirma presença e não gera pagamento.</p><div className="ti-fixed-responsibility-list">{fixed.map(r=><article className="ti-schedule-list-item" key={r.id}><div><strong>{r.date.split('-').reverse().join('/')} · {r.name}</strong><small>Substituto de {r.absentName}</small><span className="ti-recurring-state" data-state={r.status==='fixed_planned'?'extra_review':'blocked'}>{r.status==='fixed_planned'?'Substituto definido · execução a validar':'Indicação indisponível'}</span><small>{r.reason}</small>{r.first&&<small>Habitual: {r.first.start}–{r.first.end} · pausa {r.first.breakStart}–{r.first.breakEnd}</small>}{r.second&&<small>Turno de referência: {r.second.start}–{r.second.end} · pausa {r.second.breakStart}–{r.second.breakEnd}</small>}<small>Taxa prevista: {money(r.estimate)}</small><button type="button" disabled={!onReviewExtra} onClick={()=>onReviewExtra({...r,sector:r.sector==='cozinha'?'cozinha':'frente'})}>Analisar execução da cobertura</button></div></article>)}</div></section><p><strong>{ready.length} possível(is) · {blocked.length} para revisão</strong>{rows.some(r=>r.state==='scheduled')&&<span> · {rows.filter(r=>r.state==='scheduled').length} aplicada(s)</span>}</p>
  <p>Taxas estimadas apenas dos remanejamentos/reforços (não somar às indicações fixas): {money(total)}{missing?' + '+missing+' sem valor definido':''}. Não gera cobrança automaticamente.</p>
  {rows.length===0&&<p>Nenhuma ocorrência nas folgas deste mês. Confira as regras em Cobertura → Configurações.</p>}
  {issues.length>0&&<p role="alert">{issues.join(' · ')} Remova ou revise as jornadas antigas antes de salvar.</p>}
  {extra.length>0&&<p>{extra.length} reforço(s) adicional(is) a revisar no quadro.</p>}
  {rows.length>0&&<nav className="ti-recurring-filters" aria-label="Filtrar coberturas previstas">{[['all','Todas'],['ready','Elegíveis'],['blocked','Bloqueadas'],['extra_review','Reforços'],['scheduled','Aplicadas']].map(([id,label])=><button key={id} type="button" aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}</nav>}
  <div className="ti-recurring-review-list">{visible.map((r,i)=><article className="ti-schedule-list-item" key={r.date+'|'+r.coverId+'|'+r.absentId+'|'+i}>
   <div><strong>{r.date.split('-').reverse().join('/')} · {r.coverName}</strong><small>{r.absentName} de folga · {r.shift==='manha'?'Manhã':'Noite'}</small><span className="ti-recurring-state" data-state={r.state}>{r.planningOnly?'Taxa prevista · jornada a revisar':labels[r.state]}</span><small>{r.reason}</small>{r.moveReason&&r.mode==='smart'&&<small>Remanejamento: {r.moveReason}</small>}{r.additionalReason&&r.state==='blocked'&&<small>Reforço: {r.additionalReason}</small>}{r.extra&&<div className="ti-recurring-hours"><span>Habitual · {r.extra.first.start}–{r.extra.first.end}</span><span>Adicional · {r.extra.second.start}–{r.extra.second.end}</span><strong>{duration(r.extra.totalMinutes)} de trabalho estimado no dia</strong>{r.extra.coveredStartRequired&&<small>Início do turno de destino sem comprovação de cobertura adicional: {r.extra.target.start}–{r.extra.second.start}.</small>}</div>}{r.state==='extra_review'&&<><button type="button" disabled={!onReviewExtra} onClick={()=>onReviewExtra(r)}>Revisar reforço no quadro</button>{!onReviewExtra&&<small>Salve o rascunho para abrir a análise.</small>}</>}{r.journey&&<p>{r.journey.start}–{r.journey.end} · {money(r.estimate)}</p>}{r.state==='blocked'&&<><p>{r.alternatives?.length?'Alternativas possíveis: '+r.alternatives.join(', ')+'.':'Nenhum remanejamento ou reforço automático elegível.'}</p>{r.offDayAlternatives?.length>0&&<small>Revisar folgas de: {r.offDayAlternatives.join(', ')}. Não altera folga nem autoriza convocação.</small>}<button type="button" disabled={!onReviewExtra} onClick={()=>onReviewExtra(r)}>Buscar alternativa no quadro</button>{!onReviewExtra&&<small>Salve o rascunho para analisar este dia.</small>}</>}</div>
  </article>)}</div>
  {editable&&ready.length===0&&<p role="status">Nenhum remanejamento elegível agora. A confirmação em lote não aprova reforços bloqueados. {extra.length?'Revise os reforços adicionais no quadro.':'Confira os motivos acima.'}</p>}
  {editable&&<><label className="ti-recurring-confirm"><input type="checkbox" checked={reviewed} disabled={!ready.length||issues.length>0} onChange={e=>setReviewKey(e.target.checked?reviewSignature:'')}/> Conferi disponibilidade, intervalos, descanso, aceite e acordo de jornada dos remanejamentos elegíveis.</label><button type="button" disabled={!ready.length||!reviewed||issues.length>0} onClick={apply}>Aplicar remanejamentos elegíveis</button></>}
  {message&&<p role="status">{message}</p>}
  {editable&&hasUnsaved&&onSave&&<><p>As alterações ainda não foram salvas. O quadro de cobertura usa a última versão gravada.</p><button type="button" disabled={!canSave||issues.length>0} onClick={onSave}>Salvar rascunho com coberturas</button></>}
 </details>;
}
