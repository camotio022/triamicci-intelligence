import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const route='/__journeys-audit-test';
const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import '/src/styles.css';
import '/src/responsive-system.css';
import '/src/mobile-v42.css';
import '/src/operation-focus.css';
import '/src/button-foundation.css';
import '/src/ui-foundation-phase1.css';
import '/src/operational-compact-v2.css';
import {Workspace} from '/src/App.jsx';
import {FeedbackProvider} from '/src/FeedbackProvider.jsx';
import {setTerminalUser,emitTerminalLive} from '/src/terminal-state.js';
const user={uid:'test-manager',displayName:'Gerência teste',terminalSessionId:'journeys-audit-test',getIdToken:async()=> 'journeys-audit-test'};
setTerminalUser(user);emitTerminalLive({connected:true,data:{}});
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,
 React.createElement(Workspace,{user,membership:{unitId:'qa-unit',unitName:'Barigui',role:'admin'},logout:()=>{}})));
</script></html>`;
const standard={start:'08:00',end:'17:24',breakStart:'14:00',breakEnd:'15:00'};
const night={start:'12:56',end:'22:20',breakStart:'15:00',breakEnd:'16:00'};
const reg=(id,name,sector,shift,availability,status='active')=>({id,name,sector,shift,availability,status,jobTitle:'Colaborador',skills:[],certifications:[]});
const registry=[
 reg('a','Marina Alves','frente','manha',[{day:'seg',...standard},{day:'ter',...standard}]),
 reg('b','Rafael Lima','cozinha','variavel',[{day:'seg',...standard},{day:'ter',...night}]),
 reg('c','André Santos','cozinha','manha',[]),
 reg('d','Beatriz Torres','gestao','noite',[{day:'seg',...night,breakStart:'10:00'}]),
 reg('e','Conta desativada','frente','manha',[{day:'seg',...standard}],'inactive'),
];
test('Jornadas: navegação real, horários registrados e faltantes, filtros, detalhes e ficha em cinco larguras', {timeout:90000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'journeys-audit-test',configureServer(server){
  server.middlewares.use(route,async (_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}catch(error){next(error);}});
 }}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);
  for(const width of [320,390,768,1024,1360]){
   const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(9500);
   let queries=0;const writes=[];const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base.origin)return r.abort();
    if(!u.pathname.startsWith('/api/'))return r.continue();
    const a=r.request().postDataJSON()?.action;
    if(a==='masterRegistryPreview')queries++;
    if(['masterRegistryUpdate','profileSave'].includes(a))writes.push(a);
    return r.fulfill({json:({masterRegistryPreview:{registry},skillReviewList:{requests:[]},myProfile:{}})[a]||{}});
   });
   await page.goto(new URL(route+'?page=people',base).href);
   await page.getByRole('button',{name:/Jornadas Turnos/}).click();
   await page.getByRole('heading',{name:'Jornadas',exact:true}).waitFor();
   const list=page.getByRole('list',{name:'Horários habituais da equipe'});
   const row=name=>list.getByRole('listitem').filter({hasText:name});
   await row('Marina Alves').locator('.ja-times').getByText('08:00–17:24',{exact:true}).waitFor();
   assert.match(await row('Marina Alves').innerText(),/14:00–15:00/);
   assert.match(await row('Rafael Lima').innerText(),/Varia por dia/);
   assert.match(await row('André Santos').innerText(),/Sem horário cadastrado/);
   assert.match(await row('Beatriz Torres').innerText(),/Não informado/);
   assert.equal(await row('Conta desativada').count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'largura '+width);
   if(process.env.JOURNEYS_QA_DIR&&[390,1360].includes(width))await page.screenshot({path:process.env.JOURNEYS_QA_DIR+'/jornadas-'+width+'.png',fullPage:true});
   await row('Rafael Lima').getByText('Consultar jornada e intervalos por dia',{exact:true}).click();
   await row('Rafael Lima').getByText('12:56–22:20',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Noite',exact:true}).click();
   assert.equal(await list.getByRole('listitem').count(),1);
   await page.getByRole('button',{name:'Todos',exact:true}).click();
   await page.getByRole('combobox',{name:'Setor',exact:true}).selectOption('cozinha');
   assert.equal(await list.getByRole('listitem').count(),2);
   await page.getByRole('searchbox',{name:'Buscar colaborador'}).fill('Rafael');
   assert.equal(await list.getByRole('listitem').count(),1);
   const before=queries;await page.getByRole('button',{name:'Atualizar',exact:true}).click();
   await page.getByRole('button',{name:'Atualizar',exact:true}).waitFor();
   assert.ok(queries>before);
   await page.getByRole('button',{name:'Ver ficha de Rafael Lima'}).click();
   await page.getByRole('dialog',{name:'Rafael Lima'}).getByRole('button',{name:'Salvar ficha'}).waitFor();
   assert.equal(await page.getByRole('dialog').evaluate((el)=>el.closest('.ti-profile-backdrop').getBoundingClientRect().top),0);
   await page.keyboard.press('Escape');
   assert.equal(await page.getByRole('dialog').count(),0);
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
