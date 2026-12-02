import React,{useMemo,useState} from 'react';
import {recurringCoverageForecast,recurringJourneyIssues} from '../server/schedules/recurring-coverage.js';
import {restaurantDay} from '../server/schedules/restaurant-today.js';
const labels={ready:'Remanejamento possível',blocked:'Revisão necessária',scheduled:'Jornada planejada',covered:'Turno já coberto'};
const money=n=>n==null?'Taxa a definir':n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export default function RecurringCoveragePlanning({period,people,entries,plans,policy,rates,individualRates,roster,editable,updateRoster,reconcile,initialOpen=false,onSave,hasUnsaved=false,canSave=true}){
 const [reviewKey,setReviewKey]=useState(''),[message,setMessage]=useState('');
 const today=restaurantDay();
 const input={period,people,plans,policy,rates,individualRates,today};
 const rows=useMemo(()=>recurringCoverageForecast({...input,entries}),[period,people,plans,policy,rates,individualRates,entries,today]);
 const ready=rows.filter(r=>r.state==='ready'),blocked=rows.filter(r=>r.state==='blocked');
 const costRows=rows.filter(r=>r.state==='ready'||r.state==='scheduled');
 const total=costRows.reduce((sum,r)=>sum+(r.estimate||0),0);
 const missing=costRows.filter(r=>r.estimate==null).length;
 const reviewSignature=JSON.stringify([period,ready.map(r=>[r.journey,r.estimate]),entries]);
 const reviewed=reviewKey===reviewSignature;
 if(!(policy.recurring||[]).some(r=>r.planning===true)&&!(roster.journeys||[]).some(j=>j.recurringFor))return null;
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
 return <details className="ti-planning-card ti-roster-record" open={initialOpen||undefined}>
  <summary>Coberturas fixas previstas · {rows.length}</summary>
  <p>A previsão acompanha as folgas reais. Remanejar não significa dobrar o turno: só é permitido quando outro cozinheiro mantém o turno de origem. Não confirma presença nem pagamento.</p>
  <p><strong>{ready.length} possível(is) · {blocked.length} para revisão</strong>{rows.some(r=>r.state==='scheduled')&&<span> · {rows.filter(r=>r.state==='scheduled').length} aplicada(s)</span>}</p>
  <p>Taxas estimadas das jornadas previstas/elegíveis: {money(total)}{missing?' + '+missing+' sem valor definido':''}. Não gera cobrança automaticamente.</p>
  {rows.length===0&&<p>Nenhuma ocorrência nas folgas deste mês. Confira as regras em Cobertura → Configurações.</p>}
  {issues.length>0&&<p role="alert">{issues.join(' · ')} Remova ou revise as jornadas antigas antes de salvar.</p>}
  <div>{rows.map((r,i)=><article className="ti-schedule-list-item" key={r.date+'|'+r.coverId+'|'+r.absentId+'|'+i}>
   <div><strong>{r.date.split('-').reverse().join('/')} · {r.coverName}</strong><p>{r.absentName} de folga · {r.shift==='manha'?'Manhã':'Noite'}</p><small>{labels[r.state]} · {r.reason}</small>{r.journey&&<p>{r.journey.start}–{r.journey.end} · {money(r.estimate)}</p>}{r.state==='blocked'&&<p>{r.alternatives?.length?'Alternativas possíveis: '+r.alternatives.join(', ')+'.':'Sem alternativa automática; confira o quadro de Cobertura.'}</p>}</div>
  </article>)}</div>
  {editable&&ready.length===0&&<p role="status">Nenhum remanejamento elegível agora. Confira os motivos acima; uma dobra integral precisa de análise separada.</p>}
  {editable&&<><label><input type="checkbox" checked={reviewed} disabled={!ready.length||issues.length>0} onChange={e=>setReviewKey(e.target.checked?reviewSignature:'')}/> Conferi disponibilidade, intervalos, descanso, aceite e acordo de jornada com os colaboradores.</label><button type="button" disabled={!ready.length||!reviewed||issues.length>0} onClick={apply}>Aplicar remanejamentos elegíveis</button></>}
  {message&&<p role="status">{message}</p>}
  {editable&&hasUnsaved&&onSave&&<><p>As alterações ainda não foram salvas. O quadro de cobertura usa a última versão gravada.</p><button type="button" disabled={!canSave||issues.length>0} onClick={onSave}>Salvar rascunho com coberturas</button></>}
 </details>;
}
