import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const route='/__receiving-audit-test';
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
const user={uid:'receiving-qa',displayName:'Gerência teste',terminalSessionId:'receive-test',getIdToken:async()=> 'receiving-qa'};
setTerminalUser(user);emitTerminalLive({connected:true,data:{}});
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,
 React.createElement(Workspace,{user,membership:{unitId:'qa-unit',unitName:'Barigui',role:'admin'},logout:()=>{}})));
</script></html>`;
const day='2026-12-03';
const mk=(id,supplier,status,createdAt)=>({id,supplier,status,createdAt,lines:[{productName:'Tomate',stockQuantity:8,stockUnit:'kg',commercialQuantity:8,commercialUnit:'kg',location:'reserva',lot:'A1'}]});
const pending=mk('pending','Hortifruti','pending',day+'T13:20:00Z');
const approved=mk('approved','Laticínios','approved',day+'T12:05:00Z');

test('Recebimento independente: colunas no desktop, pendências primeiro no celular e leitura honesta', {timeout:90000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'receiving-audit-test',configureServer(server){
  server.middlewares.use(route,async (_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}catch(error){next(error);}});
 }}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);
  for(const width of [320,390,768,1024,1360]){
   const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(8000);
   await page.clock.setFixedTime(new Date(day+'T15:48:00Z'));
   const writes=[];const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base.origin)return r.abort();
    if(!u.pathname.startsWith('/api/'))return r.continue();
    const a=r.request().postDataJSON()?.action;
    if(['shipmentInspect','shipmentApprove','shipmentReject'].includes(a))writes.push(a);
    if(a==='shipmentsList'&&width===768)return r.fulfill({status:503,json:{message:'Consulta temporariamente indisponível'}});
    return r.fulfill({json:({shipmentsList:{shipments:[pending,approved],pendingShipments:[pending],pendingComplete:true},list:{},v3Dashboard:{products:[],orders:[]},myProfile:{}})[a]||{}});
   });
   await page.goto(new URL(route+'?page=receiving',base).href);
   await page.getByRole('heading',{name:'Recebimento de mercadorias',exact:true}).waitFor();
   const start=page.getByRole('button',{name:'＋ Nova conferência',exact:true});
   const queue=page.getByRole('region',{name:'Pendências de aprovação',exact:true});
   const history=page.locator('.ti-shipment-history');
   if(width===768){
    await page.getByText('Consulta temporariamente indisponível',{exact:true}).waitFor();
    assert.equal(await page.getByText('0 entregas hoje',{exact:true}).count(),0);
    assert.equal(await page.getByText('Histórico indisponível. Nenhuma ausência de entregas foi confirmada.',{exact:true}).count(),1);
    assert.equal(await page.locator('.ti-shipment-history .ti-history-count').isVisible(),false);
   }else{
    await queue.getByText('Hortifruti',{exact:true}).waitFor();
    assert.equal(await page.getByText('1 aguardando aprovação',{exact:true}).count(),1);
    assert.equal(await page.getByText('2 entregas hoje',{exact:true}).count(),1);
    assert.equal(await page.getByText('Atualizado às 12:48',{exact:true}).count(),1);
    await history.getByText('Laticínios',{exact:true}).waitFor();
    const [q,h,cta,hero]=await Promise.all([queue.boundingBox(),history.boundingBox(),start.boundingBox(),page.locator('.rc-hero-top').boundingBox()]);
    if(width===1360)assert.ok(h.x>q.x&&Math.abs(h.y-q.y)<2&&cta.width<hero.width/2,'desktop em colunas, com CTA compacto');
    if(width<=390)assert.ok(h.y>q.y&&Math.abs(h.x-q.x)<2&&Math.abs(cta.width-hero.width)<2,'mobile em pilha, com CTA na largura útil');
    if(process.env.RECEIVING_AUDIT_DIR&&[390,1360].includes(width))await page.screenshot({path:process.env.RECEIVING_AUDIT_DIR+'/recebimento-'+width+'.png',fullPage:true});
    if(width===390){
     await queue.getByText('Abrir conferência',{exact:true}).click();
     await queue.getByRole('button',{name:'Revisar e aprovar entrega',exact:true}).click();
     await page.getByRole('alertdialog',{name:'Aprovar conferência'}).waitFor();
     await page.getByRole('button',{name:'Cancelar',exact:true}).click();
     await history.getByRole('searchbox',{name:'Buscar registros históricos'}).fill('Inexistente');
     await history.getByText('Nenhuma entrega concluída nesse período.',{exact:true}).waitFor();
     await start.click();
     await page.getByRole('heading',{name:'Identificar entrega',exact:true}).waitFor();
     await page.getByLabel('Fornecedor da entrega não prevista').fill('Fornecedor teste');
     await page.getByLabel('Por que a entrega não estava prevista?').fill('Apenas cenário de teste');
     await page.getByRole('button',{name:'Conferir itens',exact:true}).click();
     await page.getByRole('heading',{name:'Conferir itens',exact:true}).waitFor();
    }
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'sem rolagem lateral a '+width+'px');
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
