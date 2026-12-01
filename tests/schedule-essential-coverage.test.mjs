import test from 'node:test';
import assert from 'node:assert/strict';
import {essentialCoverageIssues} from '../server/schedules/essential-coverage.js';
import {coverageTimeline} from '../server/schedules/coverage-timeline.js';
import {monthDates} from '../server/schedules/rules.js';

const person=(uid,jobTitle,sector,shift)=>({uid,status:'active',professional:{jobTitle,sector,shift,certifications:['montagem'],availability:[{day:'sab',start:'08:00',end:'16:20'}]}});
const people=[person('m','Cozinheiro','cozinha','manha'),person('n','Cozinheiro','cozinha','noite'),person('g','Gerente','gestao','manha'),person('s','Subgerente','gestao','noite')];
const period='2026-12';
const entries=monthDates(period).flatMap(date=>people.map(p=>({uid:p.uid,date,type:p.uid==='g'?'off':'work'})));
test('equipe reduzida com cozinheiros por turno e subgerente presente não bloqueia',()=>assert.deepEqual(essentialCoverageIssues({period,entries,people}),[]));
test('ausência de cozinheiro em um turno bloqueia',()=>assert.ok(essentialCoverageIssues({period,entries:entries.filter(e=>e.uid!=='n'),people}).every(e=>e.includes('noite'))));
test('ausência de ambos os gestores bloqueia',()=>assert.equal(essentialCoverageIssues({period,entries:entries.filter(e=>e.uid!=='s'),people}).length,31));
test('mínimo total inclui pessoas qualificadas sem duplicar exigência',()=>{
 const date='2026-12-05',staff=Array.from({length:4},(_,i)=>person(String(i),'Cozinheiro','cozinha','manha'));
 const rows=coverageTimeline({date,people:staff,entries:staff.map(p=>({uid:p.uid,date,type:'work'})),requirements:[{sector:'cozinha',weekday:6,start:'09:00',end:'12:00',minimum:4,skill:''},{sector:'cozinha',weekday:6,start:'09:00',end:'12:00',minimum:3,skill:'montagem'}]});
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.deficit===0));
});

test('fechamento de turno ou da unidade dispensa apenas cobertura dos turnos fechados',()=>{
 const period='2026-12';
 const operatingExceptions=[{start:'2026-12-24',end:'2026-12-25',shifts:['manha']},
  {start:'2026-12-31',end:'2027-01-01',shifts:[]}];
 const result=essentialCoverageIssues({period,operatingExceptions});
 assert.equal(result.filter(issue=>issue.startsWith('2026-12-24')).length,2);
 assert.equal(result.some(issue=>issue.startsWith('2026-12-24')&&issue.includes('noite')),false);
 assert.equal(result.some(issue=>issue.startsWith('2026-12-31')),false);
});

test('um cozinheiro cobre outro turno somente com o turno planejado válido',()=>{
 const period='2026-12',date='2026-12-02';
 const people=[{uid:'cook-a',status:'active',jobTitle:'Cozinheiro',shift:'manha',sector:'cozinha'}];
 const journey={shift:'noite',start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'};
 const entries=[{uid:'cook-a',date,type:'work',journey}];
 const issues=essentialCoverageIssues({period,entries,people}).filter(issue=>issue.startsWith(date));
 assert.equal(issues.some(issue=>issue.includes('Cozinha noite')),false);
 assert.equal(issues.some(issue=>issue.includes('Cozinha manhã')),true);
 entries[0].journey.breakEnd='22:40';
 assert.equal(essentialCoverageIssues({period,entries,people}).some(issue=>issue.startsWith(date)&&issue.includes('Cozinha noite')),true);
});
