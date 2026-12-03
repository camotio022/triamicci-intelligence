import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const day='2026-12-03';
const route='/__team-today-test';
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
const user={uid:'test-manager',displayName:'Gerência teste',terminalSessionId:'team-today-test',getIdToken:async()=> 'team-today-test'};
setTerminalUser(user);emitTerminalLive({connected:true,data:{}});
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,
 React.createElement(Workspace,{user,membership:{unitId:'qa-unit',unitName:'Barigui',role:'admin'},logout:()=>{}})));
</script></html>`;
const staff=[
 ['a','Marina','frente','manha'],['b','André','cozinha','manha'],['c','Rafael','cozinha','manha'],
 ['d','Gabriel','gestao','noite'],['e','Larissa','cozinha','noite'],['f','Carolina','caixa','noite'],
 ['g','De folga','cozinha','manha'],['h','Beatriz','caixa','manha'],['i','Amanda','cozinha','manha'],['j','Júlia','cozinha','manha'],
];
const registry=staff.map(([id,name])=>({id,name,status:'active'}));
const entries=staff.map(([uid,name,sector,shift])=>({uid,name,sector,shift,date:day,type:uid==='g'?'off':'work'}));
const dailyProgramme=entries.filter(e=>e.type==='work').map(e=>({
 ...e,start:e.uid==='b'?null:e.shift==='manha'?'08:00':'12:56',end:e.uid==='b'?null:e.shift==='manha'?'17:24':'22:20',
}));
const official={id:'dec-official',archivedAt:null,status:'published',period:'2026-12',revision:4,entries,dailyProgramme,
 coverageAssignments:[{id:'x',date:day,shift:'noite',name:'Rafael',absentName:'Bruno',status:'fixed_planned',planningState:'confirmed',
  second:{start:'12:56',end:'22:20',breakStart:'15:00',breakEnd:'16:00'}}],
 openCoverage:[{date:day,shift:'manha',sector:'frente',reason:'Mínimo por horário em falta'},{date:'2026-12-04',shift:'noite',sector:'cozinha'}],
};

test('Equipe de hoje: layout responsivo, presença real, cobertura separada e atualização sem cache', {timeout:90000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'team-today-test',configureServer(server){
  server.middlewares.use(route,async (_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}catch(error){next(error);}});
 }}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);
  for(const width of [320,390,768,1024,1360]){
   const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(9000);
   await page.clock.install({time:new Date(day+'T15:48:00Z')});
   let listCalls=0,refreshFails=false,renewed=false;const writes=[];const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base.origin)return r.abort();
    if(!u.pathname.startsWith('/api/'))return r.continue();
    const a=r.request().postDataJSON()?.action;
    if(a==='list')listCalls++;
    if(['correct','saveDraft','publish','approve'].includes(a))writes.push(a);
    if(a==='teamToday'&&refreshFails)return r.fulfill({status:503,json:{message:'Não foi possível atualizar agora.'}});
    return r.fulfill({json:({list:{schedules:[{...official,id:'draft',status:'draft'},official]},masterRegistryPreview:{registry},
     teamToday:{day,presence:[{uid:'a',status:renewed?'on_break':'working'},{uid:'b',status:'absent',lastAction:'correct'}]},myProfile:{}})[a]||{}});
   });
   await page.goto(new URL(route+'?page=team-today',base).href);
   const view=page.getByRole('region',{name:'Equipe de hoje',exact:true});
   await view.getByRole('heading',{name:'Equipe de hoje',exact:true}).waitFor();
   const morning=view.getByRole('region',{name:'Equipe Manhã'}),night=view.getByRole('region',{name:'Equipe Noite'});
   await morning.getByText('Em turno',{exact:true}).waitFor();
   assert.equal(await morning.locator('article').count(),6);
   assert.equal(await night.locator('article').count(),3);
   assert.equal(await view.getByText('De folga',{exact:true}).count(),0);
   assert.equal(await morning.locator('.tt-tone-absent').getByText('Ausência confirmada',{exact:true}).count(),1);
   assert.equal(await morning.locator('.tt-tone-confirmed').count(),1);
   assert.equal(await morning.getByText('Sem horário publicado',{exact:true}).count(),1);
   assert.equal(await view.getByText('1 cobertura pendente',{exact:true}).count(),1);
   await view.getByText('Execução a validar',{exact:true}).waitFor();
   const [m,n]=await Promise.all([morning.boundingBox(),night.boundingBox()]);
   if(width===1360)assert.ok(n.x>m.x&&Math.abs(m.y-n.y)<2,'turnos lado a lado no desktop');
   if(width<=390)assert.ok(n.y>m.y&&Math.abs(m.x-n.x)<2,'turnos empilhados no celular');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'largura '+width);
   if(process.env.TEAM_TODAY_QA_DIR&&[390,1360].includes(width))await page.screenshot({path:process.env.TEAM_TODAY_QA_DIR+'/team-'+width+'.png',fullPage:true});
   if(width===390){
    const time=view.locator('.tt-updated time');
    const prior=await time.getAttribute('datetime');
    await page.clock.fastForward(60000);
    const priorCalls=listCalls;
    renewed=true;await view.getByRole('button',{name:'Atualizar',exact:true}).click();
    await morning.getByText('Em intervalo',{exact:true}).waitFor();
    assert.ok(listCalls>priorCalls,'refresh refaz a consulta de escalas mesmo com cache');
    const success=await time.getAttribute('datetime');
    assert.notEqual(success,prior);
    refreshFails=true;await view.getByRole('button',{name:'Atualizar',exact:true}).click();
    await view.getByRole('alert').getByText('Não foi possível atualizar agora.').waitFor();
    assert.equal(await time.getAttribute('datetime'),success,'falha não avança o horário de atualização');
    await morning.getByText('Em intervalo',{exact:true}).waitFor();
    refreshFails=false;await view.getByRole('button',{name:'Atualizar',exact:true}).click();
    await view.getByRole('alert').waitFor({state:'hidden'});
    await view.getByText('Corrigir presença de um funcionário',{exact:true}).click();
    await view.getByRole('button',{name:'Salvar correção auditada'}).waitFor();
   }
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
