import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

test('Assistant shows verified cards without guessing values and groups mobile actions', {timeout:60000},async()=>{
 const path='/__assistant-privacy-test';
 const html='<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/@assistant-test"></script>';
 const cacheDir=await mkdtemp(join(tmpdir(),'tri-assistant-vite-'));
 let vite,browser;
 try{
  vite=await createServer({configFile:false,cacheDir,server:{host:'127.0.0.1',port:0},plugins:[{
  name:'assistant-fixture',enforce:'pre',
  resolveId(id){if(id==='/@assistant-test')return '\0assistant-ui-test';if(id==='./firebase.js'||id.endsWith('/src/firebase.js'))return '\0assistant-auth-test';},
  load(id){
   if(id==='\0assistant-auth-test')return 'export const sessionAuth={currentUser:{getIdToken:async()=>"qa"}};';
   if(id==='\0assistant-ui-test')return `import React from 'react';import {createRoot} from 'react-dom/client';
    import '/src/styles.css';import OperationalAI from '/src/OperationalAI.jsx';
    createRoot(document.getElementById('root')).render(React.createElement(OperationalAI));`;
  },
  configureServer(s){s.middlewares.use(path,(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(html);});}
 }]});
  await vite.listen();browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);
  for(const width of [320,390,1360]){
   const page=await browser.newPage({viewport:{width,height:820}}),requests=[];
   await page.route('**/*',route=>{
    const u=new URL(route.request().url());if(u.origin!==base.origin)return route.abort();
    if(!u.pathname.startsWith('/api/'))return route.continue();
    const req=route.request().postDataJSON();requests.push(req);
    if(req.action==='assistantHistoryList')return route.fulfill({json:{threads:[]}});
    const card={type:'stock',title:'Arroz',unit:'kg',total:40,reserve:30,rotation:null,source:'Conferência parcial'};
    return route.fulfill({status:200,contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'delta',text:'Consulta registrada.'})+'\n\ndata: '+JSON.stringify({type:'done',historySaved:true,card})+'\n\n'});
   });
   await page.goto(new URL(path,base).href);
   await page.getByRole('textbox',{name:'Pergunte algo sobre sua operação'}).fill('Saldo de arroz no Giro e na Reserva');
   await page.getByRole('button',{name:'Enviar pergunta'}).click();
   const card=page.getByRole('region',{name:'Arroz'});
   await card.waitFor({timeout:8000}).catch(async error=>{error.message+='\n'+await page.locator('body').innerText();throw error;});
   assert.match(await card.innerText(),/30\s*kg/);
   assert.match(await card.innerText(),/Não confirmado/);
   assert.match(await card.innerText(),/Conferência parcial/);
   assert.equal(await card.getByRole('link',{name:'Ver no estoque'}).getAttribute('href'),'?page=inventory');
   const chat=requests.find(r=>r.action==='assistantChat');
   assert.equal(Object.hasOwn(chat,'history')||Object.hasOwn(chat,'image'),false);
   assert.equal(await page.getByRole('button',{name:'Anexar foto'}).count(),0);
   if(width<760){
    await page.getByRole('button',{name:'Mais opções do Assistente'}).click();
    await page.getByRole('button',{name:'Histórico de conversas',exact:true}).click();
    await page.getByRole('dialog',{name:'Histórico do Assistente Triamicci'}).waitFor();
    await page.keyboard.press('Escape');
   }else{
    assert.equal(await page.getByRole('button',{name:'Abrir histórico de conversas'}).isVisible(),true);
    assert.equal(await page.getByRole('button',{name:'Mais opções do Assistente'}).isVisible(),false);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`no horizontal overflow ${width}px`);
   await page.close();
  }
 }finally{await browser?.close();await vite?.close();await rm(cacheDir,{recursive:true,force:true});}
});
