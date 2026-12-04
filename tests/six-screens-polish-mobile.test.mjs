import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from './helpers/browser.mjs';

test('seis propostas no Workspace: layout responsivo e ações preservadas',{timeout:95000},async()=>{
 const cacheDir=await mkdtemp(join(tmpdir(),'tri-six-vite-'));let server,browser;
 const captures=process.env.TRI_SIX_SCREENSHOTS;
 if(captures)await mkdir(captures,{recursive:true});
 try{
  server=await createServer({cacheDir,root:new URL('../',import.meta.url).pathname,configFile:false,server:{host:'127.0.0.1',port:0},plugins:[{
   name:'six-screen-fixture',enforce:'pre',
   configureServer(s){s.middlewares.use((req,res,next)=>{if(!req.url?.startsWith('/tri-six-fixture.html'))return next();res.setHeader('content-type','text/html');res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/@tri-six-fixture"></script>')})},
   resolveId(id){if(id==='/@tri-six-fixture')return '\0tri-six-entry';if(id==='./firebase.js')return '\0tri-six-auth';if(id==='firebase/firestore')return '\0tri-six-firestore'},
   load(id){
    if(id==='\0tri-six-auth')return 'export const auth={currentUser:{uid:"qa-admin",email:"admin@example.test",getIdToken:async()=>"demo-token"}};export const sessionAuth=auth;export const db={};export const isIndependentSession=false;';
    if(id==='\0tri-six-firestore')return 'export const doc=(...args)=>args;export function onSnapshot(_r,_o,next){queueMicrotask(()=>next({data:()=>({protocolVersion:2,revision:"test"}),metadata:{fromCache:false}}));return()=>{}}';
    if(id==='\0tri-six-entry')return `import React from 'react';import {createRoot} from 'react-dom/client';import {Workspace} from '/src/App.jsx';import {FeedbackProvider} from '/src/FeedbackProvider.jsx';import '/src/styles.css';import '/src/operation-focus.css';import '/src/responsive-system.css';import '/src/mobile-v42.css';import '/src/button-foundation.css';import '/src/ios-input-focus.css';import '/src/ios-edge-to-edge.css';import '/src/ui-foundation-phase1.css';import '/src/operational-compact-v2.css';const h=React.createElement;createRoot(document.getElementById('root')).render(h(FeedbackProvider,null,h(Workspace,{user:{uid:'qa-admin',email:'admin@example.test',displayName:'Admin QA'},membership:{unitId:'unidade-qa',role:'admin',status:'active'},logout:()=>{}})));`;
   }
  }]});await server.listen();browser=await chromium.launch({headless:true});
  const base='http://127.0.0.1:'+server.httpServer.address().port+'/tri-six-fixture.html?page=';
  for(const width of [320,390,1360]){
   const page=await browser.newPage({viewport:{width,height:910}});page.setDefaultTimeout(12000);
   const faults=[],calls=[];
   page.on('pageerror',e=>faults.push(e.message));
   let activated=false,historyError=false,invites=[{id:'invite-1',email:'convite@example.test',role:'auxiliar',status:'pending',expiresAt:'2099-01-01T00:00:00Z'}],claims=[{id:'claim1',registryId:'staff-a',accountUid:'user-a'}];
   const staff=[{id:'staff-a',accountUid:'user-a',name:'Alex Souza',jobTitle:'Cozinheiro',sector:'cozinha',shift:'manha',status:'active',fixedWeekday:2,skills:['preparo','chapa'],certifications:['preparo']},{id:'staff-b',name:'Bia Reis',jobTitle:'Atendente',sector:'frente',shift:'noite',status:'active',fixedWeekday:3,skills:['vitrine'],certifications:[]}];
   let people=[{name:'Alex Souza',state:'existing',sector:'cozinha',shift:'manha'},{name:'Cris Dias',state:'new',sector:'cozinha',shift:'noite'},{name:'Pessoa em revisão',state:'needs_review',seedId:'old-seed',sector:'frente',shift:'noite'}];
   const members=[{uid:'user-a',name:'Alex Souza',email:'alex@example.test',role:'cook',status:'active'},{uid:'user-b',name:'Bia Reis',email:'bia@example.test',role:'auxiliar',status:'active'}];
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1')return route.abort();if(!url.pathname.startsWith('/api/'))return route.continue();
    const data=route.request().postDataJSON()||{};calls.push({path:url.pathname,...data});
    let json={members,invitations:invites,registry:staff,accounts:members,people,activated,claims,items:[],products:[],notifications:[],schedules:[],requests:[],profile:{}};
    if(data.action==='skillReviewList')json.requests=[{id:'skill-a',uid:'user-a',skill:'chapa',status:'pending',reason:'Pedido de teste para chapa.'}];
    if(data.action==='masterRegistryActivate'){activated=true;json={message:'Cadastro ativado.'};}
    if(data.action==='masterRegistryLink'){claims=[];json={message:'Vínculo confirmado.'};}
    if(data.action==='masterRegistryImport'){people=people.filter(p=>p.state!=='needs_review').map(p=>({...p,state:'existing'}));json={message:'Importação concluída.'};}
    if(data.module==='roleControls')json={canEdit:true,revision:0,overrides:{},history:[]};
    if(url.pathname==='/api/invitations/revoke'&&data.invitationId){invites=[];json={message:'Convite revogado.'};}
    if(url.pathname==='/api/operations/stock'&&data.action==='list'){
     if(historyError)return route.fulfill({status:500,json:{message:'Não foi possível consultar o histórico de teste.'}});
     const at=new Date(Date.now()-2*86400000).toISOString();
     json={receipts:[{id:'receipt',productName:'Arroz QA',at,physicalQuantity:3,unit:'kg',actorName:'Conta QA'}],counts:[{id:'count',productName:'Feijão QA',at,reserve:1,rotation:2,total:3,unit:'kg'}]};
    }
    return route.fulfill({json});
   });
   const fit=async label=>{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label+' '+width);if(captures)await page.screenshot({path:join(captures,label+'-'+width+'.png')})};
   const confirm=async()=>{const dialog=page.getByRole('alertdialog');await dialog.waitFor();await dialog.getByRole('button',{name:'Confirmar',exact:true}).click();await dialog.waitFor({state:'hidden'})};
   await page.goto(base+'skills');
   await page.getByRole('heading',{name:'Matriz da equipe'}).waitFor();
   await page.getByText('Alex Souza',{exact:true}).filter({visible:true}).first().waitFor();
   await fit('habilidades');
   await page.getByLabel('Grupo de habilidades').selectOption('front');
   if(width===1360)await page.locator('.team-matrix-scroll th').getByText('Vitrine',{exact:true}).waitFor();
   else await page.locator('.ti-skill-mobile').getByText(/Vitrine/).waitFor();
   await page.getByRole('button',{name:'Solicitações · 1',exact:true}).click();
   await page.getByText('Pedido de teste para chapa.').waitFor();
   await page.getByRole('button',{name:'Revisar na ficha'}).click();
   await page.getByRole('dialog',{name:'Alex Souza'}).waitFor();await page.keyboard.press('Escape');
   assert.equal(calls.filter(x=>x.action==='masterRegistryUpdate').length,0);
   await page.goto(base+'master-registry');
   await page.getByRole('heading',{name:'Colaboradores',exact:true}).waitFor();
   await page.getByLabel('Setor',{exact:true}).selectOption('frente');
   assert.equal(await page.getByText('Alex Souza',{exact:true}).count(),0);
   await page.getByRole('button',{name:'Abrir ficha',exact:true}).click();const staffDialog=page.getByRole('dialog',{name:'Editar ficha do Cadastro Mestre'});
   await staffDialog.getByText('Vincular conta existente',{exact:true}).click();await staffDialog.getByText('staff-b',{exact:true}).waitFor();await page.keyboard.press('Escape');
   await page.getByLabel('Setor',{exact:true}).selectOption('all');
   await fit('cadastro');
   await page.getByRole('button',{name:'Importação',exact:true}).click();
   const importing=page.getByRole('region',{name:'Conciliação de fichas'});
   await importing.getByRole('button',{name:'Selecionar sem conflito',exact:true}).click();
   assert.equal(await importing.getByLabel('Selecionar Cris Dias').isChecked(),true);
   assert.equal(await importing.getByLabel('Selecionar Pessoa em revisão').count(),0);
   await importing.getByRole('button',{name:'Criar 1 ficha(s) selecionada(s)',exact:true}).click();await confirm();
   await importing.getByText('Tudo conciliado',{exact:true}).waitFor();
   assert.equal(await importing.getByRole('checkbox').count(),0);
   await fit('importacao');
   await importing.getByRole('button',{name:'Ver fichas já cadastradas'}).click();
   await importing.getByText('Cris Dias',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Vínculos e escalas',exact:true}).click();
   await page.getByRole('button',{name:'Ativar Cadastro Mestre após conferência',exact:true}).click();await confirm();
   await page.getByText('Cadastro ativo',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Confirmar vínculo',exact:true}).click();await confirm();
   await page.getByText('Nenhum vínculo pendente',{exact:true}).waitFor();
   await fit('vinculos');
   await page.goto(base+'people-access');
   await page.getByText('Alex Souza',{exact:true}).waitFor();
   await page.getByLabel('Filtrar por perfil').selectOption('auxiliar');
   assert.equal(await page.getByText('Alex Souza',{exact:true}).count(),0);
   await page.getByRole('button',{name:'Gerir acesso de Bia Reis'}).click();
   await page.getByRole('dialog',{name:'Gerir acesso'}).waitFor();await page.keyboard.press('Escape');
   await page.getByLabel('Filtrar por perfil').selectOption('all');
   await fit('acessos');
   await page.getByRole('button',{name:/Pendentes/}).click();
   await page.getByRole('button',{name:'Revogar convite',exact:true}).click();
   await page.getByRole('alertdialog').getByRole('button',{name:'Revogar convite',exact:true}).click();
   await page.getByText('Nenhum convite pendente.',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Perfis e permissões',exact:true}).click();
   await page.getByRole('heading',{name:'Quadro de acessos'}).waitFor();
   historyError=true;await page.goto(base+'history');
   await page.getByRole('alert').getByText(/Não foi possível consultar o histórico de teste/).waitFor();
   assert.equal(await page.getByText('Nenhum lançamento hoje',{exact:true}).count(),0);
   historyError=false;await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
   await page.getByText('Nenhum lançamento hoje',{exact:true}).waitFor();
   await fit('historico');
   await page.getByRole('button',{name:'Ver últimos 7 dias'}).click();
   await page.getByRole('button',{name:'Ver detalhes de Arroz QA'}).click();
   await page.getByText('Responsável: Conta QA',{exact:true}).waitFor();
   await page.getByLabel('Tipo de operação').selectOption('count');
   assert.equal(await page.getByRole('button',{name:/Arroz QA/}).count(),0);
   await page.getByRole('button',{name:'Ver detalhes de Feijão QA'}).waitFor();
   await page.getByLabel('Período',{exact:true}).selectOption('custom');await page.getByLabel('De',{exact:true}).waitFor();
   await page.getByLabel('Buscar registros históricos').fill('Inexistente');
   await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();
   assert.equal(await page.getByLabel('Tipo de operação').inputValue(),'all');
   await page.getByText('Nenhum lançamento hoje',{exact:true}).waitFor();
   assert.deepEqual(faults,[]);
   await page.close();
  }
 }finally{await browser?.close();await server?.close();await rm(cacheDir,{recursive:true,force:true});}
});
