import test from 'node:test';
import assert from 'node:assert/strict';
import {publishedCoverages} from '../server/schedules/published-coverages.js';
const plan={id:'p',revision:2,period:'2026-12',status:'published',entries:[{uid:'a',date:'2026-12-03',type:'off',name:'Ausente'}]};
const proposal={id:'x',planId:'p',planRevision:2,date:'2026-12-03',operational:true,status:'approved',staffId:'b',name:'Substituto',absentId:'a',shift:'noite',sector:'cozinha',legalReviewConfirmed:true,consentVerified:true,second:{start:'17:24',end:'22:20'},consentEvidence:'private'};
test('approved coverage projects into the official plan without rewriting leave or exposing consent evidence',()=>{
 const result=publishedCoverages(plan,[proposal,{...proposal,id:'old',planRevision:1},{...proposal,id:'pending',status:'pending_approval'},{...proposal,id:'unverified',legalReviewConfirmed:false}],[{planId:'p',date:'2026-12-03',status:'open',shift:'manha',sector:'frente',reason:'Vaga'}]);
 assert.equal(result.coverageAssignments.length,1);assert.equal(result.coverageAssignments[0].absentName,'Ausente');assert.equal(result.coverageAssignments[0].consentEvidence,undefined);assert.equal(result.openCoverage.length,1);assert.equal(plan.entries[0].type,'off');
 assert.deepEqual(publishedCoverages({...plan,status:'draft'},[proposal]).coverageAssignments,[]);
 assert.deepEqual(publishedCoverages(plan,[{...proposal,status:'cancelled'}]).coverageAssignments,[]);
});
test('published remanejamento identifies absent colleague and does not duplicate additional coverage',()=>{
 const record={...plan,entries:[...plan.entries,{uid:'b',name:'Substituto',date:'2026-12-03',type:'work',journey:{recurringFor:'a',shift:'noite',start:'12:56',end:'22:20'}}]};
 const result=publishedCoverages(record);
 assert.equal(result.coverageAssignments[0].status,'remanejamento');assert.equal(result.coverageAssignments[0].absentName,'Ausente');
});
