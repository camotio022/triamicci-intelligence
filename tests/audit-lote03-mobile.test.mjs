import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
import {join} from 'node:path';

const path='/__audit-lote03', day='2026-12-03';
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
const at=day+'T17:00:00Z';
const recipes=[{id:'test-recipe',name:'Isca de tilápia QA',outputUnit:'porcao',outputProductId:'test-portion',yieldQuantity:1,stockEffect:'measured_transformation',lines:[{productId:'test-fish',quantity:null,substitutes:[]}]}];
const products=[{id:'test-fish',name:'Filé QA',status:'active',physicalUnit:'kg'},{id:'test-portion',name:'Porções QA',status:'active',physicalUnit:'porcao'}];
const tasks=[{id:'test-task',recipeId:'test-recipe',recipeName:'Isca de tilápia QA',plannedQuantity:18,completedQuantity:6,unit:'porções',status:'partial',day}];
const item={id:'item-1',title:'Bancada QA',required:true,critical:true,photoRequired:false,allowNA:false};
const model={name:'Abertura QA',moment:'opening',frequency:'daily',dueTime:'08:30',roles:['cook','auxiliar'],weekdays:[],items:[item]};
const close={...model,name:'Fechamento QA',moment:'closing',dueTime:'22:20'};
const answersByAction={
 '/api/production/manage':{list:{recipes,products,runs:[]},dayList:{tasks}},
 '/api/members/manage':{today:{day,photoEnabled:true,templates:[{id:'open',model,version:1},{id:'close',model:close,version:1}],runs:[]}}
};
test('Lote 03: no app, Produção e Checklists respeitam o menu geral e o tamanho da tela',{timeout:120000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'audit-lote03',configureServer(server){server.middlewares.use(path,async(_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(path,fixture));}catch(error){next(error);}});}}]});
 let browser;
 try {
  await vite.listen();browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);
  for(const [width,role] of [[320,'admin'],[390,'admin'],[768,'admin'],[1024,'admin'],[1360,'admin'],[390,'cook']]){
   const page=await browser.newPage({viewport:{width,height:930}});page.setDefaultTimeout(8000);
   const errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date(at));
   await page.route('**/*',r=>{
    const url=new URL(r.request().url());if(url.origin!==base.origin)return r.abort();if(!url.pathname.startsWith('/api/'))return r.continue();
    const {action}=r.request().postDataJSON()||{};
    if(/^(dayAdd|dayImport|execute|finish|start|answer|saveTemplate|publishTemplate)$/.test(action||''))writes.push(action);
    return r.fulfill({json:answersByAction[url.pathname]?.[action]||{}});
   });
   await page.goto(new URL(path+'?page=production&role='+role,base).href);
   const main=page.getByRole('main'),side=page.locator('#primary-sidebar');
   const open=main.getByRole('button',{name:'Abrir menu',exact:true});
   const top=main.locator('.topbar'),back=top.getByRole('button',{name:'Voltar para Fila de produção',exact:true});
   const backCount=()=>main.locator('.ti-context-back').count();
   assert.equal(await backCount(),0,'a fila não tem Voltar');
   const rootTopHeight=await top.evaluate(e=>e.getBoundingClientRect().height);
   const fit=async label=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' deve caber sem rolagem horizontal, largura '+width);
    if(process.env.LOTE03_QA_DIR&&[390,1360].includes(width)&&role==='admin')await page.screenshot({path:join(process.env.LOTE03_QA_DIR,label+'-'+width+'.png'),fullPage:true});
   };
   await main.getByRole('heading',{name:'Produção da cozinha',exact:true}).waitFor();
   await main.getByText(tasks[0].recipeName,{exact:true}).waitFor();
   if(width>=1024){
    assert.equal(await open.isVisible(),false,'desktop não repete botão de menu');
    assert.ok(await side.evaluate(e=>e.getBoundingClientRect().left>=0),'menu original à esquerda');
    assert.equal(await side.getByRole('button',{name:'Operação da cozinha',exact:true}).isVisible(),true);
   }
   await fit('producao');
   const plannerButton=main.getByRole('button',{name:'Planejar preparação',exact:true});
   if(await plannerButton.count()){
    await plannerButton.click();
    const planner=main.getByRole('region',{name:'Planejar preparação',exact:true});
    await planner.waitFor();
    assert.equal(await main.getByRole('region',{name:'Central de produção do dia'}).count(),0,'planejamento é uma área focada');
    await planner.getByRole('combobox',{name:'Preparação',exact:true}).selectOption(recipes[0].id);
    await planner.getByRole('spinbutton',{name:/Meta opcional/}).fill('18');
    await fit('planejar');
    await planner.getByRole('button',{name:'Importar planejamento por foto',exact:true}).click();
    const photo=main.getByRole('region',{name:'Planejamento por foto',exact:true});
    await photo.waitFor();
    assert.equal(await photo.getByRole('button',{name:'Fechar importação'}).count(),0);
    await top.getByRole('button',{name:'Voltar para Planejamento',exact:true}).click();
    await planner.waitFor();
    assert.equal(await planner.getByRole('spinbutton',{name:/Meta opcional/}).inputValue(),'18','voltar da foto preserva o formulário de planejamento');
    await back.waitFor();
    assert.equal(await backCount(),1);
    assert.equal(await planner.getByRole('button',{name:/Voltar/}).count(),0);
    assert.equal(await top.evaluate(e=>e.getBoundingClientRect().height),rootTopHeight,'não adiciona uma linha');
    assert.equal(await open.count(),0,'a seta toma o lugar do menu só no celular; desktop mantém menu lateral');
    if(width<=760)assert.ok((await back.boundingBox()).width>=44);
    await back.click();
    const confirm=page.getByRole('alertdialog',{name:'Confirmar ação?'});
    await confirm.getByRole('button',{name:'Cancelar',exact:true}).click();
    assert.equal(await planner.getByRole('spinbutton',{name:/Meta opcional/}).inputValue(),'18');
    await back.click();await confirm.getByRole('button',{name:'Confirmar',exact:true}).click();
    await main.getByRole('region',{name:'Central de produção do dia'}).waitFor();
    assert.equal(await backCount(),0);
    if(width<=760)assert.equal(await open.isVisible(),true);
   }
   const continueProduction=main.getByRole('button',{name:'Continuar produção',exact:true});
   if(await continueProduction.count()){
    await continueProduction.click();
    const execution=main.getByRole('region',{name:'Registrar produção',exact:true});
    await execution.waitFor();
    assert.equal(await main.getByRole('region',{name:'Central de produção do dia'}).count(),0);
    const preview=execution.getByRole('region',{name:'Prévia do estoque',exact:true});
    await preview.waitFor();
    await execution.getByRole('spinbutton',{name:/Quantidade realmente utilizada/}).fill('1.6');
    assert.match(await preview.innerText(),/Saída[\s\S]*Filé QA[\s\S]*Entrada[\s\S]*Porções QA/);
    assert.equal(await preview.getByRole('button',{name:/Confirmar transformação/}).isEnabled(),false,'prévia não movimenta estoque');
    await fit('registro');
    assert.equal(await execution.getByRole('button',{name:'Voltar à fila',exact:true}).count(),0);
    await back.click();
    await page.getByRole('alertdialog',{name:'Confirmar ação?'}).getByRole('button',{name:'Confirmar',exact:true}).click();
    await main.getByRole('region',{name:'Central de produção do dia'}).waitFor();
   }
   if(await open.isVisible())await open.click(); else assert.ok(width>=768);
   await side.getByRole('button',{name:'Checklists da unidade',exact:true}).click();
   await main.getByRole('heading',{name:'Checklists da unidade',exact:true}).waitFor();
   await main.getByRole('heading',{name:'Abertura QA',exact:true}).waitFor();
   const summary=main.locator('[aria-label="Resumo dos checklists do dia"]');
   assert.match(await summary.innerText(),/Não iniciados\s*2\s*Em andamento\s*0\s*Concluídos\s*0/,'listas não iniciadas não contam em andamento');
   assert.ok(await main.getByText(/Atrasad|Prazo ultrapassado|Precisa de atenção/i).count()>0,'atraso não fica oculto');
   assert.equal(await main.getByRole('button',{name:'Gestão',exact:true}).count(),role==='cook'?0:1,'preserva permissão de Gestão');
   await fit('checklists');
   if(width>=1024)assert.equal(await open.isVisible(),false);
   assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
