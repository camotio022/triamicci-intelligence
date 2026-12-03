import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from './helpers/browser.mjs';

const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1">
<div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import '/src/styles.css';
import '/src/responsive-system.css';
import '/src/v4-foundation.css';
import {FeedbackProvider} from '/src/FeedbackProvider.jsx';
import SchedulePlanner from '/src/SchedulePlanner.jsx';
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,
 React.createElement('main',{style:{margin:'auto',maxWidth:'1180px',padding:'12px',boxSizing:'border-box'}},
 React.createElement(SchedulePlanner,{membership:{role:'admin',unitId:'fixture'}}))));
</script></html>`;
const responses=`
 const person={id:'u',name:'Cozinheiro de teste',jobTitle:'Cozinheiro',status:'active',sector:'cozinha',shift:'manha',availability:[]};
 const plan={id:'p',title:'Escala fictícia da equipe',period:'2026-12',revision:1,status:'draft',roster:{weekly:{},sundays:{}},entries:[]};
 export async function requestJson(_path,{action}){
  window.fixtureCalls=(window.fixtureCalls||[]).concat(action);
  if(action==='list')return {schedules:[plan]};
  if(action==='masterRegistryPreview')return {activated:true,registry:[person]};
  if(action==='leaveList')return {requests:[]};
  if(action==='reviewReinforcements')return {id:plan.id,revision:1,reinforcements:[]};
  return {requirements:[],operationalPolicy:{}};
 }
`;

test('controle compacto de Escalas funciona em celular e desktop sem mutar o rascunho',{timeout:50000},async()=>{
 const cacheDir=await mkdtemp(join(tmpdir(),'tri-schedule-shell-')),route='/__schedule_compact_shell';
 const vite=await createServer({configFile:false,cacheDir,server:{host:'127.0.0.1',port:0},plugins:[{
  name:'schedule-compact-shell-fixture',enforce:'pre',
  resolveId(id){if(id==='./api-client.js'||id==='./useUnitLive.js'||id==='./firebase.js')return '\0fixture-'+id.slice(2)},
  load(id){
   if(id==='\0fixture-api-client.js')return responses;
   if(id==='\0fixture-useUnitLive.js')return 'import {useEffect} from "react"; export function useUnitLive(unit,load){useEffect(()=>{load(true)},[unit]);return {status:"live"}}';
   if(id==='\0fixture-firebase.js')return 'export const auth={currentUser:{uid:"u",getIdToken:async()=>"fixture"}};export const sessionAuth=auth;export const app={};export const db={};export const isIndependentSession=false;';
  },
  configureServer(server){server.middlewares.use(route,async(_req,res,next)=>{
   try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}
   catch(error){next(error);}
  });}
 }]});
 let browser;
 try{
  await vite.listen();
  browser=await chromium.launch({headless:true});
  for(const width of [320,390,1280]){
   const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<500});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date('2026-12-03T12:00:00Z'));
   await page.goto(new URL(route,vite.resolvedUrls.local[0]).href);
   const toolbar=page.locator('.sw-command');
   await toolbar.getByRole('button',{name:'Gerar escala do mês'}).waitFor();
   await page.waitForFunction(()=>document.querySelector('.sw-draft-select select')?.value==='p');
   assert.equal(await toolbar.getByRole('heading',{name:'Escalas e folgas'}).count(),1);
   assert.equal(await toolbar.getByText('Rascunho · v1',{exact:true}).count(),1);
   assert.ok((await toolbar.getByRole('button',{name:'Gerar escala do mês'}).boundingBox()).height>=44);
   if(process.env.TRI_QA_EVIDENCE)await page.screenshot({path:join(process.env.TRI_QA_EVIDENCE,'escalas-'+width+'.png')});
   await toolbar.getByRole('button',{name:'Jornadas'}).click();
   await page.getByRole('region',{name:'Jornadas planejadas'}).getByText('Nenhuma jornada diferente do horário habitual.').waitFor();
   await toolbar.getByRole('button',{name:'Escalas',exact:true}).click();
   assert.equal(await page.locator('#sw-library').evaluate(el=>el.open),true);
   await toolbar.getByRole('button',{name:'Coberturas'}).click();
   assert.equal(await page.locator('#sw-coverage').evaluate(el=>el.open),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'sem overflow em '+width);
   assert.deepEqual(await page.evaluate(()=>window.fixtureCalls.filter(a=>a==='saveDraft'||a==='publish')),[]);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();await rm(cacheDir,{recursive:true,force:true});}
});
