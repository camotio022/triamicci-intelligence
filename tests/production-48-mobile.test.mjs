import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
const fixture='/p48-fixture.html';
const raw='a'.repeat(40),fillet='b'.repeat(40),breading='c'.repeat(40),strips='d'.repeat(40);
test('Production 48 opens the real desktop/mobile route and records three outputs just once',{timeout:60000},async()=>{
 let app,b;
 const errors=[];
 try{
 app=await createServer({configFile:false,server:{host:'127.0.0.1',port:0},plugins:[{name:'production-fixture',enforce:'pre',
 configureServer(s){s.middlewares.use((req,res,next)=>{if(req.url?.startsWith(fixture)){res.setHeader('Content-Type','text/html');return res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/@p48"></script>');}next();});},
 resolveId(x){if(x==='/@p48')return '\0p48-app';if(x==='./firebase.js')return '\0p48-auth';if(x==='firebase/firestore')return '\0p48-store';},
 load(x){if(x==='\0p48-auth')return 'export const auth={currentUser:{uid:"cook",getIdToken:async()=>"demo"}};export const sessionAuth=auth;export const db={};export const isIndependentSession=false;';
 if(x==='\0p48-store')return 'export const doc=(...a)=>a;export function onSnapshot(a,o,f){queueMicrotask(()=>f({data:()=>({protocolVersion:2,revision:"fixture"}),metadata:{fromCache:false}}));return ()=>{}}';
 if(x==='\0p48-app')return `import React from 'react';import {createRoot} from 'react-dom/client';import Production from '/src/ProductionRoute.jsx';import {FeedbackProvider} from '/src/FeedbackProvider.jsx';import '/src/styles.css';import '/src/mobile-v42.css';const h=React.createElement,q=new URLSearchParams(location.search);createRoot(document.getElementById('root')).render(h(FeedbackProvider,null,h(Production,{initialTaskId:q.get('task'),membership:{unitId:'qa',role:q.get('role')||'admin'}})));`;
 }}]});
 await app.listen();b=await chromium.launch({headless:true});
 for(const width of [320,390,1360]){
 const page=await b.newPage({viewport:{width,height:900},hasTouch:width<600});page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
 const url='http://127.0.0.1:'+app.httpServer.address().port, writes=[],saved=[],reads=[];
 const recipe={id:'tilapia-48',name:'Preparar tilápia',outputProductId:fillet,outputUnit:'un',stockEffect:'measured_transformation',preparationConfig:{type:'transform',sourceProductId:raw,extraOutputProductIds:[breading,strips]},lines:[{productId:raw,location:'reserva',quantity:null,substitutes:[]}]};
 const archived={...recipe,id:'tilapia-archive',active:false,available:false,archivedAt:{_seconds:1},version:1};
 const draft={...recipe,id:'tilapia-draft',name:'Corte em revisão',active:false,available:false,preparationConfig:null,configurationDraft:recipe.preparationConfig};
 const products=[[raw,'Tilápia crua','kg'],[fillet,'Para grelhar','un'],[breading,'Para empanar','un'],[strips,'Isca','kg']].map(([id,name,unit])=>({id,productId:id,name,unit,tracked:false}));
 await page.route('**/*',route=>{
  if(new URL(route.request().url()).origin!==url)return route.abort();
  if(!new URL(route.request().url()).pathname.startsWith('/api/'))return route.continue();
  const inData=route.request().postDataJSON()||{};reads.push(inData);
  if(inData.action==='opsList')return route.fulfill({json:{workflow:48,tasks:new URL(page.url()).searchParams.has('task')?[{id:'task-demo',recipeId:recipe.id,recipeName:recipe.name,status:'pending',plannedQuantity:3}]:[],runs:saved,pending:[],canRecord:true}});
  if(inData.action==='opsPlan'){writes.push(inData);return route.fulfill({json:{message:'Lista salva.'}});}
  if(inData.action==='productionHistory')return route.fulfill({json:{runs:[{id:'legacy-run',recipeName:'Histórico anterior',at:new Date().toISOString(),portions:1}]}});
  if(inData.action==='list')return route.fulfill({json:{productionWorkflow:48,recipes:[recipe],reviewRecipes:[archived,recipe,draft],products,runs:[]}});
  if(inData.action==='opsOrigins')return route.fulfill({json:{products,receipts:[]}});
  if(inData.action==='opsRecord'){writes.push(inData);saved.push({workflow:48,id:'demo-run',recipeName:recipe.name,actorName:'Auxiliar QA',at:new Date().toISOString(),status:'posted'});return route.fulfill({json:{message:'Produção registrada.'}});}
  return route.fulfill({json:{}});
 });
 await page.goto(url+fixture);
 const tabs=page.getByRole('navigation',{name:'Seções da produção'});
 await page.getByRole('button',{name:'Já fiz',exact:true}).waitFor();
 assert.deepEqual(reads.map(x=>x.action),['opsList'],'the opening queue does not read recipes or products');
 await tabs.getByRole('button',{name:'Histórico',exact:true}).click();
 await page.getByText('Histórico anterior',{exact:true}).waitFor();
 assert.deepEqual(reads.map(x=>x.action),['opsList','productionHistory'],'historical runs never hydrate the catalog');
 await page.getByRole('button',{name:'Voltar',exact:true}).click();
 await tabs.getByRole('button',{name:'Preparações',exact:true}).click();
 await page.getByText('Preparar tilápia',{exact:true}).waitFor();
 assert.equal(reads.find(x=>x.action==='list')?.omitRuns,true,'catalog hydrates only after a request for preparations, without loading history');
 assert.equal(await page.getByText('Preparar tilápia',{exact:true}).count(),1,'a ficha arquivada com o mesmo nome não reaparece');
 assert.equal(await page.getByText('Corte em revisão',{exact:true}).count(),1,'a ficha em revisão não arquivada continua visível');
 await page.getByRole('button',{name:'Voltar',exact:true}).click();
 await page.getByRole('button',{name:'Já fiz',exact:true}).click().catch(async e=>{console.error(await page.locator('body').innerText(),errors);throw e;});
 await page.getByRole('combobox',{name:'Preparação',exact:true}).selectOption('tilapia-48');
 assert.equal(reads.filter(x=>x.action==='list').length,1,'starting another workflow reuses the catalog');
 await page.getByLabel('Para grelhar (un)',{exact:true}).fill('40');
 await page.getByLabel('Para empanar (un)',{exact:true}).fill('38');
 await page.getByLabel('Isca (kg)',{exact:true}).fill('2.64');
 await page.getByLabel('Quantidade retirada (kg)',{exact:true}).fill('12');
 assert.equal(writes.length,0);
 await page.getByRole('button',{name:'Revisar e registrar',exact:true}).click();
 const confirm=page.getByRole('alertdialog');
 await confirm.getByRole('button',{name:'Confirmar',exact:true}).click();
 await page.getByText('Auxiliar QA',{exact:false}).waitFor();
 assert.equal(writes.length,1);
 assert.deepEqual(writes[0].results.map(x=>x.quantity),[40,38,2.64]);
 assert.equal(writes[0].items[0].quantity,12);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'viewport '+width);
 if(width===390){
  reads.length=0;await page.goto(url+fixture+'?role=cook');
  await page.getByRole('button',{name:'Planejar',exact:true}).click();
  await page.getByLabel('Preparação 1').selectOption(recipe.id);
  assert.deepEqual(reads.map(x=>x.action),['opsList','list']);
  await page.getByRole('button',{name:'Salvar lista de 48 horas',exact:true}).click();
  await page.getByText('Lista salva.',{exact:true}).waitFor();
  assert.equal(writes.filter(x=>x.action==='opsPlan').length,1);
  reads.length=0;await page.goto(url+fixture+'?role=cook&task=task-demo');
  await page.getByLabel('Quantidade retirada (kg)',{exact:true}).waitFor();
  assert.equal(await page.getByRole('combobox',{name:'Preparação',exact:true}).inputValue(),recipe.id);
  assert.equal((await page.getByLabel('Contar em uma tarefa existente').inputValue()).endsWith(':task-demo'),true);
  assert.deepEqual(reads.map(x=>x.action),['opsList','list','opsOrigins']);
 }
 await page.close();
 }
 assert.deepEqual(errors,[]);
 }finally{await b?.close();await app?.close()}
});
