import {fixedResponsibilities} from './fixed-responsibility.js';
import {coveragePlanningRows,coverageIdentity,coverageFinancialSummary} from './coverage-contract.js';
import {carryFiveTwoRoster,inheritBoundaryPairs,reconcileDraftStaff,reconcileFiveTwo} from './five-two.js';
import {operatingExceptionsForMonth} from './operating-days.js';
import {recurringCoverageForecast,recurringJourneyIssues} from './recurring-coverage.js';
import {essentialCoverageIssues} from './essential-coverage.js';

export function recurringDraftImpact({plan,people,plans=[],approvedLeaves=[],policy={},rates={},individualRates={},today,proposals=[]}){
 const period=plan.period;
 const active=people.filter(p=>p.status==='active');
 const inherited=carryFiveTwoRoster(period,plans,active);
 const raw=plan.roster;
 const boundary=inheritBoundaryPairs({period,roster:raw,plans,members:active});
 const roster=reconcileDraftStaff({...boundary.roster,sundayPolicy:'replacement',sundayFixed:{...inherited.sundayFixed,...raw.sundayFixed}},active);
 const timeOffExceptions=operatingExceptionsForMonth(period,policy.timeOffExceptions);
 const reconcile=next=>reconcileFiveTwo({period,members:active,roster:next,plans,approvedLeaves,timeOffExceptions});
 const resolved=reconcile(roster);
 const input={period,entries:resolved.entries,people:active,plans,policy,rates,individualRates,today};
 const fixed=coveragePlanningRows(fixedResponsibilities({...input,proposals:proposals.filter(p=>p.planRevision===plan.revision||['completed','paid'].includes(p.status))}).filter(r=>r.date>=today),roster.coverageDecisions);
 const dismissed=new Set(fixed.filter(r=>r.planningState==='dismissed').map(coverageIdentity));
 const rows=recurringCoverageForecast(input).filter(r=>!dismissed.has(coverageIdentity(r)));
 const issues=recurringJourneyIssues({...input,roster});
 const diagnostics=[];
 for(const rule of policy.recurring||[]){
  if(rule.planning!==true)continue;
  const absent=active.find(p=>p.uid===rule.absentId),cover=active.find(p=>p.uid===rule.coverId);
  if(!absent||!cover)diagnostics.push('Uma regra contém colaborador inativo ou indisponível no Cadastro Mestre.');
  else if(!rows.some(r=>r.absentId===rule.absentId&&r.coverId===rule.coverId))diagnostics.push(absent.name+' → '+cover.name+': nenhuma folga correspondente nas datas futuras deste rascunho.');
 }
 if(resolved.conflicts.length)diagnostics.push('Há conflito na semana compartilhada com a escala vizinha.');
 const eligible=rows.filter(r=>r.state==='ready');
 const next={...roster,journeys:[...(roster.journeys||[]),...eligible.map(r=>r.journey)]};
 const projected=reconcile(next);
 const combined=recurringJourneyIssues({...input,roster:next,entries:projected.entries});
 const canApply=!resolved.conflicts.length&&!issues.length&&!projected.conflicts.length&&!combined.length;
 if(!canApply&&eligible.length)diagnostics.push('Revise as jornadas já planejadas ou os conflitos entre regras antes de aplicar o conjunto.');
 const essential=entries=>essentialCoverageIssues({period,entries,people:active,operatingExceptions:policy.operatingExceptions}).filter(i=>i.slice(0,10)>=today);
 const before=essential(resolved.entries),after=canApply?essential(projected.entries):before;
 return {rows,fixed,financial:coverageFinancialSummary(fixed,proposals,plan.revision),issues,diagnostics,canApply,counts:{eligible:eligible.length,extraReview:rows.filter(r=>r.state==='extra_review').length,blocked:rows.filter(r=>r.state==='blocked').length,scheduled:rows.filter(r=>r.state==='scheduled').length,covered:rows.filter(r=>r.state==='covered').length},
  essential:{before:before.length,after:after.length,resolved:before.filter(i=>!after.includes(i)),newIssues:after.filter(i=>!before.includes(i))}};
}
