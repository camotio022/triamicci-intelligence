import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
import {join} from 'node:path';

const path='/__audit-lote01', day='2026-12-03';
const fixture=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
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
const role=new URLSearchParams(location.search).get('role')||'admin';
const user={uid:'audit-'+role,displayName:'Conta de teste',terminalSessionId:'audit-'+role,getIdToken:async()=>'audit-test'};
setTerminalUser(user);emitTerminalLive({connected:true,data:{}});
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,
 React.createElement(Workspace,{user,membership:{unitId:'barigui',unitName:'Barigui',role},logout:()=>{}})));
</script></html>`;
const products=[
 {id:'a',name:'Tilápia de teste',category:'Proteínas',status:'active',unit:'kg',minStock:10,quantity:26,trackExpiry:false,physicalBalance:{total:8,reserve:6,rotation:2,unit:'kg',quality:'PHYSICAL_COUNT',at:day+'T10:00:00Z'}},
 {id:'b',name:'Nhoque de teste',category:'Massas',status:'active',unit:'un',minStock:0,quantity:34,trackExpiry:false},
 {id:'c',name:'Queijo de teste',category:'Laticínios',status:'active',unit:'kg',minStock:3,quantity:15,trackExpiry:true,physicalBalance:{total:10,reserve:6,rotation:4,unit:'kg',at:day+'T11:00:00Z',lastMovementAt:day+'T13:00:00Z',quality:'ESTIMATED_BY_MOVEMENTS'}},
];
const slot=(day,start='08:00',end='17:24',breakStart='14:00',breakEnd='15:00')=>({day,start,end,breakStart,breakEnd});
const registry=[
 {id:'ra',name:'Marina de teste',sector:'frente',shift:'manha',status:'active',jobTitle:'Atendente',availability:['seg','ter','qua','qui','sex','sab'].map(d=>slot(d))},
 {id:'rb',name:'Rafael de teste',sector:'cozinha',shift:'variavel',status:'active',jobTitle:'Cozinheiro',availability:[slot('seg'),slot('dom','12:56','22:20','15:00','16:00')]},
 {id:'rc',name:'André de teste',sector:'cozinha',shift:'manha',status:'active',jobTitle:'Auxiliar de cozinha',availability:[]},
];
const lines=[{productName:products[0].name,commercialQuantity:4,commercialUnit:'kg',stockQuantity:4,stockUnit:'kg',location:'reserva'}];
const pending={id:'pending',supplier:'Hortifruti teste',status:'pending',createdAt:day+'T13:20:00Z',lines};
const received={id:'received',supplier:'Laticínios teste',status:'approved',createdAt:day+'T12:05:00Z',lines};
const healthy={shipments:[pending,received],pendingShipments:[pending],pendingComplete:true};
const routes=[
 ['catalog',/^Gestão de Insumos$/],
 ['shifts',/^Jornadas$/],
 ['receiving',/^Recebimento( de mercadorias)?$/],
];
function catalogContent(page){return page.getByText('Tilápia de teste',{exact:true}).filter({visible:true}).first();}
function testData(page,base,writes,{failReceiving=false}={}){
 return page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base.origin)return r.abort();
  if(!u.pathname.startsWith('/api/'))return r.continue();
  const a=r.request().postDataJSON()?.action;
  if(/(update|create|inspect|approve|reject|register|movement|save|write|publish)/i.test(a||''))writes.push(a);
  if(a==='shipmentsList'&&failReceiving)return r.fulfill({status:503,json:{message:'Consulta de recebimentos indisponível (teste).'}});
  if(a==='list')return r.fulfill({json:u.pathname==='/api/products/manage'?{products}:u.pathname==='/api/catalog/manage'?{catalog:[]}:{receipts:[],counts:[],outflows:[],transfers:[],productions:[]}});
  return r.fulfill({json:({
   masterRegistryPreview:{registry,activated:true,registeredCount:registry.length},skillReviewList:{requests:[]},shipmentsList:healthy,
   v3Dashboard:{products:products.map(p=>({...p,profile:{origin:'supplier',controlMode:'quantitative',countUnit:p.unit,locations:['reserva']}})),orders:[]},
  })[a]||{}});
 });
}
const snapshotNames={catalog:'insumos',shifts:'jornadas',receiving:'recebimento'};
test('Lote 01: rotas reais, menu, dados e controles nas larguras suportadas', {timeout:125000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'audit-lote01',configureServer(server){
  server.middlewares.use(path,async (_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(path,fixture));}catch(error){next(error);}});
 }}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);const writes=[];
  for(const width of [320,390,768,1024,1360]){
   const page=await browser.newPage({viewport:{width,height:940}});page.setDefaultTimeout(8000);
   await page.clock.setFixedTime(new Date(day+'T16:10:00Z'));
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await testData(page,base,writes);
   for(const [route,heading] of routes){
    await page.goto(new URL(path+'?page='+route,base).href);
    const main=page.getByRole('main');
    await main.getByRole('heading',{name:heading}).first().waitFor();
    if(route==='catalog'){
     await catalogContent(page).waitFor();
     await main.getByText('Nhoque de teste',{exact:true}).filter({visible:true}).first().waitFor();
     if(width===390){
      const query=main.getByRole('searchbox').first();
      await query.fill('nhoque');
      await catalogContent(page).waitFor({state:'hidden'});
      await query.fill('');await catalogContent(page).waitFor();await main.getByRole('heading',{name:heading}).first().click();
     }
    }
    if(route==='shifts'){
     await main.getByText('Marina de teste',{exact:true}).first().waitFor();
     assert.ok(await main.getByText(/08:00\s*[–-]\s*17:24/).filter({visible:true}).count()>0,'jornada fixa aparece sem abrir ficha');
     assert.ok(await main.getByText(/14:00\s*[–-]\s*15:00/).filter({visible:true}).count()>0,'intervalo aparece sem abrir ficha');
     if(width===390){
      const query=main.getByRole('searchbox').first();await query.fill('Marina');
      await main.getByText('Rafael de teste',{exact:true}).waitFor({state:'hidden'});
      await query.fill('');await main.getByText('Rafael de teste',{exact:true}).waitFor();await main.getByRole('heading',{name:heading}).first().click();
     }
    }
    if(route==='receiving'){
     const pendingSection=main.getByRole('region',{name:'Pendências de aprovação',exact:true});
     const history=main.getByRole('region',{name:'Histórico de recebimentos',exact:true}).first();
     await pendingSection.getByText('Hortifruti teste',{exact:true}).first().waitFor();
     await history.getByText('Laticínios teste',{exact:true}).first().waitFor();
     const [q,h]=await Promise.all([pendingSection.boundingBox(),history.boundingBox()]);
     if(width===1360)assert.ok(h.x>q.x&&Math.abs(h.y-q.y)<10,'desktop coloca fila e histórico lado a lado');
     if(width<=390)assert.ok(h.y>q.y&&Math.abs(h.x-q.x)<3,'celular prioriza fila, depois histórico');
     if(width===390){
      await main.getByRole('button',{name:/Nova conferência/}).click();
      await main.getByRole('heading',{name:'Identificar entrega'}).waitFor();
      await main.getByRole('button',{name:/Fechar conferência/}).click();
      await main.getByRole('heading',{name:'Identificar entrega'}).waitFor({state:'hidden'});
     }
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+route+' em '+width);
    if(width===1360)assert.ok(await page.getByRole('complementary',{name:'Menu principal'}).isVisible(),'menu geral no desktop');
    if(process.env.AUDIT_LOTE01_SCREENSHOTS&&[390,1360].includes(width))await page.screenshot({path:join(process.env.AUDIT_LOTE01_SCREENSHOTS,snapshotNames[route]+'-'+width+'.png'),fullPage:true});
   }
   assert.deepEqual(errors,[]);
   await page.close();
  }
  const page=await browser.newPage({viewport:{width:390,height:940}});page.setDefaultTimeout(8000);
  await testData(page,base,writes,{failReceiving:true});
  await page.goto(new URL(path+'?page=receiving&role=cook',base).href);
  const main=page.getByRole('main');
  await main.getByText('Consulta de recebimentos indisponível (teste).').first().waitFor();
  assert.equal(await main.getByText('Nenhuma conferência aguardando aprovação.',{exact:true}).count(),0);
  assert.equal(await main.getByRole('button',{name:/Aprovar e registrar entrada/}).count(),0);
  await page.close();
  assert.deepEqual(writes,[],'a validação não deve gravar nos fluxos de produção');
 }finally{await browser?.close();await vite.close();}
});
