import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import RecurringCoveragePlanning from '/src/RecurringCoveragePlanning.jsx';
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
 return React.createElement('main',{style:{padding:12,maxWidth:900,margin:'auto'}},
  React.createElement(CoveragePolicyForm,{initial:policy,people,save:setPolicy,busy:false}),
  React.createElement(RecurringCoveragePlanning,{period,people,entries:reconcile(roster).entries,plans:[],policy,rates:{cook:120},individualRates:{},roster,editable:true,updateRoster:setRoster,reconcile}),
  React.createElement('output',{'aria-label':'Jornadas gravadas'},roster.journeys.length));
}
createRoot(document.getElementById('root')).render(React.createElement(App));
</script></html>`;
test('cobertura fixa por dias e confirmação em lote no celular e desktop',{timeout:45000},async()=>{
 const route='/__recurring_coverage_fixture';
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'recurring-fixture',configureServer(server){server.middlewares.use(route,async(_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}catch(e){next(e)}})}}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  for(const width of [360,1440]){
   const page=await browser.newPage({viewport:{width,height:850}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(new URL(route,vite.resolvedUrls.local[0]).href);
   await page.getByRole('button',{name:'Adicionar cobertura fixa'}).click();
   await page.getByLabel('Na folga fixa de').selectOption('a');
   await page.getByLabel('Pessoa que cobre').selectOption('b');
   await page.getByLabel('Prever automaticamente nas escalas (cozinheiros)').check();
   await page.getByLabel('Qualquer dia').uncheck();
   await page.getByLabel('Qua',{exact:true}).check();
   await page.getByLabel('Qui',{exact:true}).check();
   await page.getByLabel('Cobertura remunerada').check();
   await page.getByRole('button',{name:'Salvar regras operacionais'}).click();
   await page.getByText('Coberturas fixas previstas · 2',{exact:true}).click();
   await page.getByText('2 possível(is) · 0 para revisão',{exact:true}).waitFor();
   const apply=page.getByRole('button',{name:'Aplicar remanejamentos elegíveis'});
   assert.equal(await apply.isEnabled(),false);
   await page.getByLabel(/Conferi disponibilidade/).check();await apply.click();
   await page.getByText('2 jornada(s) aplicada(s) ao rascunho.',{exact:false}).waitFor();
   assert.equal(await page.getByLabel('Jornadas gravadas').textContent(),'2');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
