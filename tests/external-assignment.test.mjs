import test from 'node:test';
import assert from 'node:assert/strict';
import {externalAssignment} from '../server/coverage/external-assignment.js';

const date='2026-12-03';
const person={uid:'outside',name:'Externo',jobTitle:'Cozinheiro',sector:'cozinha',status:'active',
 availability:[{day:'qui',start:'12:56',end:'22:20'}]};
const second={start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'};
const policy={operatingHours:{weekdays:{noite:second}}};
const row={shift:'noite',sector:'cozinha',roleGap:1,skillGap:0,headcountGap:0,candidates:[],coverageWindow:{start:second.start,end:second.end}};
const assign=(patch={})=>externalAssignment({row,person,date,policy,...patch});
test('external proposal takes the whole configured shift with existing break',()=>{
 assert.deepEqual(assign().second,second);assert.equal(assign().first,null);assert.equal(assign().candidate.matchesRole,true);
});
test('external priority does not displace a compatible full-shift internal option',()=>{
 assert.equal(assign({row:{...row,candidates:[{uid:'inside',scheduled:false,hours:{start:second.start,end:second.end},matchesRole:true}]}}),null);
});
test('external assignment needs a compatible role, proven full shift and no incompatible pause',()=>{
 assert.equal(assign({person:{...person,jobTitle:'Auxiliar de cozinha'}}),null);
 assert.equal(assign({person:{...person,availability:[{day:'qui',start:'14:00',end:'22:20'}]}}),null);
 assert.equal(assign({person:{...person,availability:[{...person.availability[0],breakStart:'16:30',breakEnd:'17:00'}]}}),null);
 assert.equal(assign({policy:{}}),null);
});
