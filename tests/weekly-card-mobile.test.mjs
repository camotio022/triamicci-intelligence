import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
import {join} from 'node:path';

const path='/__weekly-card', day='2026-12-03';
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
import {readFile} from 'node:fs/promises';
import {CARD_THEMES,MAX_CARD_PHRASE,weeklyCardSvg,limitCardText,cardChars} from '../src/weekly-card.js';
test('frases por tema, 48 caracteres visuais e SVG escapado',()=>{
 for(const t of Object.values(CARD_THEMES)){assert.equal(new Set(t.phrases).size,t.phrases.length);for(const p of t.phrases)assert.ok(cardChars(p).length<=MAX_CARD_PHRASE);}
 assert.equal(cardChars(limitCardText('👨‍🍳'.repeat(50),48)).length,48);
 const svg=weeklyCardSvg({theme:'off',alias:'<img onload="x">',phrase:'<script>&',format:'square'});
 assert.match(svg,/width="1080" height="1080"/);assert.match(svg,/&lt;script&gt;&amp;/);assert.doesNotMatch(svg,/<script>|<img /);
 assert.match(weeklyCardSvg({theme:'off',sunday:true}),/DOMINGO/);
 const story=weeklyCardSvg({theme:'off',phrase:'Hoje a cozinha é dos outros.'});
 assert.match(story,/data-stage="matte" width="1080" height="1920"/);
 assert.match(story,/data-card="floating" transform="translate\(84 302\)"/);
 assert.match(svg,/data-card="floating" transform="translate\(84 84\)"/);
 assert.match(story,/data-card-rim="true"/);assert.doesNotMatch(story,/<pattern/);
 assert.match(story,/Hoje a cozinha é dos outros\.<\/text>/);

});
test('Card da Semana: perfil real, frases, prévia e PNG nos dois formatos',{timeout:100000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'weekly-card-fixture',configureServer(server){server.middlewares.use(path,async (_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(path,fixture));}catch(e){next(e);}});}}]});
 let browser;
 try{await vite.listen();browser=await chromium.launch({headless:true});const base=new URL(vite.resolvedUrls.local[0]);
 for(const width of [320,390,1360]){
  const page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true});page.setDefaultTimeout(8000);
  const shareSupported=width===390;const errors=[],calls=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(supported=>{
   window.qaShares=[];
   Object.defineProperty(navigator,'canShare',{configurable:true,value:d=>supported&&d.files?.[0]?.type==='image/png'});
   Object.defineProperty(navigator,'share',{configurable:true,value:async d=>window.qaShares.push({name:d.files[0].name,type:d.files[0].type})});
  },shareSupported);
  await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base.origin)return r.abort();
   if(!u.pathname.startsWith('/api/'))return r.continue();
   const a=r.request().postDataJSON()?.action;calls.push(a);return r.fulfill({json:a==='myProfile'?{professional:{name:'Pessoa QA'},personal:{displayName:'Nome completo privado'},recognition:{}}:{}});
  });
  await page.goto(new URL(path+'?page=my-profile&role=cook',base).href);
  const main=page.getByRole('main'),button=name=>main.getByRole('button',{name,exact:typeof name==='string'});
  await button('Criar meu card').click();
  await main.getByRole('heading',{name:'Card da Semana',exact:true}).waitFor();
  const suggested=main.getByRole('combobox',{name:'Frases sugeridas',exact:true});
  assert.equal(await suggested.locator('option').allTextContents().then(a=>a[0]),'Hoje a cozinha é dos outros.');
  await button('Pós-pico').click();assert.equal(await suggested.locator('option').allTextContents().then(a=>a[0]),'Vim, vi, sobrevivi.');
  await button('Modo equipe').click();assert.equal(await suggested.locator('option').allTextContents().then(a=>a[0]),'No ponto certo.');
  await button('Escrever a minha').click();assert.equal(await button('Ver prévia e compartilhar').isEnabled(),false);
  const custom=main.getByRole('textbox',{name:'Sua frase'});
  await custom.fill('a'.repeat(55));assert.equal((await custom.inputValue()).length,48);
  await main.getByRole('textbox',{name:/Apelido/}).fill('Apelido QA');
  const img=main.getByRole('img',{name:/Prévia do Card da Semana/});
  assert.doesNotMatch(decodeURIComponent(await img.getAttribute('src')),/Nome completo privado/);
  assert.match(decodeURIComponent(await img.getAttribute('src')),/Apelido QA/);
  await button('Ver prévia e compartilhar').click();await main.getByRole('heading',{name:'Prévia do status'}).waitFor();
  const png=main.getByRole('link',{name:'Baixar PNG'});await png.waitFor();
  assert.equal(await button('Compartilhar imagem').count(),shareSupported?1:0);
  if(shareSupported){
   await button('Compartilhar imagem').click();
   assert.deepEqual(await page.evaluate(()=>window.qaShares),[{name:'triamicci-card-status.png',type:'image/png'}]);
  }
  const verify=async(expected,file)=>{
   const pending=page.waitForEvent('download');await png.click();const download=await pending;assert.equal(download.suggestedFilename(),file);
   const bytes=await readFile(await download.path());assert.equal(bytes.readUInt32BE(16),1080);assert.equal(bytes.readUInt32BE(20),expected);
  };
  async function assertFloatingPixels(outHeight){
   const dims=await img.evaluate(async el=>{
    await el.decode();const canvas=document.createElement('canvas');canvas.width=el.naturalWidth;canvas.height=el.naturalHeight;
    const ctx=canvas.getContext('2d');ctx.drawImage(el,0,0);
    const get=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
    const h=canvas.height;const mid=Math.floor(h/2);
    return {dim:[canvas.width,h],edge:get(30,mid),inside:get(145,mid),top:get(540,76),bottom:get(540,h-76)};
   });
   assert.deepEqual(dims.dim,[1080,outHeight]);assert.equal(dims.edge[3],255);
   assert.notDeepEqual(dims.edge,dims.inside,'PNG tem fundo próprio à esquerda do card');
   assert.notDeepEqual(dims.top,dims.inside,'PNG tem margem superior');assert.notDeepEqual(dims.bottom,dims.inside,'PNG tem margem inferior');
  }
  await assertFloatingPixels(1920);
  await verify(1920,'triamicci-card-status.png');
  await button('Voltar a editar').click();await button(/Quadrado/).click();
  await button('Ver prévia e compartilhar').click();await png.waitFor();await assertFloatingPixels(1080);await verify(1080,'triamicci-card-quadrado.png');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'sem corte lateral');
  if(process.env.WEEKLY_CARD_QA&&width===390)await page.screenshot({path:join(process.env.WEEKLY_CARD_QA,'card-real-390.png'),fullPage:true});
  assert.deepEqual(errors,[]);assert.equal(calls.some(a=>/save|create|publish|update/i.test(a||'')),false);
  await button('Voltar ao perfil').click();await button('Criar meu card').waitFor();await page.close();
 }
 }finally{await browser?.close();await vite.close();}
});
