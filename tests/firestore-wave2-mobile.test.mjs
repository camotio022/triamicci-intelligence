import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('Inventory and Mural reuse warm reads without suppressing real stock or schedule updates',{timeout:45000},async()=>{
const root=fileURLToPath(new URL('../',import.meta.url));
const app=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import DailyInventory from '/src/DailyInventory.jsx';
import TeamMural from '/src/TeamMural.jsx';
import {NotificationProvider,NotificationsPage} from '/src/NotificationCenter.jsx';
import {FeedbackProvider} from '/src/FeedbackProvider.jsx';
import {setApiScope} from '/src/api-fetch.js';
window.qaDoc={protocolVersion:2,revision:'0',domains:Object.fromEntries(['stock','catalog','production','notifications','mural','attendance','team','schedules','coverage'].map(k=>[k,'0']))};
window.qaPublish=domain=>{window.qaDoc={...window.qaDoc,revision:String(+window.qaDoc.revision+1),domains:{...window.qaDoc.domains,[domain]:String(+window.qaDoc.domains[domain]+1)}};for(const cb of window.qaListeners)cb(window.qaDoc);};
setApiScope('test:fixture:manager:active');
const h=React.createElement,member={unitId:'fixture',role:'manager',status:'active'};
function App(){const [view,set]=useState('Inv');return h(FeedbackProvider,null,h(NotificationProvider,{unitId:'fixture'},h('nav',null,['Inv','Mural','Alertas'].map(k=>h('button',{key:k,onClick:()=>set(k)},'QA '+k))),view==='Inv'?h(DailyInventory,{membership:member}):view==='Mural'?h(TeamMural,{membership:member}):h(NotificationsPage,{role:'manager',onNavigate:()=>{}})))}
createRoot(document.querySelector('#root')).render(h(App));`;
const cacheDir=await mkdtemp(join(tmpdir(),'ti-wave2-'));
const s=await createServer({root,configFile:false,cacheDir,server:{host:'127.0.0.1',port:0},plugins:[{name:'isolated-probe',enforce:'pre',
configureServer(s){s.middlewares.use((req,res,next)=>{if(req.url!=='/probe.html')return next();res.setHeader('content-type','text/html');res.end('<div id="root"></div><script type="module" src="/@tri-probe"></script>')})},
resolveId(x){return ({'/@tri-probe':'\0probe','./firebase.js':'\0qa-firebase','firebase/firestore':'\0qa-firestore'})[x]},
load(id){if(id==='\0probe')return app;if(id==='\0qa-firebase')return 'export const sessionAuth={currentUser:{uid:"test",getIdToken:async()=>"dummy"}};export const auth=sessionAuth,db={},app={},isIndependentSession=false;';if(id==='\0qa-firestore')return 'export const doc=(...x)=>x;export function onSnapshot(_doc,_opt,callback){const f=data=>callback({data:()=>data,metadata:{fromCache:false}});window.qaListeners??=new Set();window.qaListeners.add(f);queueMicrotask(()=>f(window.qaDoc));return ()=>window.qaListeners.delete(f)}';}
}]});
let browser;
try{
 await s.listen();browser=await chromium.launch({headless:true});
 const p=await browser.newPage({viewport:{width:390,height:844}});const reqs=[],ext=[],errors=[];let day='2026-12-04',nextToday=[],stale=false,coverageName='Reforço teste';
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.hostname!=='127.0.0.1'){ext.push(url.hostname);return route.abort()}
  if(!url.pathname.startsWith('/api/'))return route.continue();
  const b=req.postDataJSON()||{};reqs.push({a:b.action,view:b.muralView,path:url.pathname});
  const schedule={id:'vigente',status:'published',period:'2026-12',title:'Dezembro',entries:[],dailyProgramme:[],coverageAssignments:[{id:'cover',name:coverageName,date:'2026-12-04',shift:'manha',sector:'cozinha',status:'approved',second:{start:'08:00',end:'16:20'}}]};
  const responses={todayCounts:{day,products:nextToday,complete:true,nextCursor:nextToday.length?'mock-cursor':null},v3Alerts:{signals:[{id:'s'}],deliveries:[{id:'d'}]},notifications:{notifications:[]},dayList:{tasks:[]},teamToday:{presence:[]},teamDirectory:{registry:[]},publicNotices:{items:[]},closeList:{closures:[]}};
  if(b.action==='todayCounts'&&b.before&&stale){nextToday=[];return route.fulfill({status:409,json:{code:'TODAY_COUNTS_CURSOR_STALE',message:'Atualize'}})}
  if(b.module==='schedules') return route.fulfill({json:{schedules:[schedule],drafts:[]}});
  return route.fulfill({json:responses[b.action]??{products:[]}});
 });
 await p.clock.install({time:new Date('2026-12-04T12:00:00Z')});
 await p.goto('http://127.0.0.1:'+s.httpServer.address().port+'/probe.html');
 const records=(a)=>reqs.filter(x=>x.a===a).length;const counts=()=>({today:records('todayCounts'),alerts:records('v3Alerts'),mural:reqs.filter(x=>x.view==='month').length,catalog:reqs.filter(x=>x.view==='catalog').length});
 const waitFor=async(a,n,f)=>{const reply=p.waitForResponse(r=>{try{return r.request().postDataJSON()?.action===a}catch{return false}});await f();await reply; await p.clock.runFor(20);assert.equal(records(a),n)};
 await p.getByText('Nenhuma contagem de hoje foi encontrada nesta consulta.').waitFor();
 const before=counts(); assert.deepEqual(before,{today:1,alerts:1,mural:0,catalog:0});
 await p.clock.runFor(120000); assert.deepEqual(counts(),before);
 await p.evaluate(()=>window.qaPublish('production')); await p.clock.runFor(9000);
 assert.deepEqual(counts(),before,'planning-only changes must not refresh inventory');
 await p.getByRole('button',{name:'QA Alertas'}).click();await p.getByText('Entregas previstas').waitFor();
 await p.getByRole('button',{name:'QA Inv'}).click();await p.getByText('Nenhuma contagem de hoje foi encontrada nesta consulta.').waitFor();
 assert.equal(counts().today,1,'2-minute revisit must reuse inventory');
 nextToday=[{productId:'demo',name:'Insumo de teste',state:'clear'}];
 await waitFor('todayCounts',2,()=>p.evaluate(()=>window.qaPublish('stock')));
 await p.getByText('Insumo de teste',{exact:true}).waitFor();
 assert.equal(counts().alerts,2);
 stale=true;
 await p.getByRole('button',{name:'Carregar mais produtos de hoje'}).click();
 await p.getByText('Nenhuma contagem de hoje foi encontrada nesta consulta.').waitFor();
 assert.equal(counts().today,4,'stale cursor bypasses a cached first page');
 await p.getByRole('button',{name:'QA Mural'}).click();await p.getByText('Reforço teste',{exact:true}).first().waitFor();
 assert.equal(counts().mural,1);assert.equal(counts().catalog,0);const idle=counts();
 await p.clock.runFor(120000);assert.deepEqual(counts(),idle);
 await p.getByRole('button',{name:'QA Alertas'}).click();await p.getByRole('button',{name:'QA Mural'}).click();await p.getByText('Reforço teste',{exact:true}).first().waitFor();
 assert.equal(counts().mural,1,'2-minute revisit must reuse the current publication');
 await p.evaluate(()=>window.qaPublish('mural'));await p.clock.runFor(9000);assert.equal(counts().mural,1);
 coverageName='Cobertura nova';
 const roster=p.waitForResponse(r=>{try{return r.request().postDataJSON()?.muralView==='month'}catch{return false}});
 await p.evaluate(()=>window.qaPublish('coverage'));await roster;
 await p.getByText('Cobertura nova',{exact:true}).first().waitFor();
 assert.equal(counts().mural,2);
 await p.getByRole('button',{name:'Escala mensal',exact:true}).click();
 await p.getByRole('region',{name:'Escala mensal'}).waitFor();assert.equal(counts().catalog,1);
 await p.getByRole('button',{name:'QA Inv'}).click();await p.getByText('Nenhuma contagem de hoje foi encontrada nesta consulta.').waitFor();
 assert.equal(counts().today,5,'the bypassed retry did not cache its response');
 day='2026-12-05';nextToday=[{productId:'new',name:'Contagem após meia-noite',state:'clear'}];
 await p.clock.fastForward(new Date('2026-12-05T03:00:05Z').getTime()-await p.evaluate(()=>Date.now()));
 await p.getByText('Contagem após meia-noite',{exact:true}).waitFor();
 assert.equal(counts().today,6);
 assert.equal(await p.evaluate(()=>window.qaListeners.size),1);assert.deepEqual(ext,[]);assert.deepEqual(errors,[]);
 }finally{await browser?.close();await s.close();await rm(cacheDir,{recursive:true,force:true})}
});
