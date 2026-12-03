import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import RecurringCoveragePlanning from '/src/RecurringCoveragePlanning.jsx';
import RecurringDraftImpact from '/src/RecurringDraftImpact.jsx';
import {recurringCoverageForecast} from '/server/schedules/recurring-coverage.js';
import {CoveragePolicyForm} from '/src/OperationalCoverage.jsx';
import '/src/operations-planning.css';
const period='2099-03';
const morning={start:'08:00',breakStart:'14:00',breakEnd:'15:00',end:'17:24'},night={start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'};
const person=(uid,name,shift)=>({uid,name,status:'active',sector:'cozinha',jobTitle:'Cozinheiro',shift,availability:['dom','seg','ter','qua','qui','sex','sab'].map(day=>({day,...(shift==='manha'?morning:night)}))});
const people=[person('a','Cozinheiro A','noite'),person('b','Cozinheiro B','manha'),person('c','Cozinheiro C','manha')];
const day=new Date(period+'-01T12:00:00Z');
while(day.getUTCDay()!==3||day.getUTCDate()<3)day.setUTCDate(day.getUTCDate()+1);
const dates=Array.from({length:4},(_,i)=>new Date(day.getTime()+(i-1)*86400000).toISOString().slice(0,10));
const entries=dates.flatMap((date,i)=>people.map(p=>({uid:p.uid,date,type:p.uid==='a'&&[1,2].includes(i)||p.uid==='b'&&i===3?'off':'work'})));
const reconcile=roster=>({conflicts:[],entries:entries.map(e=>{const j=roster.journeys.find(j=>j.uid===e.uid&&j.date===e.date);return j?{...e,journey:j}:e;})});
function App(){
 const [policy,setPolicy]=React.useState({holidays:[],strongPeaks:[],peakPeriods:[],countManagement:null,managementPaid:null,frontWeekdayMinimum:null,recurring:[],operatingHours:{weekdays:{manha:morning,noite:night}}});
 const [roster,setRoster]=React.useState({journeys:[]});
 const [opened,setOpened]=React.useState('');
 const request=React.useCallback(async()=>{const rows=recurringCoverageForecast({period,entries:reconcile(roster).entries,people,policy});return {impact:{rows,counts:{eligible:rows.filter(r=>r.state==='ready').length,blocked:rows.filter(r=>r.state==='blocked').length,scheduled:rows.filter(r=>r.state==='scheduled').length,covered:rows.filter(r=>r.state==='covered').length},essential:{before:2,after:0},canApply:true,diagnostics:[],issues:[]}}},[policy,roster]);
 return React.createElement('main',{style:{padding:12,maxWidth:900,margin:'auto'}},
  React.createElement(CoveragePolicyForm,{initial:policy,people,save:next=>{setPolicy(next);return true},busy:false}),
  React.createElement(RecurringDraftImpact,{plans:[{id:'old-draft',title:'Rascunho anterior',period,status:'draft',revision:1}],policy,request,onOpenDraft:setOpened}),
  React.createElement('output',{'aria-label':'Rascunho aberto'},opened),
  React.createElement(RecurringCoveragePlanning,{period,people,entries:reconcile(roster).entries,plans:[],policy,rates:{cook:120},individualRates:{},roster,editable:true,updateRoster:setRoster,reconcile}),
  React.createElement('output',{'aria-label':'Jornadas gravadas'},roster.journeys.length),
  React.createElement('output',{'aria-label':'Política gravada',hidden:true},JSON.stringify(policy)));
}
createRoot(document.getElementById('root')).render(React.createElement(App));
</script></html>`;
test('cobertura fixa por dias e confirmação em lote no celular e desktop',{timeout:45000},async()=>{
 const route='/__recurring_coverage_fixture';
 const vite=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{name:'recurring-fixture',configureServer(server){server.middlewares.use(route,async(_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}catch(e){next(e)}})}}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  for(const width of [320,390,768,1440]){
   const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<=390}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(new URL(route,vite.resolvedUrls.local[0]).href);
   const form=page.locator('.ti-settings-policy');
   const calendar=form.getByRole('button',{name:'Calendário operacional',exact:true});
   await form.getByLabel('Feriados — nova data').fill('2099-03-08');
   await form.locator('.ti-settings-block').filter({has:page.getByRole('heading',{name:'Feriados',exact:true})}).getByRole('button',{name:'Adicionar',exact:true}).click();
   await form.getByText('08/03/2099',{exact:true}).waitFor();
   await form.getByRole('button',{name:'Adicionar período',exact:true}).click();
   await form.getByLabel('Início',{exact:true}).fill('2099-03-10');
   await form.getByLabel('Fim',{exact:true}).fill('2099-03-12');
   await form.getByRole('button',{name:'Equipe mínima',exact:true}).click();
   await form.getByLabel('Mínimo da frente em dia comum').fill('3');
   await form.getByLabel('Gestão conta para o mínimo da frente?').selectOption('false');
   await form.getByRole('button',{name:'Funcionamento',exact:true}).click();
   await form.getByRole('button',{name:'Adicionar período especial',exact:true}).click();
   await form.getByLabel('Início',{exact:true}).fill('2099-03-13');
   await form.getByLabel('Fim',{exact:true}).fill('2099-03-13');
   await form.getByLabel('Noite aberta',{exact:true}).uncheck();
   await form.getByRole('button',{name:'Coberturas fixas',exact:true}).click();
   await form.getByRole('button',{name:'Adicionar cobertura fixa'}).click();
   await page.getByLabel('Na folga fixa de').selectOption('a');
   await page.getByLabel('Pessoa que cobre').selectOption('b');
   await page.getByLabel('Prever cobertura recorrente').check();
   await page.getByLabel('Qualquer dia').uncheck();
   await page.getByLabel('Qua',{exact:true}).check();
   await page.getByLabel('Qui',{exact:true}).check();
   await page.getByLabel('Cobertura remunerada').check();
   await page.getByLabel('Modalidade').selectOption('smart');
   await page.getByLabel('Modalidade').selectOption('additional');
   await page.getByLabel('Modalidade').selectOption('move');
   await form.getByRole('button',{name:'Salvar regras operacionais'}).click();
   const stored=JSON.parse(await page.getByLabel('Política gravada').textContent());
   assert.deepEqual(stored.holidays,['2099-03-08']);
   assert.deepEqual(stored.peakPeriods,[{start:'2099-03-10',end:'2099-03-12'}]);
   assert.equal(stored.frontWeekdayMinimum,3);assert.equal(stored.countManagement,false);
   assert.deepEqual(stored.operatingExceptions,[{start:'2099-03-13',end:'2099-03-13',shifts:['manha']}]);
   assert.deepEqual(stored.recurring,[{absentId:'a',coverId:'b',paid:true,planning:true,weekdays:[3,4],mode:'move'}]);
   assert.equal(await form.getByRole('button',{name:'Salvar regras operacionais'}).isEnabled(),false);
   await calendar.click();await form.getByText('08/03/2099',{exact:true}).waitFor();
   await form.getByRole('button',{name:'Remover Feriados 08/03/2099'}).click();
   await form.getByRole('button',{name:'Descartar alterações'}).click();
   await form.getByText('08/03/2099',{exact:true}).waitFor();
   const impact=page.getByRole('region',{name:'Impacto das coberturas fixas'});
   await impact.getByText('Elegíveis',{exact:true}).waitFor();
   await impact.getByRole('button',{name:'Abrir rascunho para revisão'}).click();
   assert.equal(await page.getByLabel('Rascunho aberto').textContent(),'old-draft');
   await page.getByText('Coberturas fixas previstas · 2',{exact:true}).click();
   await page.getByText('2 possível(is) · 0 para revisão',{exact:true}).waitFor();
   const fixed=page.getByRole('region',{name:'Substitutos fixos definidos'});
   await page.getByRole('region',{name:'Resumo das coberturas'}).getByText('Substitutos definidos',{exact:true}).waitFor();
   assert.equal(await fixed.locator('article').count(),2);
   assert.equal(await page.getByRole('region',{name:'Resumo das coberturas'}).getByText('R$ 240,00',{exact:true}).count(),1);
   await fixed.getByText('Detalhes e validação',{exact:true}).first().click();
   await fixed.getByText('Remanejamento possível, sem dupla contagem de jornada.',{exact:true}).first().waitFor();
   await fixed.getByText('Detalhes e validação',{exact:true}).first().click();
   const area=page.getByLabel('Área',{exact:true}),situation=page.getByLabel('Situação',{exact:true});
   assert.ok(await area.isVisible()&&await situation.isVisible());
   assert.ok((await area.boundingBox()).height>=44&&(await situation.boundingBox()).height>=44,'filters are touch-sized');
   if(width<=390){await area.tap();await area.selectOption('gestao');}
   else {await area.focus();await area.press('ArrowDown');await area.press('ArrowDown');assert.equal(await area.inputValue(),'gestao','keyboard selects area');}
   assert.equal(await fixed.locator('article').count(),0);
   if(width<=390)await area.selectOption('all');
   else {await area.press('Home');assert.equal(await area.inputValue(),'all','keyboard returns to first area');}
   assert.equal(await fixed.locator('article').count(),2);
   assert.equal(await fixed.getByText('Substituto definido · execução a validar',{exact:true}).count(),2);
   assert.equal(await page.getByLabel('Jornadas gravadas').textContent(),'0');
   const apply=page.getByRole('button',{name:'Aplicar remanejamentos elegíveis'});
   assert.equal(await apply.isEnabled(),false);
   const box=await page.getByLabel(/Conferi disponibilidade/).boundingBox();assert.ok(box.width<=22&&box.height<=22,'checkbox compacto');
   if(width<=390){await situation.tap();await situation.selectOption('ready');}
   else {await situation.focus();await situation.press('ArrowDown');assert.equal(await situation.inputValue(),'ready','keyboard selects eligible situations');}
   assert.equal(await page.locator('.ti-recurring-review-list article').count(),2);
   await page.getByLabel(/Conferi disponibilidade/).check();await apply.click();
   await page.getByText('2 jornada(s) aplicada(s) ao rascunho.',{exact:false}).waitFor();
   assert.equal(await page.getByLabel('Jornadas gravadas').textContent(),'2');
   await page.getByText('Nenhum remanejamento elegível agora.',{exact:false}).waitFor();
   if(width<=390)await situation.selectOption('scheduled');
   else {await situation.press('ArrowDown');await situation.press('ArrowDown');await situation.press('ArrowDown');assert.equal(await situation.inputValue(),'scheduled','keyboard selects applied journeys');}
   assert.equal(await page.locator('.ti-recurring-review-list article').count(),2);
   assert.equal(await apply.isVisible(),true);assert.equal(await apply.isEnabled(),false);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
