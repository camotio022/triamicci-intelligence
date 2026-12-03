import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const path='/__production-lote03';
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
const user={uid:'qa-lote03',displayName:'Teste',terminalSessionId:'qa-lote03',getIdToken:async()=>'qa-lote03'};
setTerminalUser(user);emitTerminalLive({connected:true,data:{}});
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,React.createElement(Workspace,{user,membership:{unitId:'barigui',role:'admin'},logout:()=>{}})));
</script></html>`;
const product=(id,name,physicalUnit='kg',extra={})=>({id,name,status:'active',physicalUnit,...extra});
const products=[
 product('raw','Filé de tilápia'),product('fish','Isca preparada','porcao',{lotTrackingMode:'per_lot'}),
 product('chicken','Frango a passarinho'),product('cream','Creme'),product('mushrooms','Cogumelos'),
 product('strog','Strogonoff pronto','kg')
];
const line=(productId,quantity,location)=>({productId,quantity,location,substitutes:[]});
const recipes=[
 {id:'fish-recipe',name:'Isca de tilápia',stockEffect:'measured_transformation',outputProductId:'fish',outputUnit:'porcao',yieldQuantity:1,lines:[line('raw',null,'reserva')]},
 {id:'chicken-recipe',name:'Frango a passarinho',stockEffect:'portion_same_product',outputProductId:'chicken',outputUnit:'porcao',portionSize:.3,preparationConfig:{portionWeight:300,weightUnit:'g'},yieldQuantity:1,lines:[]},
 {id:'strog-recipe',name:'Strogonoff',stockEffect:'transformation',outputProductId:'strog',outputUnit:'kg',yieldQuantity:1,lines:[line('cream',.5,'giro'),line('mushrooms',.25,'reserva')]}
];
const task=(i,status,plannedQuantity=18,completedQuantity=0)=>({id:'task-'+i,recipeName:recipes[i].name,recipeId:recipes[i].id,status,plannedQuantity,completedQuantity,unit:recipes[i].outputUnit});
const route='**/api/production/manage';
test('Produção: fluxo focado, revisão por tipo, nenhuma escrita antes de confirmar', {timeout:90000}, async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'lote03-production-test',configureServer(server){server.middlewares.use(path,async(_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(path,fixture));}catch(error){next(error);}});}}]});
 let browser;
 try{
  await vite.listen();
  browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:910}});
   page.setDefaultTimeout(8000);
   const errors=[],writes=[],pendingFinish=[];
   let tasks=[task(1,'pending'),task(0,'partial',18,6),{...task(2,'completed',1,1),recipeName:'Molho pronto'}];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>{const u=new URL(r.request().url());return u.origin!==base.origin?r.abort():u.pathname.startsWith('/api/')?r.fulfill({json:{}}):r.continue();});
   await page.route(route,async r=>{
    const body=r.request().postDataJSON()||{};
    if(['dayAdd','dayImport','finish','finishPortioning'].includes(body.action))writes.push(body);
    if(body.action==='dayAdd')tasks=[...tasks,task(2,'pending',body.plannedQuantity)];
    if(body.action==='finish'){
     pendingFinish.push(body);
     if(pendingFinish.length===1)return r.fulfill({status:409,json:{message:'Saldo insuficiente no teste.'}});
     tasks=tasks.map(t=>t.id!==body.taskId?t:{...t,status:'completed',completedQuantity:18});
    }
    if(body.action==='list')return r.fulfill({json:{recipes,products,runs:[]}});
    if(body.action==='dayList')return r.fulfill({json:{tasks}});
    if(body.action==='portionStatus')return r.fulfill({json:{ready:true,total:8,portionedWeight:1.2,unmarkedWeight:6.8,location:'giro',unit:'kg'}});
    return r.fulfill({json:{message:'Teste concluído'}});
   });
   await page.goto(new URL(path+'?page=production',base).href);
   const main=page.getByRole('main');
   const queue=main.getByRole('region',{name:'Central de produção do dia'});
   const queueRows=queue.getByRole('region',{name:'Fila de hoje'}).getByRole('listitem');
   assert.match(await queueRows.first().innerText(),/Isca de tilápia/);
   assert.match(await queue.locator('[aria-label="Resumo do dia"]').innerText(),/1\s*A produzir\s*1\s*Em andamento\s*1\s*Concluídas/);
   await main.getByRole('button',{name:'Planejar preparação',exact:true}).click();
   const plan=main.getByRole('region',{name:'Planejar preparação',exact:true});
   await plan.waitFor();
   assert.equal(await queue.count(),0);
   assert.match(await plan.innerText(),/Nenhum insumo será baixado/);
   await plan.getByRole('button',{name:'Importar planejamento por foto'}).click();
   await main.getByRole('region',{name:'Importar planejamento por foto',exact:true}).waitFor();
   assert.equal(await plan.count(),0);
   assert.equal(await main.getByRole('button',{name:'Fechar importação'}).count(),0);
   await main.locator('.topbar').getByRole('button',{name:'Voltar para Planejamento',exact:true}).click();
   await plan.waitFor();
   assert.deepEqual(writes,[]);
   await plan.getByRole('combobox',{name:'Preparação',exact:true}).selectOption('strog-recipe');
   await plan.getByRole('button',{name:'Adicionar à lista'}).click();
   await queue.waitFor();
   assert.equal(writes.length,1);
   assert.equal(writes[0].action,'dayAdd');assert.equal(writes[0].plannedQuantity,null);

   await queue.getByRole('button',{name:'Continuar produção'}).click();
   const execution=main.getByRole('region',{name:'Registrar produção',exact:true});
   const preview=execution.getByRole('region',{name:'Prévia do estoque',exact:true});
   await execution.getByText(/Tarefa planejada.*12 porções/).waitFor();
   assert.equal(await execution.getByLabel('Preparação para registrar produção').isEnabled(),false);
   await execution.getByLabel('Quantidade realmente utilizada (kg)').fill('1.6');
   await execution.getByLabel('Lote do preparo final').fill('ISCA-QA');
   await execution.getByLabel('Validade do preparo').fill('2099-12-31');
   assert.match(await preview.innerText(),/Saída[\s\S]*Filé de tilápia[\s\S]*1,6 kg[\s\S]*Entrada[\s\S]*Isca preparada[\s\S]*12 porções/);
   await execution.getByRole('button',{name:'Revisar registro',exact:true}).click();
   assert.equal(await preview.getByRole('heading',{name:'Prévia do estoque'}).evaluate(e=>e===document.activeElement),true);
   assert.equal(writes.length,1);
   await preview.getByRole('checkbox').check();
   await preview.getByRole('button',{name:'Confirmar transformação na reserva'}).click();
   const confirm=page.getByRole('alertdialog',{name:'Confirmar ação?'});
   await confirm.waitFor();
   assert.equal(writes.length,1,'abrir confirmação não escreve');
   await confirm.getByRole('button',{name:'Confirmar',exact:true}).click();
   await execution.getByRole('alert').getByText('Saldo insuficiente no teste.').waitFor();
   await preview.getByRole('button',{name:'Confirmar transformação na reserva'}).click();
   await confirm.getByRole('button',{name:'Confirmar',exact:true}).click();
   await queue.waitFor();
   assert.equal(pendingFinish.length,2);assert.equal(pendingFinish[0].requestId,pendingFinish[1].requestId);
   assert.equal(pendingFinish[0].taskId,'task-0');assert.equal(pendingFinish[0].portions,12);
   assert.deepEqual(pendingFinish[0].items,[{productId:'raw',quantity:1.6}]);

   await queue.getByRole('button',{name:'Registrar produção não planejada'}).click();
   await execution.getByText(/Registro avulso/).waitFor();
   await execution.getByLabel('Preparação para registrar produção').selectOption('chicken-recipe');
   await execution.getByLabel('Quantidade de porções feitas').fill('3');
   assert.match(await preview.innerText(),/Saldo total preservado[\s\S]*Marcação[\s\S]*0,9 kg/);
   assert.equal(await preview.getByText('Saída',{exact:true}).count(),0);
   assert.equal(await preview.getByText('Entrada',{exact:true}).count(),0);
   await execution.getByLabel('Preparação para registrar produção').selectOption('strog-recipe');
   assert.match(await preview.innerText(),/Saída[\s\S]*Creme[\s\S]*Giro[\s\S]*Saída[\s\S]*Cogumelos[\s\S]*Reserva[\s\S]*Entrada[\s\S]*Strogonoff pronto/);
   assert.equal(writes.length,3,'prévias de porcionamento e receita não escrevem');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
