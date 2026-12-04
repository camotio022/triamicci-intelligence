import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

test('abertura PWA: o mesmo quadro durante download e sessão, com recuperação e acesso protegido',{timeout:65000},async()=>{
 const cacheDir=await mkdtemp(join(tmpdir(),'tri-pwa-startup-'));
 const captures=process.env.TRI_LAUNCH_SCREENSHOTS;
 if(captures)await mkdir(captures,{recursive:true});
 let server,browser;
 try {
  server=await createServer({cacheDir,configFile:false,server:{host:'127.0.0.1',port:0},optimizeDeps:{noDiscovery:true,include:['react','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime','lucide-react']},plugins:[{
   name:'pwa-startup-fixture',enforce:'pre',
   resolveId(id){
    return {'./firebase.js':'\0qa-local-auth','firebase/auth':'\0qa-firebase-auth','firebase/firestore':'\0qa-firestore'}[id];
   },
   load(id){
    if(id==='\0qa-local-auth')return 'export const auth={}, sessionAuth=auth, db={}, isIndependentSession=false;';
    if(id==='\0qa-firebase-auth')return 'export function onAuthStateChanged(_auth,next){window.qaAuth=next;return()=>{if(window.qaAuth===next)delete window.qaAuth}};export const GoogleAuthProvider=class{}, signInWithPopup=()=>{}, signOut=()=>{};';
    if(id==='\0qa-firestore')return 'export const doc=(...args)=>args;export function onSnapshot(_doc,_opts,next){window.qaLink=(fromCache,status)=>next({metadata:{fromCache},exists:()=>true,data:()=>({unitId:"unidade-qa",status,role:"cook"})});return()=>{delete window.qaLink}};';
   },
   transform(_source,id){
    if(!id.endsWith('/src/main.jsx'))return;
    return `import React from 'react';import {createRoot} from 'react-dom/client';
     import AuthGate from './AuthGate.jsx';import {FeedbackProvider} from './FeedbackProvider.jsx';import './styles.css';import './ios-edge-to-edge.css';
     const h=React.createElement;createRoot(document.getElementById('root')).render(h(React.StrictMode,null,h(FeedbackProvider,null,h(AuthGate,null,({membership})=>h('h1',null,'Operação '+membership.unitId)))));`;
   }
  }]});
  await server.listen();
  const url='http://127.0.0.1:'+server.httpServer.address().port+'/';
  browser=await chromium.launch({headless:true});
  const mobile={viewport:{width:390,height:844},isMobile:true,hasTouch:true};
  const installed=async (width,legacy=false)=>{
   const page=await browser.newPage({...mobile,viewport:{width,height:844},reducedMotion:'reduce'});
   page.setDefaultTimeout(15000);
   await page.addInitScript(isLegacy=>{
    if(isLegacy)Object.defineProperty(navigator,'standalone',{value:true});
    else {
     const native=window.matchMedia.bind(window);
     window.matchMedia=query=>query==='(display-mode: standalone)'
       ?{matches:true,media:query}:native(query);
    }
   },legacy);
   return page;
  };
  const member={uid:'qa-actor',email:'qa@example.test'};
  for(const [width,legacy] of [[390,false],[320,true]]){
   const page=await installed(width,legacy);
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   let resume;
   const gate=new Promise(r=>{resume=r});
   try{
    await page.route('**/src/main.jsx',async route=>{await gate;await route.continue()});
    await page.goto(url,{waitUntil:'commit'});
    const splash=page.locator('#ti-startup');
    await splash.waitFor();
    assert.equal(await splash.getByRole('status').innerText(),'Abrindo o Triamicci…');
    await page.evaluate(()=>{window.qaOriginalSplash=document.querySelector('#ti-startup')});
    const appearance=()=>splash.evaluate(el=>[getComputedStyle(el).backgroundColor,el.querySelector('svg').getBoundingClientRect().toJSON(),getComputedStyle(el.querySelector('.ti-startup-track'),'::after').animationName]);
    const first=await appearance();
    assert.equal(first[0],'rgb(247, 248, 251)');
    assert.equal(first[2],'none');
    assert.equal(await page.locator('#root').evaluate(node=>node.childElementCount),0);
    resume();
    await page.waitForFunction(()=>typeof window.qaAuth==='function');
    await page.locator('[data-ti-launch-pending]').waitFor({state:'attached'});
    assert.equal(await page.evaluate(()=>window.qaOriginalSplash===document.querySelector('#ti-startup')),true);
    assert.deepEqual(await appearance(),first);
    assert.equal(await page.locator('.ti-mobile-launch').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(captures)await page.screenshot({path:join(captures,'abertura-pwa-'+width+'.png')});
    await page.evaluate(user=>window.qaAuth(user),member);
    await page.waitForFunction(()=>typeof window.qaLink==='function');
    assert.equal(await splash.isVisible(),true);
    assert.equal(await page.getByRole('heading',{name:/Operação/}).count(),0);
    if(legacy){
     await page.evaluate(()=>window.qaLink(true,'active'));
     await page.getByRole('heading',{name:'Verificação indisponível'}).waitFor();
     await page.getByRole('button',{name:'Tentar novamente'}).waitFor();
     assert.equal(await page.getByRole('heading',{name:/Operação/}).count(),0);
    }
    await page.evaluate(()=>window.qaLink(false,'active'));
    await page.getByRole('heading',{name:'Operação unidade-qa'}).waitFor();
    await splash.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
   } finally{resume();await page.close()}
  }
  const recovery=await installed(390,true);
  await recovery.addInitScript(()=>{
   const schedule=window.setTimeout;
   window.setTimeout=(fn,delay,...args)=>schedule(fn,delay===12000?30:delay,...args);
  });
  await recovery.route('**/src/main.jsx',route=>route.abort());
  await recovery.goto(url);
  await recovery.getByText('A abertura está demorando.').waitFor();
  const retry=recovery.getByRole('button',{name:'Tentar novamente'});
  await retry.waitFor();
  await recovery.unroute('**/src/main.jsx');
  await retry.click();
  await recovery.waitForFunction(()=>typeof window.qaAuth==='function');
  await recovery.evaluate(()=>window.qaAuth(null));
  await recovery.getByRole('button',{name:'Entrar com Google'}).waitFor();
  assert.equal(await retry.isVisible(),false);
  await recovery.close();
  for(const options of [mobile,{viewport:{width:1366,height:900}}]){
   const regular=await browser.newPage(options);await regular.goto(url);
   await regular.getByText('Estamos confirmando sua sessão e suas permissões.').waitFor();
   assert.equal(await regular.locator('#ti-startup').isVisible(),false);
   await regular.evaluate(()=>window.qaAuth(null));
   await regular.getByRole('button',{name:'Entrar com Google'}).waitFor();
   await regular.close();
  }
 } finally {
  if(browser)await browser.close();
  if(server)await server.close();
  await rm(cacheDir,{recursive:true,force:true});
 }
});
