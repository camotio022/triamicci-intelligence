import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from './helpers/browser.mjs';

const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1">
<div id="root"></div><script type="module">
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import OperationalCoverage from '/src/OperationalCoverage.jsx';
const focus={planId:'p',date:'2026-12-03',shift:'noite',sector:'cozinha'};
const data={plans:[{id:'p',period:'2026-12',status:'draft'}],proposals:[],alerts:[]};
const row={sector:'cozinha',shift:'noite',window:{start:'12:56',end:'22:20'},minimum:2,count:0,headcountGap:2,roleGap:1,skillGap:0,people:[],candidates:[]};
const request=action=>action==='assessMonth'?Promise.resolve({month:{days:[],extra:0}}):new Promise(resolve=>{
 window.finishAssessment=()=>resolve({evaluation:{shifts:[row],recurring:[],intervals:[]},context:{}});
});
function App() {
 const [screen,setScreen]=useState('board'),[clicks,setClicks]=useState(0);
 const active=screen==='board';
 return React.createElement(React.Fragment,null,
  React.createElement('button',{onClick:()=>setScreen('board')},'Quadro'),
  React.createElement('button',{onClick:()=>setScreen('external')},'Profissionais externos'),
  React.createElement('div',{hidden:!active},React.createElement(OperationalCoverage,{data,focus,request,active,showImpact:active})),
  !active&&React.createElement('button',{onClick:()=>setClicks(x=>x+1)},'Adicionar dia '+clicks));
}
createRoot(document.getElementById('root')).render(React.createElement(App));
</script></html>`;

test('resultado atrasado do quadro não captura cliques na aba de externos',{timeout:30000},async()=>{
 const cacheDir=await mkdtemp(join(tmpdir(),'tri-coverage-focus-'));
 const route='/__coverage_hidden_drawer';
 const vite=await createServer({configFile:false,cacheDir,server:{host:'127.0.0.1',port:0},plugins:[{
  name:'coverage-hidden-drawer-fixture',
  configureServer(server){server.middlewares.use(route,async(_req,res,next)=>{
   try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}
   catch(error){next(error);}
  });}
 }]});
 let browser;
 try{
  await vite.listen();
  browser=await chromium.launch({headless:true});
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:820},hasTouch:width===390});
   await page.clock.setFixedTime(new Date('2026-12-03T12:00:00Z'));
   await page.goto(new URL(route,vite.resolvedUrls.local[0]).href);
   await page.waitForFunction(()=>typeof window.finishAssessment==='function');
   await page.getByRole('button',{name:'Profissionais externos'}).click();
   await page.evaluate(()=>window.finishAssessment());
   // Wait for React's promise continuation and effects before checking top-layer state.
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   assert.equal(await page.locator('dialog[open]').count(),0,'dialog em aba oculta não pode se tornar modal');
   await page.getByRole('button',{name:'Adicionar dia 0'}).click();
   await page.getByRole('button',{name:'Adicionar dia 1'}).waitFor();
   await page.getByRole('button',{name:'Quadro',exact:true}).click();
   const drawer=page.getByRole('dialog');
   await drawer.waitFor();
   await page.keyboard.press('Escape');
   await drawer.waitFor({state:'hidden'});
   await page.close();
  }
 }finally{await browser?.close();await vite.close();await rm(cacheDir,{recursive:true,force:true});}
});
