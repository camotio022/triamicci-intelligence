import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('Mural: histórico só ao abrir, cobertura oficial, rascunho e retirada ao vivo',{timeout:45000},async()=>{
 const cacheDir=await mkdtemp(join(tmpdir(),'ti-mural-scope-'));
 let server,browser;
 try{
  server=await createServer({configFile:false,cacheDir,optimizeDeps:{entries:['qa/mural-read-scope.html']},server:{host:'127.0.0.1',port:0},plugins:[{
   name:'scope-fixture',enforce:'pre',
   resolveId(source){if(source==='./firebase.js')return '\0scope-firebase';if(source==='./useUnitLive.js')return '\0scope-live'},
   load(id){
    if(id==='\0scope-firebase')return 'export const sessionAuth={currentUser:{uid:"qa",getIdToken:async()=>"test"}};';
    if(id==='\0scope-live')return `import {useEffect,useRef} from 'react';import {apiFetch} from '/src/api-fetch.js';export function useUnitLive(unit,callback){const latest=useRef(callback);latest.current=callback;useEffect(()=>{window.qaRefresh=changes=>{apiFetch.clearCache();return latest.current(false,changes)};latest.current(true,null)},[unit]);return {status:'live'}}`;
   }
  }]});
  await server.listen();browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844}});const actions=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const date=new Date('2026-12-05T13:00:00Z'),month='2026-12',prior='2026-11';
  await page.addInitScript(timestamp=>{const BaseDate=Date;window.Date=class extends BaseDate{constructor(...args){super(...(args.length?args:[timestamp]))}static now(){return timestamp}}},date.getTime());
  const plan=(id,period,name,day)=>({id,period,status:'published',title:id,entries:[],dailyProgramme:[],coverageAssignments:[{id:'cover-'+id,name,date:day,shift:'manha',sector:'cozinha',status:'approved',second:{start:'08:00',end:'16:20'}}]});
  const current=plan('oficial',month,'Reforço atual',month+'-05'),past=plan('anterior',prior,'Reforço anterior',prior+'-02');
  const draft={id:'editavel',period:month,status:'draft',title:'Rascunho teste'};
  const summary=({id,period,status,title})=>({id,period,status,title});
  let withdrawn=false,stockPending=true;
  await page.route('**/api/**',async route=>{
   const b=route.request().postDataJSON()||{};actions.push(b);
   if(b.module==='schedules'){
    if(b.action==='withdrawPublication'){assert.equal(b.id,'anterior');withdrawn=true;return route.fulfill({json:{message:'Retirada'}});}
    if(b.muralView==='catalog')return route.fulfill({json:{schedules:[current,...(withdrawn?[]:[past])].map(summary),drafts:[draft]}});
    if(b.muralView==='month'&&b.period===month&&!b.id)return route.fulfill({json:{schedules:[current]}});
    if(b.muralView==='month'&&b.period===prior&&b.id==='anterior')return route.fulfill({json:{schedules:withdrawn?[]:[past]}});
    return route.fulfill({status:400,json:{message:'Pedido fora do escopo de teste'}});
   }
   if(b.action==='opsMural')return route.fulfill({json:{workflow:48,canRecord:true,tasks:[{id:'nova-48h',recipeName:'Estrogonofe de carne',status:'completed',stockPending,completedQuantity:10,plannedQuantity:10,unit:'porções'}]}});
   return route.fulfill({json:{items:[],registry:[],presence:[],tasks:[]}});
  });
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/qa/mural-read-scope.html?role=manager');
  await page.getByLabel('Equipe de hoje').getByText('Reforço atual',{exact:true}).waitFor();
  const scheduleRequests=()=>actions.filter(b=>b.module==='schedules');
  assert.deepEqual(scheduleRequests().map(({muralView,period})=>[muralView,period]),[['month',month]]);
  await page.evaluate(()=>window.qaRefresh(['mural']));
  assert.equal(scheduleRequests().length,1,'Comunicado não relê a escala.');
  assert.equal(actions.filter(q=>q.action==='opsMural').length,0,'Hoje e Escala não leem a lista de produção escondida.');
  await page.getByRole('button',{name:'Escala mensal',exact:true}).click();
  await page.getByText(/Rascunho teste/).waitFor();
  await page.getByRole('button',{name:'Continuar editando'}).click();
  assert.equal(await page.evaluate(()=>window.qaDraft),'editavel');
  assert.deepEqual(scheduleRequests().map(b=>b.muralView),['month','catalog']);
  await page.getByRole('button',{name:/novembro de 2026/i}).click();
  const historic=page.locator('[aria-label="Folgas oficiais 2026-11"]');
  await historic.waitFor();
  await historic.getByText('Reforço anterior',{exact:true}).first().waitFor();
  assert.deepEqual(scheduleRequests().slice(-1).map(({period,id})=>[period,id]),[[prior,'anterior']]);
  // Another manager removes the publication while the planner is on Hoje.
  await page.getByRole('button',{name:'Hoje',exact:true}).click();
  withdrawn=true;
  await page.evaluate(()=>window.qaRefresh(['schedules']));
  await page.getByRole('button',{name:'Escala mensal',exact:true}).click();
  await page.getByText('A publicação selecionada não está mais disponível no Mural.').waitFor();
  assert.equal(await historic.count(),0);
  assert.equal(await page.getByRole('button',{name:/novembro de 2026/i}).count(),0);
  await page.getByRole('button',{name:/dezembro de 2026/i}).click();
  await page.locator('[aria-label="Folgas oficiais 2026-12"]').waitFor();
  await page.getByRole('button',{name:'Produção',exact:true}).click();
  await page.getByText('Mesma fila de 48 horas da Produção.').waitFor();
  await page.getByText(/Feita · saldo a conferir/).waitFor();
  assert.ok(actions.some(q=>q.action==='opsMural'));
  assert.ok(!actions.some(q=>q.action==='dayList'));
  stockPending=false;
  await page.evaluate(()=>window.qaRefresh(['production']));
  await page.getByText(/^Feita · 10 de 10 porções$/).waitFor();
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();if(server)await server.close();await rm(cacheDir,{recursive:true,force:true})}
});
