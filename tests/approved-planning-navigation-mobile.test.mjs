import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const route='/__approved_planning_navigation';
const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1">
<div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import '/src/styles.css';
import '/src/responsive-system.css';
import '/src/mobile-v42.css';
import '/src/operation-focus.css';
import '/src/button-foundation.css';
import '/src/ios-input-focus.css';
import '/src/ios-edge-to-edge.css';
import '/src/ui-foundation-phase1.css';
import '/src/operational-compact-v2.css';
import {Workspace} from '/src/App.jsx';
import {FeedbackProvider} from '/src/FeedbackProvider.jsx';
import {setTerminalUser,emitTerminalLive} from '/src/terminal-state.js';
const user={uid:'qa-approvals',displayName:'Gerência QA',terminalSessionId:'qa-local',getIdToken:async()=> 'qa-local-only'};
const role=new URLSearchParams(location.search).get('role')||'admin';
setTerminalUser(user);
emitTerminalLive({connected:true,data:{}});
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,
 React.createElement(Workspace,{user,membership:{unitId:'qa-unit',unitName:'Unidade QA',role},logout:()=>{}})));
</script></html>`;

const day='2026-12-10';
const plan={id:'qa-dec',period:'2026-12',title:'Escala QA',status:'draft',revision:1,roster:{weekly:{},sundays:{},sundayPolicy:'replacement'},entries:[]};
const shifts=[['cozinha','noite',2,1],['frente','noite',2,0],['cozinha','manha',3,0],['frente','manha',3,0]].map(([sector,shift,count,roleGap])=>({sector,shift,window:shift==='manha'?{start:'08:00',end:'16:20'}:{start:'14:00',end:'22:20'},minimum:3,count,headcountGap:3-count,roleGap,skillGap:0,people:[],candidates:[]}));
const registry=[
 ['qa-a','Rita Fictícia','manha'],['qa-b','Caio Fictício','noite'],['qa-c','Lia Fictícia','noite']
].map(([id,name,shift])=>({id,name,shift,sector:'cozinha',jobTitle:'Cozinheiro',status:'active',fixedWeekday:1,availability:['manha','noite']}));
const actionData={
 myProfile:{},list:{schedules:[plan]},masterRegistryPreview:{activated:true,registry},leaveList:{requests:[]},
 planningRules:{operationalPolicy:{recurring:[{absentId:'qa-a',coverId:'qa-b',paid:true,planning:true}]},requirements:[]},reviewReinforcements:{},
 dashboard:{plans:[plan],alerts:[],people:[],proposals:[],staffRequests:[],rates:{},requirements:[]},
 history:{proposals:[]},assessShift:{evaluation:{shifts,recurring:[],intervals:[]},context:{}},
 assessMonth:{month:{days:[{date:day,sunday:false,recurring:[],shifts}],extra:1}}
};

test('planejamento aprovado navega entre rotas reais, mantém histórico e respeita acesso', {timeout:125000}, async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{
  name:'approved-planning-navigation-fixture',
  configureServer(server){
   server.middlewares.use(route,async (_req,res,next)=>{
    try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}
    catch(error){next(error);}
   });
  }
 }]});
 let browser;
 try{
  await vite.listen();
  browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);
  for(const width of [320,390,768,900,901,1280,1440]){
   const mobile=width<=900;
   const page=await browser.newPage({viewport:{width,height:920},isMobile:mobile,hasTouch:mobile});
   page.setDefaultTimeout(9000);
   let officialMode=false;
   const calls=[];
   const errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*', async (route)=>{
    const url=new URL(route.request().url());
    if(url.origin!==base.origin)return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    const action=route.request().postDataJSON()?.action||url.pathname;
    calls.push(action);
    const monthOfficial={...plan,id:'official-dec',title:'Escala oficial QA',status:'published',revision:4,publishedAt:day+'T09:00:00Z',
     entries:[{date:day,uid:'qa-a',type:'work',name:'Rita Fictícia'}],
     dailyProgramme:[{date:day,uid:'qa-a',name:'Rita Fictícia',shift:'manha',start:'08:00',end:'16:20'}]};
    return route.fulfill({json:officialMode&&action==='list'?{schedules:[plan,monthOfficial]}:actionData[action]||{}});
   });
   await page.clock.setFixedTime(new Date(day+'T15:00:00Z'));
   await page.goto(new URL(route+'?page=schedule-planning',base).href);
   await page.locator('.tif-week').waitFor().catch(async error=>{throw new Error(JSON.stringify({url:page.url(),calls,errors,dom:(await page.locator('body').innerText()).slice(0,900)}),{cause:error});});
   const nav=page.getByRole('navigation',{name:mobile?'Acesso rápido de planejamento':'Atalhos de planejamento'});
   assert.equal(await nav.getByRole('button',{name:'Escalas',exact:true}).getAttribute('aria-current'),'page');
   const assertAppMenu=async()=>{
    const trigger=page.getByRole('button',{name:'Abrir menu',exact:true});
    if(!mobile){
     assert.equal(await trigger.count(),0,'desktop não mostra botão redundante de menu');
     const menu=page.getByRole('complementary',{name:'Menu principal'});
     await menu.getByRole('button',{name:'Operação da cozinha',exact:true}).waitFor();
     await menu.getByRole('button',{name:'Checklists da unidade',exact:true}).waitFor();
     assert.equal(await menu.getByRole('button',{name:/Voltar|Cobertura|Escalas/}).count(),0);
     assert.equal(await menu.getByRole('button',{name:'Gestão de pessoas',exact:true}).getAttribute('aria-current'),'page');
     await page.locator('.topbar').getByRole('button',{name:'Voltar à tela anterior'}).waitFor();
     assert.equal(await nav.evaluate(el=>Boolean(el.closest('main'))),true);
     assert.equal(await page.evaluate(()=>document.querySelector('main').getBoundingClientRect().left>=document.querySelector('#primary-sidebar').getBoundingClientRect().right),true,'conteúdo não fica atrás do menu');
     return;
    }
    await trigger.click();
    const menu=page.getByRole('dialog',{name:'Menu principal'});
    await menu.getByRole('button',{name:'Operação da cozinha',exact:true}).waitFor();
    await menu.getByRole('button',{name:'Checklists da unidade',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({state:'hidden'});
    assert.equal(await trigger.evaluate(el=>document.activeElement===el),true);
    if(mobile)await nav.waitFor();
   };
   await assertAppMenu();
   if(mobile){
    const relative=await nav.evaluate(el=>({
     positioned:getComputedStyle(el).position,
     before:el.getBoundingClientRect().bottom<=document.querySelector('.tif-pagehead').getBoundingClientRect().top
    }));
    assert.deepEqual(relative,{positioned:'static',before:true},'atalhos no topo, acima do conteúdo');
    assert.equal(await page.locator('.ap-bottom').count(),0);
   }
   if(!mobile){
    assert.equal(await nav.evaluate(el=>el.getBoundingClientRect().top>=document.querySelector('.tif-pagehead').getBoundingClientRect().bottom),true,'atalhos desktop abaixo do título');
    await page.getByRole('button',{name:'Novo rascunho',exact:true}).waitFor();
   }
   const checkBounds=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
   if(process.env.PLANNING_QA_CAPTURES){await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});await page.screenshot({path:process.env.PLANNING_QA_CAPTURES+"/escala-"+width+".png"});}
   assert.equal(await checkBounds(),true,'escala não vaza na horizontal');
   await page.getByRole('button',{name:'Abrir planejamento da escala',exact:true}).click();
   await page.getByRole('heading',{name:'Quadro de folgas',exact:true}).waitFor();
   const review=page.getByRole('button',{name:'Revisar coberturas previstas',exact:true});
   await review.waitFor();
   const overflow=await page.evaluate(()=>[...document.querySelectorAll('.tif-editor-content,.tif-editor-content .sw-inspector,.tif-editor-content .suggestions,.tif-editor-content .ti-roster-attention,.tif-editor-content .ti-roster-attention button')].flatMap(el=>{
    const rect=el.getBoundingClientRect();
    return rect.width&&(rect.left<-1||rect.right>document.documentElement.clientWidth+1)?[el.className||el.textContent]:[];
   }));
   assert.deepEqual(overflow,[],'o editor aberto e suas ações não podem ficar cortados');
   const editorShortcuts=page.getByRole('navigation',{name:'Atalhos do editor'});
   await editorShortcuts.getByRole('button',{name:'Jornadas',exact:true}).click();
   assert.equal(await page.locator('#tif-editor-journeys').evaluate(el=>el.open),true);
   await editorShortcuts.getByRole('button',{name:'Coberturas',exact:true}).click();
   assert.equal(await page.locator('#tif-editor-coverage').evaluate(el=>el.open),true);
   await page.getByText('Planejar e gerenciar escalas',{exact:true}).click();
   await page.getByRole('button',{name:/Ver cobertura deste dia/}).click();
   await page.waitForURL(url=>url.searchParams.get('page')==='coverage'&&url.searchParams.get('plan')==='qa-dec'&&url.searchParams.get('date')===day);
   await page.getByRole('heading',{name:'Operação do dia',exact:true}).waitFor();
   assert.equal(await nav.getByRole('button',{name:'Cobertura',exact:true}).getAttribute('aria-current'),'page');
   assert.equal(await checkBounds(),true,'cobertura não vaza na horizontal');
   await assertAppMenu();
   await page.getByRole('heading',{name:'Fila de prioridades'}).waitFor();
   if(!mobile){
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    assert.equal(await page.getByText('Data, escala e filtros',{exact:true}).evaluate(el=>el.parentElement.open),true);
    await page.getByText('Data, escala e filtros',{exact:true}).click();
   }
   if(process.env.PLANNING_QA_CAPTURES){await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});await page.screenshot({path:process.env.PLANNING_QA_CAPTURES+"/cobertura-"+width+".png"});}
   await page.getByRole('button',{name:'Revisar cobertura',exact:true}).click();
   const drawer=page.getByRole('dialog');
   await drawer.waitFor();
   await page.keyboard.press('Escape');
   await drawer.waitFor({state:'hidden'});
   await nav.getByRole('button',{name:'Histórico',exact:true}).click();
   await page.getByText('Nenhuma cobertura neste mês.').waitFor().catch(async error=>{throw new Error(JSON.stringify({url:page.url(),calls,errors,dom:(await page.locator('body').innerText()).slice(0,1000)}),{cause:error});});
   assert.equal(new URL(page.url()).searchParams.get('section'),'history');
   assert.equal(await nav.getByRole('button',{name:'Histórico',exact:true}).getAttribute('aria-current'),'page');
   await nav.getByRole('button',{name:'Cobertura',exact:true}).click();
   await page.getByRole('heading',{name:'Operação do dia',exact:true}).waitFor();
   assert.equal(new URL(page.url()).searchParams.get('section'),null);
   if(mobile)await page.goBack();else await page.getByRole('button',{name:'Voltar à tela anterior',exact:true}).click();
   await page.getByRole('heading',{name:'Histórico de cobertura',exact:true}).waitFor();
   await page.goForward();
   await page.getByRole('heading',{name:'Operação do dia',exact:true}).waitFor();
   assert.ok(calls.includes('list')&&calls.includes('dashboard')&&calls.includes('history'),calls.join(','));
   if(width===1280){
    officialMode=true;
    await page.goto(new URL(route+'?page=schedule-planning',base).href);
    await page.getByText('Escala publicada.',{exact:true}).waitFor();
    await page.getByText('1 pessoa na escala do dia',{exact:true}).waitFor();
    assert.equal(await page.getByText('14 pessoas na escala do dia',{exact:true}).count(),0);
    await page.getByRole('button',{name:/Ver cobertura deste dia/}).click();
    await page.waitForURL(url=>url.searchParams.get('plan')==='official-dec');
    await page.goto(new URL(route+'?page=schedule-planning&schedule=qa-dec',base).href);
    await page.getByText('Planejamento da escala.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Enviar para análise',exact:true}).waitFor();
    assert.equal(await page.getByRole('textbox',{name:'Título da escala',exact:true}).inputValue(),'Escala QA');
    await page.getByRole('button',{name:'Novo rascunho',exact:true}).click();
    await page.getByText('Novo rascunho (ainda não salvo)',{exact:true}).waitFor();
    assert.equal(await page.getByText('Escala publicada.',{exact:true}).count(),0);
   }
   assert.deepEqual(errors,[]);
   await page.close();
  }
  const denied=await browser.newPage();
  await denied.route('**/*',route=>new URL(route.request().url()).origin===base.origin
   ? new URL(route.request().url()).pathname.startsWith('/api/')?route.fulfill({json:{}}):route.continue()
   : route.abort());
  await denied.goto(new URL(route+'?page=coverage&role=auxiliar',base).href);
  await denied.getByRole('heading',{name:/Operação da cozinha/i}).first().waitFor();
  assert.equal(await denied.locator('[data-approved-workspace]').count(),0);
  await denied.close();
 }finally{await browser?.close();await vite.close();}
});
