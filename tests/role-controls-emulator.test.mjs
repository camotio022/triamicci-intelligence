import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {createServer as httpServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer as viteServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
import {profileCan,applyRoleChanges,ROLE_ACTIONS} from '../server/permissions/role-controls.js';

test('a revisão não cria novos direitos nem altera as regras protegidas',()=>{
 assert.equal(ROLE_ACTIONS.filter(x=>x.editable).length,5);
 for(const [role,id] of [['admin','stock.signal'],['manager','permissions.manage'],['auxiliar','stock.count.official'],['cook','coverage.approve'],['auxiliar','unknown']]){
  assert.throws(()=>applyRoleChanges({},[{role,id,allowed:true}]),/BAD_CHANGES/);
 }
 assert.equal(profileCan('auxiliar','storage.count'),true);
 const next=applyRoleChanges({},[{role:'auxiliar',id:'storage.count',allowed:false}]);
 assert.equal(profileCan('auxiliar','storage.count',next),false);
 assert.equal(profileCan('cook','storage.count',next),true);
 assert.equal(profileCan('auxiliar','stock.signal',next),true);
 assert.deepEqual(applyRoleChanges(next,[{role:'auxiliar',id:'storage.count',allowed:true}]),{});
});

test('navegador + Firebase: editar, validar ação do auxiliar e restaurar', {timeout:110000}, async()=>{
 const project='demo-triamicci-v31',tenant='permissoes-'+randomUUID(),other=tenant+'-outra',endpoint='/api/members/manage',stockEndpoint='/api/operations/stock';
 const authEmulator=process.env.FIREBASE_AUTH_EMULATOR_HOST;
 assert.match(authEmulator||'',/^(127\.0\.0\.1|localhost):\d+$/);
 assert.match(process.env.FIRESTORE_EMULATOR_HOST||'',/^(127\.0\.0\.1|localhost):\d+$/);
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 Object.assign(process.env,{APP_ENV:'development',FIREBASE_EXPECTED_PROJECT_ID:project,FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({
  project_id:project,client_email:'qa@'+project+'.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'}).toString()
 })});
 const [{getDb},{default:members},{default:stock},{default:products},{default:invitations}]=await Promise.all([import('../server/_lib.js'),import('../api/members/manage.js'),import('../api/operations/stock.js'),import('../api/products/manage.js'),import('../api/invitations/revoke.js')]);
 const db=getDb(),unit=db.collection('units').doc(tenant),pid='a'.repeat(40),storageId='camara-qa';
 const signup=async(role,unitId=tenant)=>{
  const email=randomUUID()+'@permissions.test';
  const response=await fetch('http://'+authEmulator+'/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password:'test-password-qa-only',returnSecureToken:true})});
  assert.equal(response.status,200);const a=await response.json(),name=role==='admin'?'Admin QA':'Equipe QA';
  await db.doc('memberships/'+a.localId).set({unitId,role,status:'active',email,name});
  return {uid:a.localId,token:a.idToken,email,member:{unitId,role,status:'active'}};
 };
 const [admin,manager,aux,cook,foreign]=await Promise.all([signup('admin'),signup('manager'),signup('auxiliar'),signup('cook'),signup('admin',other)]);
 await Promise.all([
  unit.collection('products').doc(pid).set({operationalCatalogVersion:'56-v1',name:'Arroz QA',status:'active',unit:'kg',trackExpiry:false}),
  unit.collection('operationalProfiles').doc(pid).set({controlMode:'quantitative',countUnit:'kg',origin:'supplier',locations:['reserva','giro']}),
  unit.collection('storageSpacesV1').doc(storageId).set({name:'Câmara QA',active:true,countMode:'quantitative',area:'reserva',frequency:'daily'}),
  unit.collection('storageLinksV1').doc(pid).set({productId:pid,allowedStorageIds:[storageId],primaryStorageId:storageId}),
  unit.collection('physicalBalances').doc(pid).set({unit:'kg',reserve:10,rotation:2,total:12}),
 ]);
 const cacheDir=await mkdtemp(join(tmpdir(),'tri-permissions-vite-'));
 let vite,srv,browser;
 const activeHandlers={[endpoint]:members,[stockEndpoint]:stock,'/api/products/manage':products,'/api/invitations/revoke':invitations};
 try{
  vite=await viteServer({root:new URL('../',import.meta.url).pathname,cacheDir,configFile:false,appType:'custom',server:{middlewareMode:true,hmr:false},plugins:[{
   name:'permissions-e2e',enforce:'pre',
   resolveId(id){if(id==='/@qa-permissions')return 'test:perms-entry';if(id==='./firebase.js')return 'test:perms-auth';if(id==='firebase/firestore')return 'test:perms-live'},
   load(id){
    if(id==='test:perms-live')return 'export const doc=(...args)=>args;export function onSnapshot(_r,_o,next){queueMicrotask(()=>next({data:()=>({protocolVersion:2,revision:"init"}),metadata:{fromCache:false}}));return()=>{}}';
    if(id==='test:perms-auth')return 'const account=JSON.parse(localStorage.getItem("qa-account"));export const sessionAuth={currentUser:{uid:account.uid,email:account.email,getIdToken:async()=>account.token}};export const auth=sessionAuth;export const db={};export const isIndependentSession=false;';
    if(id==='test:perms-entry')return `import React from 'react';import {createRoot} from 'react-dom/client';import {Workspace} from '/src/App.jsx';import {FeedbackProvider} from '/src/FeedbackProvider.jsx';import '/src/styles.css';import '/src/responsive-system.css';const h=React.createElement;const a=JSON.parse(localStorage.getItem('qa-account'));createRoot(document.getElementById('root')).render(h(FeedbackProvider,null,h(Workspace,{user:{uid:a.uid,email:a.email},membership:a.member,logout:()=>{},openTerminals:()=>{}})));`;
   }
  }]});
  srv=httpServer(async(req,res)=>{
   const pathname=req.url.split('?')[0];
   if(pathname==='/'){
    const html='<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/@qa-permissions"></script>';
    res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml('/',html));return;
   }
   if(pathname.startsWith('/api/')){
    try{
     let raw='';for await(const chunk of req)raw+=chunk;
     req.body=JSON.parse(raw||'{}');
     res.status=code=>{res.statusCode=code;return res};res.json=body=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(body));return res};
     const handler=activeHandlers[pathname];
     if(handler)await handler(req,res);
     else res.json({notifications:[],items:[],profile:{},notificationsUnread:0});
    }catch(e){res.statusCode=500;res.end(e.message)}
    return;
   }
   vite.middlewares(req,res);
  });
  await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+srv.address().port;
  process.env.PUBLIC_APP_URL=url;
  const post=async(a,path,payload)=>{
   const r=await fetch(url+path,{method:'POST',headers:{origin:url,authorization:'Bearer '+a.token,'content-type':'application/json'},body:JSON.stringify(payload)});
   return {status:r.status,...await r.json()};
  };
  const rule=(account,action,params={})=>post(account,endpoint,{module:'roleControls',action,...params});
  const count=(account,n)=>post(account,stockEndpoint,{action:'storageCount',storageId,productId:pid,quantity:n});
  const forbid=[{role:'auxiliar',id:'storage.count',allowed:false}];
  assert.equal((await rule(aux,'list')).status,403);
  assert.equal((await rule(manager,'apply',{changes:forbid,baseRevision:0,confirm:true})).status,403);
  assert.equal((await rule(admin,'apply',{changes:forbid,baseRevision:0})).status,400);
  assert.equal((await rule(admin,'apply',{changes:[{role:'auxiliar',id:'stock.count.official',allowed:true}],baseRevision:0,confirm:true})).status,400);
  assert.equal((await count(aux,2)).status,200,'a configuração inicial preserva o acesso');
  browser=await chromium.launch({headless:true});
  const pageFor=async(account,width,path)=>{
   const p=await browser.newPage({viewport:{width,height:840}});
   p.setDefaultTimeout(15000);
   await p.addInitScript(a=>localStorage.setItem('qa-account',JSON.stringify(a)),account);
   await p.route('**/*',route=>route.request().url().startsWith(url+'/')?route.continue():route.abort());
   await p.goto(url+path);return p;
  };
  const openMatrix=async p=>{
   await p.getByRole('button',{name:'Perfis e permissões',exact:true}).click();
   await p.getByRole('heading',{name:'Quadro de acessos'}).waitFor();
  };
  const adminDesktop=await pageFor(admin,1360,'/?page=people-access');
  const auxPhone=await pageFor(aux,390,'/?page=storages');
  await openMatrix(adminDesktop);
  assert.equal(await adminDesktop.getByRole('columnheader').count(),6);
  await auxPhone.getByRole('button',{name:'Conferir local',exact:true}).waitFor();
  await adminDesktop.getByRole('button',{name:'Editar permissões'}).click();
  await adminDesktop.getByRole('combobox',{name:'Conferir armazenamento',exact:true}).selectOption('deny');
  await adminDesktop.getByRole('button',{name:'Revisar alterações'}).click();
  const confirm=adminDesktop.getByRole('alertdialog',{name:'Aplicar alterações?'});
  await confirm.getByText('Auxiliar',{exact:true}).waitFor();
  assert.equal((await rule(admin,'list')).revision,0,'rascunho ainda não aplicado');
  await confirm.getByRole('button',{name:'Aplicar alterações'}).click();
  await adminDesktop.getByRole('status').filter({hasText:'Permissões aplicadas.'}).waitFor();
  const policy=await rule(admin,'list');assert.equal(policy.revision,1);assert.equal(policy.overrides.auxiliar['storage.count'],false);
  assert.equal((await count(aux,3)).status,403,'o servidor preserva o bloqueio mesmo com tela antiga');
  assert.equal((await count(cook,4)).status,200,'o Cozinheiro segue autorizado');
  assert.equal((await rule(foreign,'list',{unitId:tenant})).revision,0,'outra unidade não lê esta revisão');
  assert.equal((await rule(admin,'apply',{changes:forbid,baseRevision:0,confirm:true})).status,409);
  assert.equal((await post(aux,stockEndpoint,{action:'v3Signal',productId:pid,location:'reserva',observation:'low'})).status,200,'Avisar falta segue independente');
  assert.equal((await post(aux,stockEndpoint,{action:'v3Count',productId:pid,location:'reserva',quantity:1,requestId:randomUUID(),sessionId:randomUUID()})).status,403,'a contagem oficial segue protegida');
  await auxPhone.reload();
  await auxPhone.getByText('Seu perfil pode consultar os locais, mas não pode registrar conferências.').waitFor();
  assert.equal(await auxPhone.getByRole('button',{name:'Conferir local',exact:true}).count(),0);
  const managerPhone=await pageFor(manager,390,'/?page=people-access');
  await openMatrix(managerPhone);
  assert.equal(await managerPhone.getByRole('button',{name:'Editar permissões'}).count(),0);
  await managerPhone.getByRole('button',{name:'Conferir armazenamento',exact:true}).waitFor();
  assert.equal(await managerPhone.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const adminPhone=await pageFor(admin,390,'/?page=people-access');await openMatrix(adminPhone);
  await adminPhone.getByText('Histórico de permissões',{exact:true}).click();
  await adminPhone.getByRole('button',{name:'Restaurar padrão'}).click();
  await adminPhone.getByRole('alertdialog',{name:'Restaurar permissões?'}).getByRole('button',{name:'Restaurar permissões'}).click();
  await adminPhone.getByRole('status').filter({hasText:'Versão restaurada.'}).waitFor();
  await auxPhone.reload();
  await auxPhone.getByRole('button',{name:'Conferir local',exact:true}).click();
  await auxPhone.getByRole('textbox',{name:'Quantidade de Arroz QA'}).fill('5');
  await auxPhone.getByRole('button',{name:'Salvar',exact:true}).click();
  await auxPhone.getByText(/Contado: 5 kg/).waitFor();
  const restored=await rule(admin,'list');
  assert.equal(restored.revision,2);assert.deepEqual(restored.overrides,{});
  assert.equal(restored.history[0].restoredFrom,0);
  assert.equal((await unit.collection('physicalBalances').doc(pid).get()).data().total,12);
 }finally{
  await browser?.close();await vite?.close();if(srv)await new Promise(resolve=>srv.close(resolve));await rm(cacheDir,{recursive:true,force:true});
 }
});
