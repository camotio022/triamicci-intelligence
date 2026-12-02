import test from 'node:test';
import assert from 'node:assert/strict';
import {recurringCoverageForecast,recurringJourneyIssues,validRecurringOptions,verifiedRecurringReinforcements} from '../server/schedules/recurring-coverage.js';
import {essentialCoverageIssues} from '../server/schedules/essential-coverage.js';
import {evaluateOperationalDay,validOperationalPolicy} from '../server/coverage/operational.js';
import {fiveTwoEntries,validateFiveTwoRoster} from '../server/schedules/five-two.js';

const period='2026-12';
const morning={start:'08:00',breakStart:'14:00',breakEnd:'15:00',end:'17:24'};
const night={start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'};
const person=(uid,shift)=>({uid,name:uid,status:'active',sector:'cozinha',jobTitle:'Cozinheiro',shift,availability:['dom','seg','ter','qua','qui','sex','sab'].map(day=>({day,...(shift==='manha'?morning:night)}))});
const people=[person('absent','noite'),person('cover','manha'),person('other','manha')];
const policy={holidays:[],strongPeaks:[],peakPeriods:[],countManagement:null,managementPaid:null,frontWeekdayMinimum:null,recurring:[{absentId:'absent',coverId:'cover',paid:true,planning:true,weekdays:[3,4]}],operatingHours:{weekdays:{manha:morning,noite:night}}};
const entries=['01','02','03','04','05'].flatMap(d=>people.map(p=>({uid:p.uid,date:period+'-'+d,type:p.uid==='absent'&&['02','03'].includes(d)||p.uid==='cover'&&d==='04'?'off':'work'})));
const forecast=(overrides={})=>recurringCoverageForecast({period,people,entries,policy,rates:{cook:120},...overrides});
const planned=rows=>({journeys:rows.filter(r=>r.state==='ready').map(r=>r.journey)});
const withJourneys=(base,roster)=>base.map(e=>{const j=roster.journeys.find(j=>j.uid===e.uid&&j.date===e.date);return j?{...e,journey:j}:e;});

test('quarta e quinta consecutivas entram juntas quando há descanso e outro cozinheiro pela manhã',()=>{
 const rows=forecast();assert.deepEqual(rows.map(r=>[r.date,r.state,r.estimate]),[['2026-12-02','ready',120],['2026-12-03','ready',120]]);
 const roster=planned(rows),effective=withJourneys(entries,roster);
 assert.deepEqual(recurringJourneyIssues({period,roster,entries:effective,people,plans:[],policy}),[]);
 assert.equal(effective.filter(e=>e.uid==='cover'&&e.date==='2026-12-02').length,1);
 const before=essentialCoverageIssues({period,entries,people});
 const after=essentialCoverageIssues({period,entries:effective,people});
 assert.ok(before.includes('2026-12-02 · Cozinha noite · Falta cozinheiro'));
 assert.ok(!after.includes('2026-12-02 · Cozinha noite · Falta cozinheiro'));
 assert.ok(!after.includes('2026-12-02 · Cozinha manhã · Falta cozinheiro'));
 const evaluation=evaluateOperationalDay({date:'2026-12-02',entries:effective,people,policy});
 assert.equal(evaluation.shifts.find(r=>r.shift==='noite'&&r.sector==='cozinha').people.filter(p=>p.uid==='cover').length,1);
 assert.equal(evaluation.shifts.find(r=>r.shift==='manha'&&r.sector==='cozinha').people.some(p=>p.uid==='cover'),false);
 assert.equal(evaluation.recurring.find(r=>r.uid==='cover')?.applied,true);
});
test('retorno à manhã na sexta viola descanso e impede o bloco consecutivo',()=>{
 const altered=entries.map(e=>e.uid==='cover'&&e.date==='2026-12-04'?{...e,type:'work'}:e);
 assert.deepEqual(forecast({entries:altered}).map(r=>r.state),['blocked','blocked']);
});
test('não inventa dobra quando não há segundo cozinheiro no turno original',()=>{
 const altered=entries.map(e=>e.uid==='other'&&e.date==='2026-12-02'?{...e,type:'off'}:e);
 const rows=forecast({entries:altered});assert.equal(rows[0].state,'blocked');assert.match(rows[0].reason,/turno de origem/);
});
test('folga mensal, troca da folga, fechamento e datas passadas são respeitados',()=>{
 const altered=entries.map(e=>e.uid==='absent'&&e.date==='2026-12-02'?{...e,type:'work'}:e.uid==='absent'&&e.date==='2026-12-03'?{...e,type:'monthly_sunday'}:e);
 assert.deepEqual(forecast({entries:altered}).map(r=>r.date),['2026-12-03']);
 assert.deepEqual(forecast({today:'2026-12-04'}),[]);
 assert.deepEqual(forecast({policy:{...policy,operatingExceptions:[{start:'2026-12-02',end:'2026-12-03',shifts:['manha']}]}}),[]);
});
test('regra removida, substituto inativo, horário alterado ou folga impedem confirmação antiga',()=>{
 const roster=planned(forecast()),effective=withJourneys(entries,roster);
 assert.equal(recurringJourneyIssues({period,roster,entries:effective,people,plans:[],policy:{...policy,recurring:[]}}).length,2);
 assert.ok(recurringJourneyIssues({period,roster,entries:effective,people:people.map(p=>p.uid==='cover'?{...p,status:'inactive'}:p),plans:[],policy}).length);
 assert.ok(recurringJourneyIssues({period,roster,entries:effective.map(e=>e.uid==='cover'&&e.date==='2026-12-03'?{...e,type:'leave'}:e),people,plans:[],policy}).length);
 const forged={journeys:roster.journeys.map(j=>({...j,start:'13:00'}))};
 assert.ok(recurringJourneyIssues({period,roster:forged,entries:withJourneys(entries,forged),people,plans:[],policy}).length);
});
test('regra antiga compatível, dias válidos e metadado da jornada preservado',()=>{
 assert.equal(validRecurringOptions({}),true);assert.equal(validRecurringOptions({weekdays:[3,4]}),true);
 assert.equal(validRecurringOptions({weekdays:[]}),false);assert.equal(validRecurringOptions({weekdays:[3,3]}),false);
 assert.equal(validOperationalPolicy(policy),true);
 assert.equal(validOperationalPolicy({...policy,recurring:[{...policy.recurring[0],weekdays:[9]}]}),false);
 assert.equal(forecast({policy:{...policy,recurring:[{absentId:'absent',coverId:'cover',paid:true}]}}).length,0);
 const roster={weekly:{},sundays:{},journeys:planned(forecast()).journeys};
 assert.deepEqual(validateFiveTwoRoster({period,roster,members:people}),[]);
 assert.equal(fiveTwoEntries({period,members:people,roster}).find(e=>e.uid==='cover'&&e.date==='2026-12-02').journey.recurringFor,'absent');
});
test('projeção sem jornada confirmada não credita automaticamente cobertura',()=>{
 const evaluation=evaluateOperationalDay({date:'2026-12-02',entries,people,policy});
 assert.equal(evaluation.shifts.find(r=>r.shift==='noite'&&r.sector==='cozinha').roleGap,1);
 assert.equal(evaluation.recurring.find(r=>r.uid==='cover').available,false);
});

test('modo adicional conserva turno original e bloqueia extensão excessiva',()=>{
 const additional={...policy,recurring:[{...policy.recurring[0],mode:'additional'}]};
 const rows=forecast({policy:additional});
 assert.deepEqual(rows.map(r=>r.state),['blocked','blocked']);
 assert.match(rows[0].reason,/limite conservador/);
 assert.equal(rows.some(r=>r.journey),false);
 assert.equal(validRecurringOptions({mode:'additional'}),true);
 assert.equal(validRecurringOptions({mode:'automatic_double'}),false);
 const evaluation=evaluateOperationalDay({date:'2026-12-02',entries,people,policy:additional});
 assert.equal(evaluation.shifts.find(r=>r.shift==='noite'&&r.sector==='cozinha').roleGap,1);
});
test('reforço curto vira previsão revisável, nunca remanejamento ou aprovação',()=>{
 const shortMorning={start:'08:00',breakStart:'10:00',breakEnd:'10:30',end:'13:00'};
 const shortNight={start:'12:00',breakStart:'14:00',breakEnd:'15:00',end:'17:00'};
 const shortPeople=people.map(p=>({...p,availability:p.availability.map(s=>({day:s.day,...(p.shift==='manha'?shortMorning:shortNight)}))}));
 const additional={...policy,operatingHours:{weekdays:{manha:shortMorning,noite:shortNight}},recurring:[{...policy.recurring[0],mode:'additional'}]};
 const rows=forecast({people:shortPeople,policy:additional});
 assert.deepEqual(rows.map(r=>r.state),['extra_review','extra_review']);
 assert.deepEqual(rows[0].extra.second,{start:'13:00',end:'17:00'});
 assert.equal(rows[0].extra.coveredStartRequired,true);
 assert.equal(rows[0].journey,undefined);
 assert.equal(planned(rows).journeys.length,0);
});
test('horário de destino ausente informa a origem do cadastro e não inventa horário',()=>{
 const incomplete=people.map(p=>p.uid==='absent'?{...p,availability:p.availability.filter(s=>s.day!=='qua')}:p);
 const rows=forecast({people:incomplete,policy:{...policy,operatingHours:{}}});
 assert.match(rows[0].reason,/Ficha de absent.*horário não cadastrado/);
 assert.equal(rows[0].state,'blocked');
});

test('modo inteligente tenta remanejamento e mantém diagnóstico da dobra excessiva',()=>{
 const smart={...policy,recurring:[{...policy.recurring[0],mode:'smart'}]};
 assert.equal(validOperationalPolicy(smart),true);
 assert.deepEqual(forecast({policy:smart}).map(r=>r.state),['ready','ready']);
 const altered=entries.map(e=>e.uid==='other'&&e.date==='2026-12-02'?{...e,type:'off'}:e);
 const row=forecast({policy:smart,entries:altered})[0];
 assert.equal(row.state,'blocked');assert.match(row.moveReason,/turno de origem/);assert.match(row.additionalReason,/limite conservador/);
 assert.equal(row.extra.habitualMinutes,504);assert.equal(row.extra.extraMinutes,296);assert.equal(row.extra.totalMinutes,800);
 assert.deepEqual(row.offDayAlternatives,['other']);
 assert.equal(row.journey,undefined);
 assert.equal(essentialCoverageIssues({period,entries:altered,people}).includes('2026-12-02 · Cozinha noite · Falta cozinheiro'),true);
});
test('modo inteligente preserva jornada aplicada e rejeita modo desconhecido',()=>{
 const smart={...policy,recurring:[{...policy.recurring[0],mode:'smart'}]};
 const roster=planned(forecast({policy:smart}));
 assert.deepEqual(recurringJourneyIssues({period,roster,entries:withJourneys(entries,roster),people,plans:[],policy:smart}),[]);
 assert.equal(validRecurringOptions({mode:'force'}),false);
});

test('somente reforço integral aprovado e compatível pode suprir a pendência essencial',()=>{
 const first={start:'08:00',breakStart:'10:00',breakEnd:'10:30',end:'12:00'};
 const second={start:'12:00',breakStart:'14:00',breakEnd:'14:30',end:'16:00'};
 const team=people.map(p=>({...p,availability:p.availability.map(s=>({day:s.day,...(p.shift==='manha'?first:second)}))}));
 const shortPolicy={...policy,operatingHours:{weekdays:{manha:first,noite:second}},recurring:[{...policy.recurring[0],mode:'additional'}]};
 const plan={id:'plan-a',revision:2,period,entries};
 const proposal={id:'coverage-a',planId:plan.id,planRevision:2,operational:true,status:'approved',staffId:'cover',accountUid:null,sector:'cozinha',shift:'noite',date:'2026-12-02',first:{start:first.start,end:first.end},second:{...second},legalReviewConfirmed:true,consentVerified:true,consentPending:true,consentEvidence:'Aceite confirmado presencialmente',createdBy:'manager-a',decidedBy:'manager-b'};
 const input={plan,people:team,policy:shortPolicy,proposals:[proposal]};
 const verified=verifiedRecurringReinforcements(input);
 assert.equal(verified.length,1);
 assert.equal(verified[0].staffId,'cover');
 assert.equal(plan.entries.filter(e=>e.uid==='cover'&&e.date===proposal.date).length,1);
 const before=essentialCoverageIssues({period,entries,people:team});
 const after=essentialCoverageIssues({period,entries,people:team,reinforcements:verified});
 assert.ok(before.includes('2026-12-02 · Cozinha noite · Falta cozinheiro'));
 assert.ok(!after.includes('2026-12-02 · Cozinha noite · Falta cozinheiro'));
 assert.ok(!after.includes('2026-12-02 · Cozinha manhã · Falta cozinheiro'));
 for(const patch of [{status:'pending_approval'},{planRevision:1},{decidedBy:proposal.createdBy},{legalReviewConfirmed:false},{consentVerified:false},{second:{...second,start:'13:00'},coveredStart:true},{second:{start:'12:00',end:'16:00'}},{second:{...second,breakStart:'13:30'}}]){
  assert.deepEqual(verifiedRecurringReinforcements({...input,proposals:[{...proposal,...patch}]}),[]);
 }
 assert.deepEqual(verifiedRecurringReinforcements({...input,approvedLeaves:[{uid:'cover',date:proposal.date}]}),[]);
 assert.deepEqual(verifiedRecurringReinforcements({...input,proposals:[proposal,{...proposal,id:'duplicate'}]}),[]);
 assert.deepEqual(verifiedRecurringReinforcements({...input,policy:{...shortPolicy,recurring:[]}}),[]);
 assert.deepEqual(verifiedRecurringReinforcements({...input,people:team.map(p=>p.uid==='cover'?{...p,status:'inactive'}:p)}),[]);
 assert.deepEqual(verifiedRecurringReinforcements({...input,policy:{...shortPolicy,operatingExceptions:[{start:proposal.date,end:proposal.date,shifts:['manha']}]}}),[]);
 assert.deepEqual(verifiedRecurringReinforcements({...input,proposals:[proposal,{...proposal,id:'adjacent',date:'2026-12-01',second:{start:'20:00',end:'23:00'}}]}),[]);
});
