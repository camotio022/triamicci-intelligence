import test from 'node:test';
import assert from 'node:assert/strict';
import {checklistCardState,checklistDaySections} from '../src/checklist-dashboard.js';

const day='2026-12-03';
const model=(name,dueTime,frequency='daily')=>({name,dueTime,frequency,roles:['cook'],items:[{critical:true}]});
const template=(id,entry)=>({id,model:entry});
const run=(id,templateId,entry,answered=0,status='pending')=>({id,templateId,model:entry,progress:{answered,status}});
const at=t=>new Date(day+'T'+t+':00-03:00');

test('a scheduled, materialized checklist with no responses is not in progress',()=>{
 const opening=model('Abertura da Cozinha','08:30'),closing=model('Fechamento da Cozinha','22:20');
 const result=checklistDaySections({day,templates:[template('open',opening),template('close',closing)],runs:[run('opened','open',opening),run('closed','close',closing)]},at('13:20'));
 assert.deepEqual(result.counts,{notStarted:2,inProgress:0,completed:0});
 assert.deepEqual(result.groups.map(g=>[g.title,g.cards[0].model.name,g.cards[0].state.label,g.cards[0].overdue]),[
  ['Precisa de atenção','Abertura da Cozinha','Não iniciado',true],
  ['Mais tarde','Fechamento da Cozinha','Não iniciado',false]
 ]);
});

test('manual starters, actual answers, unresolved problems and completion remain distinct',()=>{
 const manual=model('Avulso','22:20','manual');
 const week=model('Rotina semanal','20:00','weekdays');
 const old=model('Abertura','08:00');
 const result=checklistDaySections({day,templates:[template('man',manual),template('week',week)],runs:[
  run('new-man','man',manual),run('weekly','week',week,1,'problem'),run('done','done-model',old,1,'completed')
 ]},at('13:20'));
 assert.deepEqual(result.counts,{notStarted:1,inProgress:2,completed:1});
 assert.deepEqual(result.groups.map(g=>g.cards.map(c=>c.state.label)),[['Com pendências','Em andamento'],['Não iniciado'],['Concluído']]);
 assert.equal(result.groups[2].cards[0].overdue,false,'completed checklists do not look overdue');
 assert.equal(checklistCardState({run:run('started','weekly',week,1)}).label,'Em andamento');
});

test('deadline status is independent of response state and respects restaurant time',()=>{
 const actual=model('Abertura','08:30');
 const data={day,templates:[template('open',actual)],runs:[]};
 assert.equal(checklistDaySections(data,at('08:30')).groups[0].title,'Mais tarde');
 assert.equal(checklistDaySections(data,at('08:31')).groups[0].title,'Precisa de atenção');
 assert.deepEqual(checklistDaySections(null,at('08:31')).counts,{notStarted:0,inProgress:0,completed:0});
});

import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
import {runProgress} from '../server/checklists/rules.js';

test('checklist in narrow/desktop layouts keeps index, retry, offline and review explicit',{timeout:55000},async()=>{
 const path='/__checklist-lote03';
 const fixture=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import '/src/styles.css';
 import Checklists from '/src/Checklists.jsx';
 import {setTerminalUser,emitTerminalLive} from '/src/terminal-state.js';
 setTerminalUser({uid:'checklist-qa',terminalSessionId:'s1',getIdToken:async()=>'qa'});
 emitTerminalLive({connected:true,data:{}});
 createRoot(document.getElementById('root')).render(React.createElement(Checklists,{membership:{unitId:'barigui',role:'manager'}}));
 </script></html>`;
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'checklist-lote03',configureServer(server){server.middlewares.use(path,async(_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(path,fixture));}catch(error){next(error);}});}}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);
  for(const width of [320,390,1024]){
   const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();
   page.setDefaultTimeout(8000);await page.clock.setFixedTime(at('13:20'));
   const checkModel={...model('Abertura QA','08:30'),moment:'opening',weekdays:[],items:[
    {id:'item0001',title:'Bancada QA',required:true,critical:true,photoRequired:false,allowNA:false},
    {id:'item0002',title:'Frio QA',required:true,critical:false,photoRequired:true,allowNA:true}
   ]};
   const record={id:'run00001',templateId:'template0001',day,model:checkModel,revision:0,answers:{}};
   const templateRecord={id:record.templateId,version:1,revision:1,hasDraft:true,archived:false,published:checkModel,draft:{...checkModel,name:'Rascunho QA'}};
   const manualModel={...checkModel,name:'Avulso QA',frequency:'manual',dueTime:'22:20'};
   const activeManual={...record,id:'runManual01',templateId:'templateManual01',model:manualModel,answers:{},progress:runProgress({...record,model:manualModel})};
   const modelList=[templateRecord],calls=[],errors=[];let failAnswer=true,failManualOpen=true;
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>{
    const url=new URL(r.request().url());if(url.origin!==base.origin)return r.abort();if(url.pathname!='/api/members/manage')return r.continue();
    const body=r.request().postDataJSON();calls.push(body.action);const result={...record,progress:runProgress(record)};
    if(body.action==='today')return r.fulfill({json:{day,photoEnabled:true,templates:[{id:activeManual.templateId,model:manualModel}],runs:[result]}});
    if(body.action==='start')return r.fulfill({json:{runId:activeManual.id}});
    if(body.action==='run'){
     if(body.runId===activeManual.id){
      if(failManualOpen){failManualOpen=false;return r.fulfill({status:500,json:{message:'Falha ao abrir avulso QA'}});}
      return r.fulfill({json:{run:activeManual}});
     }
     return r.fulfill({json:{run:result}});
    }
    if(body.action==='templates')return r.fulfill({json:{templates:modelList}});
    if(body.action==='answer'){
     if(failAnswer){failAnswer=false;return r.fulfill({status:503,json:{message:'Falha simulada'}});}
     assert.equal(body.expectedRevision,record.revision);
     record.answers[body.itemId]={status:body.status,note:body.note,at:at('13:20').toISOString(),name:'Conta de teste'};
     record.revision++;
    }
    return r.fulfill({json:{message:'Operação QA concluída'}});
   });
   await page.goto(new URL(path,base).href);
   const button=n=>page.getByRole('button',{name:n,exact:true});
   await button('Iniciar conferência').click();
   const heading=page.getByRole('heading',{name:'Bancada QA',exact:true});
   const itemIndex=page.getByRole('navigation',{name:'Itens do checklist',exact:true});
   await heading.waitFor();
   if(width<760){assert.equal(await itemIndex.isVisible(),false);await button('Ver todos os itens').click();}
   assert.equal(await itemIndex.isVisible(),true);
   await button('Item 1: Bancada QA').click();
   await page.getByRole('radio',{name:'Conferido',exact:true}).check();
   assert.equal(await page.getByRole('radio',{name:'Não se aplica',exact:true}).count(),0,'item crítico não admite N/A');
   await context.setOffline(true);
   await page.getByRole('status').filter({hasText:'Você está sem conexão'}).waitFor();
   assert.equal(await button('Confirmar e continuar').isEnabled(),false);
   assert.equal(calls.filter(x=>x==='answer').length,0);
   await context.setOffline(false);
   await button('Confirmar e continuar').click();
   await page.getByRole('alert').filter({hasText:'Falha simulada'}).waitFor();
   assert.equal(await heading.isVisible(),true);
   assert.equal(await page.getByRole('radio',{name:'Conferido',exact:true}).isChecked(),true);
   await button('Confirmar e continuar').click();
   await page.getByRole('heading',{name:'Frio QA',exact:true}).waitFor();
   await page.getByRole('radio',{name:'Não se aplica',exact:true}).check();
   assert.equal(await button('Confirmar e continuar').isEnabled(),false,'foto obrigatória se aplica inclusive ao N/A');
   await button('Gestão').click();
   await page.getByRole('heading',{name:'Abertura QA',exact:true}).waitFor();
   await page.getByText('Rascunho em edição · alterações aguardam publicação',{exact:true}).waitFor();
   await button('Editar modelo').click();
   await button('Revisar publicação').click();
   const review=page.getByRole('alertdialog',{name:'Revisar publicação',exact:true});
   await review.waitFor();assert.match(await review.innerText(),/Rascunho QA.*2 itens.*08:30/s);
   await button('Voltar ao rascunho').click();
   assert.equal(calls.filter(x=>x==='publishTemplate').length,0);
   await button('Revisar publicação').click();
   await review.getByRole('button',{name:'Publicar checklist',exact:true}).click();
   await page.getByText('Checklist publicado.',{exact:true}).waitFor();
   assert.equal(calls.filter(x=>x==='publishTemplate').length,1);
   await button('Hoje').click();
   await button('Iniciar checklist').click();
   await page.getByRole('alert').filter({hasText:'Falha ao abrir avulso QA'}).waitFor();
   await button('Iniciar checklist').click();
   await page.getByRole('heading',{name:'Avulso QA',level:2,exact:true}).waitFor();
   assert.equal(calls.filter(x=>x==='start').length,1,'a retry opening details does not create duplicate manual work');

   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.deepEqual(errors,[]);
   await context.close();
  }
 }finally{await browser?.close();await vite.close();}
});
