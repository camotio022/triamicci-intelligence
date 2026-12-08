import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from './helpers/browser.mjs';

const baseline=process.env.TRI_L4_BASELINE==='1';
const captures=process.env.TRI_L4_SCREENSHOTS;
test('Lote 4: Habilidades, Cadastro Mestre e Cobertura preservam os fluxos em três larguras',{timeout:145000},async()=>{
 const cacheDir=await mkdtemp(join(tmpdir(),'tri-l4-vite-'));let server,browser;
 if(captures)await mkdir(captures,{recursive:true});
 try{
  server=await createServer({cacheDir,root:new URL('../',import.meta.url).pathname,configFile:false,server:{host:'127.0.0.1',port:0},plugins:[{
   name:'lote4-modal-fixture',enforce:'pre',
   configureServer(s){s.middlewares.use((req,res,next)=>{if(!req.url?.startsWith('/tri-lote4-fixture.html'))return next();res.setHeader('content-type','text/html');res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/@tri-lote4-fixture"></script>')})},
   resolveId(id){if(id==='/@tri-lote4-fixture')return '\0tri-lote4-entry';if(id==='./firebase.js')return '\0tri-lote4-auth';if(id==='firebase/firestore')return '\0tri-lote4-firestore'},
   load(id){
    if(id==='\0tri-lote4-auth')return 'export const auth={currentUser:{uid:"qa-admin",email:"admin@example.test",getIdToken:async()=>"demo-token"}};export const sessionAuth=auth;export const db={};export const isIndependentSession=false;';
    if(id==='\0tri-lote4-firestore')return 'export const doc=(...args)=>args;export function onSnapshot(_r,_o,next){queueMicrotask(()=>next({data:()=>({protocolVersion:2,revision:"test"}),metadata:{fromCache:false}}));return()=>{}}';
    if(id==='\0tri-lote4-entry')return `import React from 'react';import {createRoot} from 'react-dom/client';import {Workspace} from '/src/App.jsx';import OperationalCoverage from '/src/OperationalCoverage.jsx';import {FeedbackProvider} from '/src/FeedbackProvider.jsx';import '/src/styles.css';import '/src/operation-focus.css';import '/src/responsive-system.css';import '/src/mobile-v42.css';import '/src/button-foundation.css';import '/src/ios-input-focus.css';import '/src/ios-edge-to-edge.css';import '/src/ui-foundation-phase1.css';import '/src/operational-compact-v2.css';const h=React.createElement;const coverage=new URLSearchParams(location.search).get('page')==='coverage-fixture';
const person={uid:'staff-a',name:'Alex QA',jobTitle:'Cozinheiro',hours:{start:'12:56',end:'22:20'}};
const row={sector:'cozinha',shift:'noite',window:{start:'12:56',end:'22:20'},minimum:1,count:1,headcountGap:0,roleGap:0,skillGap:0,people:[person],candidates:[]};
const data={plans:[{id:'p',period:'2026-12',status:'published'}],proposals:[],alerts:[]};
const focus={planId:'p',date:'2026-12-07',shift:'noite',sector:'cozinha'};
window.qaCoverage={attempts:[],assessments:0};
const request=async action=>{if(action==='assessMonth')return {month:{days:[],extra:0}};window.qaCoverage.assessments++;return {evaluation:{shifts:[row],recurring:[],intervals:[]},context:{}}};
const recordAbsence=async p=>{window.qaCoverage.attempts.push(p);return window.qaCoverage.attempts.length>1};
const workspace=h(Workspace,{user:{uid:'qa-admin',email:'admin@example.test',displayName:'Admin QA'},membership:{unitId:'unidade-qa',role:'admin',status:'active'},logout:()=>{}});
createRoot(document.getElementById('root')).render(h(FeedbackProvider,null,coverage?h('main',{className:'ti-operation-daily'},h(OperationalCoverage,{data,focus,request,recordAbsence,run:fn=>fn(),preferenceKey:'qa-cov'})):workspace));`;
   }
  }]});await server.listen();browser=await chromium.launch({headless:true});
  const base='http://127.0.0.1:'+server.httpServer.address().port+'/tri-lote4-fixture.html?page=';
  for(const width of [320,390,1360]){
   const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<600});page.setDefaultTimeout(11000);
   const calls=[],faults=[];let denied=true;
   page.on('pageerror',error=>faults.push(error.message));
   const staff=[{id:'staff-a',accountUid:'user-a',name:'Alex QA',jobTitle:'Cozinheiro',sector:'cozinha',shift:'manha',status:'active',fixedWeekday:2,skills:['chapa'],certifications:[]}];
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());if(url.hostname!=='127.0.0.1')return route.abort();
    if(!url.pathname.startsWith('/api/'))return route.continue();
    const data=route.request().postDataJSON()||{};calls.push(data);
    if(data.action==='masterRegistryUpdate'){
     if(data.changes.notes==='Teste de erro'&&denied){denied=false;return route.fulfill({status:422,json:{message:'Validação simulada no cadastro.'}})}
     Object.assign(staff.find(p=>p.id===data.id),data.changes);
     return route.fulfill({json:{message:'Ficha salva no ambiente simulado.'}});
    }
    if(data.action==='masterRegistryCreate'){
     staff.push({id:'staff-new',...data.staff});
     return route.fulfill({json:{message:'Ficha de teste criada.'}});
    }
    const json={registry:staff,accounts:[],claims:[],people:[],members:[],requests:[],notifications:[],profile:{}};
    if(data.action==='skillReviewList')json.requests=[{id:'skill-a',uid:'user-a',skill:'chapa',status:'pending',reason:'Pedido QA de chapa.'}];
    return route.fulfill({json});
   });
   const byText=(d,s)=>d.getByRole('button',{name:s,exact:true});
   const capture=async(label,locator)=>{
    if(!baseline){const fit=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);assert.equal(fit,true,label+' overflow '+width);}
    if(captures&&width!==320)await locator.screenshot({path:join(captures,label+'-'+width+'.png')});
   };
   const styled=async(el,{primary=false,field=false}={})=>{
    const s=await el.evaluate(e=>{const s=getComputedStyle(e);return {r:parseFloat(s.borderRadius),height:e.getBoundingClientRect().height,bg:s.backgroundColor,box:e.getBoundingClientRect().width}});
    if(!baseline){assert.ok(s.r>=8,JSON.stringify(s));assert.ok(s.height>=43,JSON.stringify(s));if(primary)assert.equal(s.bg,'rgb(167, 25, 22)');if(field)assert.equal(s.bg,'rgb(255, 255, 255)');}
    return s;
   };
   const writes=()=>calls.filter(x=>['masterRegistryUpdate','masterRegistryCreate'].includes(x.action));

   await page.goto(base+'skills');
   await byText(page,'Solicitações · 1').click();
   const trigger=byText(page,'Revisar na ficha');
   await trigger.click();
   let d=page.getByRole('dialog',{name:'Alex QA'});
   await d.waitFor();
   assert.equal(writes().length,0,'abrir revisão não confirma habilidade');
   await styled(byText(d,'Salvar ficha'),{primary:true});
   await styled(byText(d,'Fechar'));
   await styled(byText(d,'Aplicar horário padrão (segunda a sábado)'));
   await styled(d.locator('select').first(),{field:true});
   await capture('01-habilidades',d);
   if(captures&&width!==320)await d.locator('.team-edit-actions').screenshot({path:join(captures,'01-habilidades-acoes-'+width+'.png')});
   await page.keyboard.press('Escape');await d.waitFor({state:'hidden'});
   assert.equal(await trigger.evaluate(e=>e===document.activeElement),true);
   await trigger.click();
   await byText(d,'Aplicar horário padrão (segunda a sábado)').click();
   assert.ok(await d.locator('input[type=time]').count()>0);
   await d.locator('.team-skills-grid').last().getByRole('checkbox',{name:'Chapa',exact:true}).check();
   await d.locator('textarea').fill('Habilitação conferida no teste.');
   await byText(d,'Salvar ficha').click();
   await page.getByText('Ficha profissional salva com sucesso.',{exact:true}).waitFor();
   assert.deepEqual(writes().at(-1).changes.certifications,['chapa']);
   assert.equal(writes().at(-1).id,'staff-a');
   assert.ok(writes().at(-1).changes.availability.length>0);
   await byText(d,'Fechar').click();await d.waitFor({state:'hidden'});

   await page.goto(base+'master-registry');
   const newButton=byText(page,'+ Novo colaborador');
   await newButton.click();
   d=page.getByRole('dialog',{name:'Novo colaborador',exact:true});
   await d.waitFor();
   await styled(d.getByLabel('Nome completo'),{field:true});
   await styled(d.locator('select').first(),{field:true});
   await capture('02-novo-colaborador',d);
   await byText(d,'Cadastrar colaborador').click();
   assert.equal(writes().length,1,'campos obrigatórios não permitem envio vazio');
   await d.getByLabel('Nome completo').fill('Pessoa Temporária QA');
   await byText(d,'Cancelar').click();await d.waitFor({state:'hidden'});
   assert.equal(writes().length,1);
   await newButton.click();
   assert.equal(await d.getByLabel('Nome completo').inputValue(),'');
   await d.getByLabel('Nome completo').fill('Pessoa QA');
   await d.getByLabel('E-mail (opcional)').fill('pessoa@example.test');
   await d.getByLabel('Cargo',{exact:true}).fill('Auxiliar de cozinha');
   await d.getByText(/Jornada habitual e intervalos/).click();
   await styled(d.getByLabel('Entrada',{exact:true}).first(),{field:true});
   await byText(d,'Aplicar horários padrão').click();
   await byText(d,'Cadastrar colaborador').click();
   await d.waitFor({state:'hidden'});
   await page.getByText('Pessoa QA',{exact:true}).waitFor();
   assert.equal(writes().at(-1).staff.name,'Pessoa QA');
   assert.equal(writes().at(-1).staff.accountUid,undefined);
   assert.equal(writes().at(-1).staff.availability.length,7);

   const card=page.getByText('Pessoa QA',{exact:true}).locator('..').locator('..');
   const edit=card.getByRole('button',{name:'Abrir ficha',exact:true});
   if(await edit.count()===1)await edit.click();
   else await page.getByRole('button',{name:'Abrir ficha',exact:true}).last().click();
   d=page.getByRole('dialog',{name:'Editar ficha do Cadastro Mestre'});
   await d.getByRole('heading',{name:'Editar ficha · Pessoa QA'}).waitFor();
   await styled(d.getByLabel('Situação'),{field:true});
   await d.getByText('Vincular conta existente',{exact:true}).click();
   await d.getByText('staff-new',{exact:true}).waitFor();
   await d.getByText('Vincular conta existente',{exact:true}).click();
   await capture('03-editar-ficha',d);
   await d.getByLabel('Observações profissionais').fill('Teste de erro');
   await byText(d,'Salvar ficha').click();
   await d.getByRole('alert').filter({hasText:'Validação simulada no cadastro.'}).waitFor();
   await d.getByLabel('Observações profissionais').fill('Correção QA');
   await byText(d,'Salvar ficha').click();
   await d.waitFor({state:'hidden'});
   assert.equal(writes().at(-1).id,'staff-new');
   assert.equal(writes().at(-1).changes.notes,'Correção QA');

   await page.clock.setFixedTime(new Date('2026-12-07T15:00:00Z'));
   await page.goto(base+'coverage-fixture');
   d=page.getByRole('dialog',{name:'Cozinha · Noite'});
   const cv=page.getByRole('button',{name:/Ver cobertura/});
   if(!await d.isVisible()){
    await cv.first().waitFor();
    if(!await d.isVisible())await cv.first().click();
   }
   await d.waitFor();
   await styled(byText(d,'Fechar'));
   await d.getByText('Registrar indisponibilidade',{exact:true}).click();
   const select=d.getByLabel('Pessoa escalada'),note=d.getByLabel('Motivo');
   const send=byText(d,'Registrar e reavaliar');
   const ss=await styled(select,{field:true}), ns=await styled(note,{field:true});
   if(!baseline)assert.ok(Math.abs(ss.box-ns.box)<2,'os campos devem alinhar na gaveta');
   await capture('04-cobertura',d);
   assert.equal(await send.isDisabled(),true);
   await select.selectOption('staff-a');await note.fill('curto');
   assert.equal(await send.isDisabled(),true);
   await note.fill('  Indisponibilidade de teste  ');
   assert.equal(await send.isEnabled(),true);
   await send.click();
   await d.getByRole('alert').filter({hasText:'A ação não foi concluída.'}).waitFor();
   const assessmentsBefore=await page.evaluate(()=>window.qaCoverage.assessments);
   await send.click();
   await page.waitForFunction(n=>window.qaCoverage.assessments>n,assessmentsBefore);
   assert.deepEqual(await page.evaluate(()=>window.qaCoverage.attempts),[1,2].map(()=>({planId:'p',date:'2026-12-07',staffId:'staff-a',reason:'Indisponibilidade de teste'})));
   await page.keyboard.press('Escape');await d.waitFor({state:'hidden'});
   assert.deepEqual(faults,[]);
   await page.close();
  }
 }finally{await browser?.close();await server?.close();await rm(cacheDir,{recursive:true,force:true});}
});
