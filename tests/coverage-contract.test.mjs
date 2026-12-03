import test from 'node:test';
import assert from 'node:assert/strict';
import {coverageDecisionChanges,coverageIdentity,coveragePlanningRows,decideCoverage,reconcileCoverageDecisions,coverageFinancialSummary} from '../server/schedules/coverage-contract.js';
import {fixedResponsibilities} from '../server/schedules/fixed-responsibility.js';
import {publishedCoverages} from '../server/schedules/published-coverages.js';
import {wholeTurnAssignment,reviewCoverageAssignment} from '../server/coverage/operational.js';
const date='2026-12-03',period='2026-12';
const morning={start:'08:00',breakStart:'14:00',breakEnd:'15:00',end:'17:24'};
const night={start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'};
const person=(uid,jobTitle,shift,sector)=>({uid,name:uid,status:'active',jobTitle,shift,sector,availability:[{day:'qui',...(shift==='manha'?morning:night)}]});
const people=[person('Rodolfo','Cozinheiro','noite','cozinha'),person('Suberlanio','Cozinheiro','manha','cozinha'),person('Edielson','Gerente','manha','gestao'),person('Judson','Subgerente','noite','gestao')];
const entries=people.map(p=>({uid:p.uid,date,type:['Rodolfo','Edielson'].includes(p.uid)?'off':'work'}));
const policy={managementPaid:true,recurring:[{absentId:'Rodolfo',coverId:'Suberlanio',planning:true,mode:'smart',paid:true}],operatingHours:{weekdays:{manha:morning,noite:night}}};
const input={period,entries,people,policy,rates:{cook:120,submanager:120}};
test('responsibility confirmation is independent from incompatible extra work and does not mutate roster',()=>{
 const before=JSON.stringify(entries),rows=fixedResponsibilities(input),cook=rows.find(r=>r.staffId==='Suberlanio');
 assert.equal(rows.length,2);assert.equal(cook.status,'fixed_planned');
 const decisions=decideCoverage(rows,{},coverageIdentity(cook),'confirmed');
 assert.equal(coveragePlanningRows(rows,decisions).find(r=>r.staffId==='Suberlanio').planningState,'confirmed');
 assert.equal(JSON.stringify(entries),before);
 const assignment=wholeTurnAssignment({window:night},{scheduled:true,hours:morning});
 assert.equal(reviewCoverageAssignment(assignment).state,'blocked');
 const projection=publishedCoverages({id:'p',period,status:'published',entries,fixedCoveragePlan:coveragePlanningRows(rows,decisions)});
 assert.equal(projection.coverageAssignments.find(r=>r.staffId==='Suberlanio').planningState,'confirmed');
});
test('changed schedules invalidate a confirmed responsibility and preserve the real absence',()=>{
 const rows=fixedResponsibilities(input),cook=rows.find(r=>r.staffId==='Suberlanio');
 const decisions=decideCoverage(rows,{},coverageIdentity(cook),'confirmed');
 const changed=fixedResponsibilities({...input,entries:entries.map(e=>e.uid==='Suberlanio'?{...e,type:'off'}:e)});
 assert.equal(changed.find(r=>r.staffId==='Suberlanio').status,'fixed_unavailable');
 assert.deepEqual(reconcileCoverageDecisions(changed,decisions),{});
});
test('dismissal and reopen do not create financial obligations',()=>{
 const rows=fixedResponsibilities(input),cook=rows.find(r=>r.staffId==='Suberlanio'),id=coverageIdentity(cook);
 const decisions=decideCoverage(rows,{},id,'dismissed');
 const planned=coveragePlanningRows(rows,decisions);
 assert.equal(coverageFinancialSummary(planned).planned.amount,120);
 assert.equal(coverageFinancialSummary(planned).payable.count,0);
 assert.deepEqual(decideCoverage(rows,decisions,id,'proposed'),{});
});
test('financial stages replace the matching forecast and retain paid history',()=>{
 const rows=coveragePlanningRows(fixedResponsibilities(input));
 const proposal={id:'p1',operational:true,staffId:'Suberlanio',absentId:'Rodolfo',date,planRevision:3,practicePayment:120};
 const approved=coverageFinancialSummary(rows,[{...proposal,status:'approved'}],3);
 assert.equal(approved.planned.amount,120);assert.equal(approved.committed.amount,120);
 const paid=coverageFinancialSummary(rows,[{...proposal,status:'paid',fee:{amount:120}}],4);
 assert.equal(paid.planned.amount,120);assert.equal(paid.paid.amount,120);
 const obsolete=coverageFinancialSummary(rows,[{...proposal,status:'approved'}],4);
 assert.equal(obsolete.planned.amount,240);assert.equal(obsolete.committed.count,0);
});

test('published fixed coverage never exposes internal alternatives, rates or reasons',()=>{
 const row=coveragePlanningRows(fixedResponsibilities(input))[0];
 const fixed={...row,alternatives:[{staffId:'other',estimate:250}],reason:'internal note',estimate:120,first:{...row.first,estimate:140}};
 const {coverageAssignments:[publicRow]}=publishedCoverages({id:'p',period,status:'published',entries,fixedCoveragePlan:[fixed]});
 assert.equal(publicRow.staffId,row.staffId);
 for(const field of ['alternatives','estimate','reason','originalStaffId'])assert.equal(Object.hasOwn(publicRow,field),false);
 assert.equal(Object.hasOwn(publicRow.first,'estimate'),false);
});

test('an approved replacement supersedes the original forecast rather than adding a fee',()=>{
 const rows=coveragePlanningRows(fixedResponsibilities(input));
 const approved={id:'new',operational:true,staffId:'Darlan',absentId:'Rodolfo',date,planRevision:3,practicePayment:115,status:'approved'};
 const summary=coverageFinancialSummary(rows,[approved],3);
 assert.deepEqual(summary.planned,{count:1,amount:120,unknown:0});
 assert.deepEqual(summary.committed,{count:1,amount:115,unknown:0});
});

test('public projection supersedes the original fixed indication when a different person is approved',()=>{
 const rows=coveragePlanningRows(fixedResponsibilities(input));
 const approved={id:'new',planId:'p',planRevision:3,operational:true,staffId:'Darlan',absentId:'Rodolfo',date,status:'approved',legalReviewConfirmed:true,consentVerified:true,second:{start:'17:24',end:'22:20'}};
 const plan={id:'p',revision:3,period,status:'published',entries,fixedCoveragePlan:rows};
 assert.deepEqual(publishedCoverages(plan,[approved]).coverageAssignments.filter(r=>r.absentId==='Rodolfo').map(r=>r.staffId),['Darlan']);
});

test('decision audit distinguishes invalidation from reopening and stores the previous substitute',()=>{
 const previous={a:{state:'replaced',staffId:'other',fingerprint:'original'},b:{state:'confirmed',fingerprint:'previous'}};
 const changes=coverageDecisionChanges(previous,{a:previous.a},{});
 assert.deepEqual(changes.map(({id,reason})=>[id,reason]),[['a','occurrence_no_longer_matches'],['b','reopened_by_manager']]);
 assert.deepEqual(changes[0].previous,{state:'replaced',staffId:'other'});
});

test('a legacy decision is retained under the same need when a saved draft is refreshed',()=>{
 const rows=fixedResponsibilities(input),row=rows.find(r=>r.absentId==='Rodolfo');
 const id=coverageIdentity(row);
 const decision=decideCoverage(rows,{},id,'confirmed')[id];
 const legacy={[id+'|'+row.staffId]:decision};
 assert.deepEqual(reconcileCoverageDecisions(rows,legacy),{[id]:decision});
 assert.equal(coveragePlanningRows(rows,legacy).find(r=>r.absentId==='Rodolfo').coverageId,id);
});
