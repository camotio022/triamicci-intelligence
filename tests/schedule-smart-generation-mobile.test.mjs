import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1">
<div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import SchedulePlanner from '/src/SchedulePlanner.jsx';
import {FeedbackProvider} from '/src/FeedbackProvider.jsx';
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,
 React.createElement(SchedulePlanner,{membership:{role:'manager',unitId:'january-test'},initialPlanId:'january-test'})));
</script></html>`;
const apiMock=`
 const days=['dom','seg','ter','qua','qui','sex','sab'];
 const person=(id,jobTitle,sector)=>({id,name:id,status:'active',shift:'manha',sector,jobTitle,fixedWeekday:1,
   availability:days.map(day=>({day,start:'08:00',end:'16:00'}))});
 const registry=[person('Cozinheiro fictício','Cozinheiro','cozinha'),person('Gerente fictício','Gerente','gestao')];
 registry[0].id='cook';registry[1].id='manager';
 const period='2027-01';
 const roster={weekly:{},sundayFixed:{cook:1,manager:1},sundays:{cook:period+'-10',manager:period+'-17'},lockedSundays:['cook','manager']};
 const schedule={id:'january-test',period,title:'Janeiro isolado',status:'draft',roster,revision:1};
 const operatingExceptions=[
  {start:period+'-01',end:period+'-09',shifts:[]},
  {start:period+'-10',end:period+'-10',shifts:['manha']},
  {start:period+'-11',end:period+'-16',shifts:[]},
  {start:period+'-17',end:period+'-17',shifts:['manha']},
  {start:period+'-18',end:period+'-31',shifts:[]},
 ];
 window.__scheduleActions=[];
 export async function requestJson(_path,data){
  window.__scheduleActions.push(data.action);
  if(data.action==='list')return {schedules:[schedule]};
  if(data.action==='masterRegistryPreview')return {activated:true,registry};
  if(data.action==='leaveList')return {requests:[]};
  if(data.action==='planningRules')return {operationalPolicy:{operatingExceptions}};
  if(data.action==='reviewReinforcements')return {id:schedule.id,revision:schedule.revision};
  if(data.action==='saveDraft'){
   window.__savedDraft=data;
   Object.assign(schedule,{roster:data.roster,entries:data.entries,revision:2});
   return {id:schedule.id,revision:2,message:'Rascunho de teste salvo'};
  }
  throw Error('Unexpected action: '+data.action);
 }
`;

test('Planejamento inteligente gera, avisa e salva apenas um rascunho fictício no celular e desktop', {timeout:40000},async()=>{
 const route='/__january_smart_generation';
 const mocks={
  './api-client.js':apiMock,
  './useUnitLive.js':"import {useEffect} from 'react'; export function useUnitLive(id,refresh){useEffect(()=>{void refresh(true)},[id]);}",
  './firebase.js':"export const sessionAuth={currentUser:null};",
  './api-fetch.js':"export const apiFetch=()=>Promise.reject(Error('Unexpected live request'));",
 };
 const server=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{
  name:'january-schedule-fixture',enforce:'pre',
  resolveId(source,importer){if(importer?.endsWith('/src/SchedulePlanner.jsx')&&Object.hasOwn(mocks,source))return '\0mock-january:'+source;},
  load(id){if(id.startsWith('\0mock-january:'))return mocks[id.split(':')[1]];},
  configureServer(vite){
   vite.middlewares.use(route,async (_req,res,next)=>{try{
    res.setHeader('Content-Type','text/html');
    res.end(await vite.transformIndexHtml(route,fixture));
   }catch(e){next(e);}});
  },
 }]});
 let browser;
 try{
  await server.listen();
  browser=await chromium.launch({headless:true});
  for(const width of [390,1440]){
   const page=await browser.newPage({viewport:{width,height:860},isMobile:width===390,hasTouch:width===390});
   await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
   await page.clock.setFixedTime(new Date('2026-12-10T15:00:00Z'));
   await page.goto(new URL(route,server.resolvedUrls.local[0]).href);
   await page.getByText('Janeiro isolado · 01/2027',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Gerar escala do mês'}).click();
   await page.getByRole('alertdialog').getByRole('button',{name:'Confirmar',exact:true}).click();
   await page.getByText('Proposta mensal gerada.',{exact:false}).waitFor();
   await page.getByText('Domingos abaixo do mínimo de equipe',{exact:true}).waitFor();
   await page.getByText('Ver datas e turnos',{exact:true}).click();
   await page.getByText('10/01 · Cozinha manhã · Abaixo de 4 em parte do turno',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.__scheduleActions.includes('saveDraft')),false);
   await page.getByRole('button',{name:/^Salvar( rascunho)?$/}).click();
   await page.getByText('Rascunho de teste salvo',{exact:true}).waitFor();
   const {draft,actions}=await page.evaluate(()=>({draft:window.__savedDraft,actions:window.__scheduleActions}));
   assert.equal(draft.period,'2027-01');
   assert.equal(draft.roster.sundays.cook,'2027-01-10');
   assert.equal(draft.roster.sundays.manager,'2027-01-17');
   assert.equal(actions.filter(x=>x==='saveDraft').length,1);
   assert.ok(!actions.some(x=>['publish','submit','approve'].includes(x)));
   await page.close();
  }
 }finally{await browser?.close();await server.close();}
});
