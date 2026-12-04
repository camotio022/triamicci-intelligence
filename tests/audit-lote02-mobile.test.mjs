import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
import {join} from 'node:path';

const path='/__audit-lote02', day='2026-12-03';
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
const at=day+'T12:00:00Z';
const p={id:'a',name:'Arroz QA',category:'Mercearia',unit:'kg',status:'active',trackExpiry:false,labelCategory:'outros',profile:{controlMode:'quantitative',countUnit:'kg',locations:['giro','reserva'],origin:'supplier'},physicalBalance:{unit:'kg',at,total:24,reserve:18,rotation:6,quality:'PHYSICAL_COUNT'}};
const products=[p,{...p,id:'b',name:'Molho QA',physicalBalance:{unit:'kg',at,total:6,reserve:6,rotation:null,quality:'PARTIAL_LOCATION_COUNT'}},{...p,id:'c',name:'Óleo QA',quantity:0,physicalBalance:{unit:'kg',total:0,quality:'NOT_COUNTED'}}];
const storage={id:'s',name:'Secos QA',area:'reserva',frequency:'daily',countMode:'quantitative',icon:'package'};
const mutation=/^(?:issue|replace|classifyProduct|policyDraft|policyApprove|storageCount|storageReview|storageSave|v3Count|v3Signal|availabilityCheck|closeSubmit|closeApprove)$/;
test('Lote 02: sete rotas e subfluxos em desktop e celular, sem gravar dados',{timeout:140000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'audit-lote02',configureServer(server){server.middlewares.use(path,async(_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(path,fixture));}catch(error){next(error);}});}}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});const base=new URL(vite.resolvedUrls.local[0]);
  for(const [width,role] of [[320,'admin'],[390,'admin'],[768,'admin'],[1024,'admin'],[1360,'admin'],[390,'cook']]){
   const page=await browser.newPage({viewport:{width,height:940}});page.setDefaultTimeout(8000);const errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date(at));
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==base.origin)return r.abort();if(!u.pathname.startsWith('/api/'))return r.continue();
    const payload=r.request().postDataJSON()||{};const {action:a,module}=payload;if(mutation.test(a||''))writes.push(payload);
    return r.fulfill({json:a==='issue'&&module==='labels'?{message:'Etiqueta simulada'}:a==='list'&&module==='labels'?{labels:[],policies:[{id:'policy',category:'outros',zone:'giro',status:'approved'}]}:a==='list'&&u.pathname==='/api/operations/stock'?{receipts:[{id:'h',productId:p.id,productName:p.name,physicalQuantity:18,unit:'kg',actorName:'Equipe QA',at}],counts:[]}:({
     list:{products},v3Dashboard:{products,signals:[],orders:[]},v3Conference:{products,signals:[],availability:[]},
     storageList:{storages:[storage],links:[{productId:p.id,allowedStorageIds:[storage.id],primaryStorageId:storage.id}],progress:[{id:storage.id,done:0,total:1,scheduled:true}],counts:[],countingEnabled:true},
     dailyReport:{report:{productName:p.name,currentAt:at,status:'NO_PREVIOUS_COUNT',unit:'kg',available:24}},todayCounts:{products:[],complete:true},
    })[a]||{}});
   });
   const open=route=>page.goto(new URL(path+'?page='+route+'&role='+role,base).href);
   const main=page.getByRole('main');
   const heading=name=>main.getByRole('heading',{name,exact:true});
   const button=name=>main.getByRole('button',{name,exact:typeof name==='string'});
   const fit=async label=>{
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label+' sem rolagem horizontal');
    if(process.env.LOTE02_QA_DIR&&[390,1360].includes(width)&&role==='admin'){await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:join(process.env.LOTE02_QA_DIR,label+'-'+width+'.png'),fullPage:true});}
   };
   await open('kitchen-v3');await heading('Atalhos da cozinha').waitFor();await fit('estoque');
   assert.ok((await button('Atualizar').boundingBox()).x+(await button('Atualizar').boundingBox()).width<=width,'Atualizar aparece na área visível');
   await button(/^Estoque físico Consultar/).click();await heading('Estoque físico da cozinha').waitFor();
   const oil=button('Ver detalhes de Óleo QA');await oil.waitFor();assert.match(await oil.innerText(),/Sem contagem/);assert.match(await oil.innerText(),/Saldo inicial não conferido/);
   await button(/Contagem parcial/).first().click();assert.equal(await oil.count(),0);assert.equal(await button('Ver detalhes de Molho QA').count(),1);await fit('fisico');
   await open('kitchen-v3');await heading('Estoque e insumos').waitFor();
   // The saved “Hoje” view reopens after leaving a shortcut.
   if(role==='cook')assert.equal(await button(/^Contagem oficial/).count(),0);
   else {
    await button(/^Contagem oficial Contagem física/).click();await heading('Conferência de estoque').waitFor();
    const count=button('Contar').first();await count.click();await heading('Contar no Giro').waitFor();
    assert.equal(await main.getByRole('region',{name:'Lista da conferência'}).isVisible(),width>=1050);
    assert.equal(await button('Confirmar e próximo').isEnabled(),false);
    await fit('contagem');await button('Voltar à conferência').click();await heading('Conferência de estoque').waitFor();
   }
   await button('Consultas e gestão').click();await button('Etiquetas e validades').click();await heading('Etiquetas e validades').waitFor();
   const product=main.getByRole('combobox',{name:'Produto',exact:true}).first();
   await product.selectOption({label:p.name});await main.getByRole('combobox',{name:'Categoria',exact:true}).first().selectOption('outros');
   await main.getByText('Não há política de validade aprovada para esta categoria e local.',{exact:true}).waitFor();
   assert.equal(await button('Emitir etiqueta rastreável').isEnabled(),false);
   await main.getByRole('combobox',{name:'Local',exact:true}).selectOption('giro');assert.equal(await button('Emitir etiqueta rastreável').isEnabled(),true);
   await fit('etiquetas');
   if(width===1360&&role==='admin'){
    await main.getByRole('textbox',{name:'Lote',exact:true}).fill('QA-1');
    await main.getByRole('spinbutton',{name:'Quantidade',exact:true}).fill('2');
    await main.getByRole('combobox',{name:'Unidade',exact:true}).selectOption('kg');
    await main.locator('.l2-label-issue input[type=date]').nth(0).fill(day);
    await main.locator('.l2-label-issue input[type=date]').nth(1).fill('2026-12-04');
    await main.getByRole('textbox',{name:'Motivo e referência',exact:true}).fill('Etiqueta simulada QA');
    await button('Emitir etiqueta rastreável').click();
    await page.getByText('Etiqueta simulada',{exact:true}).waitFor();
    assert.deepEqual(writes.map(({action,unit,quantity})=>({action,unit,quantity})),[{action:'issue',unit:'kg',quantity:2}]);
    writes.length=0;
   }
   await button('Registradas').click();await main.getByRole('searchbox',{name:'Buscar etiqueta'}).waitFor();assert.equal(await button('Emitir etiqueta rastreável').isVisible(),false);
   assert.equal(await button('Classificar produtos').count(),role==='admin'?1:0);
   if(role==='admin'){await button('Políticas').click();await heading('Políticas de validade — exigem aprovação').waitFor();}
   await open('storages');await heading('Armazenamentos').waitFor();await button('Conferir local').click();
   await heading('Conferir · Secos QA').waitFor();assert.equal(await heading('Locais da unidade').isVisible(),width>=1050);
   assert.equal(await button('Salvar').isEnabled(),false);await fit('armazenamentos');
   await button('Voltar aos locais').click();await heading('Locais da unidade').waitFor();
   await open('daily-inventory');await main.getByLabel('Produto para investigar').selectOption({label:p.name});
   await main.getByText('Primeira contagem: ainda não é possível estimar a saída física.').waitFor();await fit('inventario');
   assert.equal(await heading('Fechamentos para conferência').count(),role==='admin'?1:0);
   await button('Ver Histórico').click();await heading('Histórico da operação').waitFor();
   await main.getByLabel('Período',{exact:true}).selectOption('custom');await main.getByLabel('De',{exact:true}).fill(day);await main.getByLabel('Até',{exact:true}).fill(day);
   await main.getByRole('searchbox',{name:'Buscar registros históricos'}).fill('Arroz');
   await button('Ver detalhes de Arroz QA').click();await main.getByText('Responsável: Equipe QA').waitFor();
   await fit('historico');const historySearch=await main.getByRole('searchbox',{name:'Buscar registros históricos'}).boundingBox();assert.ok(historySearch.width>120&&historySearch.x+historySearch.width<=width,'busca do Histórico visível');assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
