import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const path='/catalog-audit-test';
const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import Inventory from '/src/Inventory.jsx';
import '/src/styles.css';import '/src/responsive-system.css';import '/src/mobile-v42.css';import '/src/v4-foundation.css';
import {FeedbackProvider} from '/src/FeedbackProvider.jsx';
import {setTerminalUser,emitTerminalLive} from '/src/terminal-state.js';
const user={uid:'audit',displayName:'Teste',terminalSessionId:'catalog-audit',getIdToken:async()=> 'mock'};
setTerminalUser(user);emitTerminalLive({connected:true,data:{}});
const role=new URLSearchParams(location.search).get('role')||'admin';
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,React.createElement(Inventory,{mode:'catalog',membership:{unitId:'audit',unitName:'Barigui',role}})));
</script></html>`;
const products=[
 {id:'1',name:'Arroz',category:'Mercearia',unit:'kg',minStock:5,trackExpiry:true,quantity:19,status:'active',physicalBalance:{unit:'kg',at:'2026-12-02T12:00:00Z',total:24,reserve:18,rotation:6}},
 {id:'2',name:'Nhoque',category:'Congelados',unit:'un',minStock:10,trackExpiry:false,quantity:34,status:'active'},
 {id:'3',name:'Filé de tilápia',category:'Proteínas',unit:'kg',minStock:10,trackExpiry:true,quantity:10,status:'active',physicalBalance:{unit:'kg',at:'2026-12-02T12:00:00Z',total:8,reserve:6,rotation:2}},
 {id:'4',name:'Queijo muçarela',category:'Laticínios',unit:'kg',minStock:10,trackExpiry:true,status:'inactive',physicalBalance:{unit:'kg',at:'2026-12-02T12:00:00Z',total:8,reserve:6,rotation:2,quality:'PARTIAL_LOCATION_COUNT'}},
];

test('Gestão de Insumos: consulta, proveniência do saldo, permissões e ferramentas responsivas',{timeout:90000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'catalog-audit-fixture',configureServer(server){
  server.middlewares.use(path,async(_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(path,fixture));}catch(error){next(error);}});
 }}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});const base=new URL(vite.resolvedUrls.local[0]);
  for(const [width,role] of [[320,'admin'],[390,'manager'],[768,'admin'],[1280,'admin'],[1360,'cook']]){
   const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(8000);
   let reads=0;const writes=[];
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==base.origin)return r.abort();
    if(!u.pathname.startsWith('/api/'))return r.continue();
    const a=r.request().postDataJSON()?.action;
    if(a==='list')reads++;else if(a&&['update','create'].includes(a))writes.push(a);
    return r.fulfill({json:{products,items:[]}});
   });
   await page.goto(new URL(path+'?role='+role,base).href);
   const heading=page.getByRole('heading',{name:'Produtos vinculados à unidade',exact:true});
   await heading.waitFor();
   const row=name=>page.getByRole('row').filter({has:page.getByRole('rowheader',{name:new RegExp(name)})});
   assert.match(await row('Nhoque').innerText(),/Sem contagem física\s+Saldo legado: 34 un/);
   assert.match(await row('Arroz').innerText(),/24 kg\s+Último saldo registrado · Reserva 18 kg · Giro 6 kg/);
   assert.match(await row('tilápia').innerText(),/Abaixo do mínimo/);
   assert.doesNotMatch(await row('muçarela').innerText(),/Abaixo do mínimo/);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'largura '+width);
   if(width<=390)assert.equal(await row('tilápia').evaluate(r=>{
    const balance=r.querySelector('.cat-item-balance'),edit=r.querySelector('.cat-item-edit button');
    return !edit||balance.getBoundingClientRect().bottom<=edit.getBoundingClientRect().top;
   }),true,'saldo e ação não se sobrepõem no celular');
   const before=reads;await page.getByRole('button',{name:'Atualizar',exact:true}).click();
   await page.getByRole('button',{name:'Atualizar',exact:true}).waitFor();
   assert.ok(reads>before,'atualizar não reutiliza cache');
   if(process.env.CATALOG_AUDIT_QA_DIR&&[390,1280].includes(width))await page.screenshot({path:process.env.CATALOG_AUDIT_QA_DIR+'/catalog-'+width+'.png',fullPage:true});
   await page.getByRole('searchbox',{name:'Buscar insumo'}).fill('congelados');
   assert.equal(await row('Arroz').count(),0);assert.equal(await row('Nhoque').count(),1);
   await page.getByRole('searchbox',{name:'Buscar insumo'}).clear();
   await page.getByRole('button',{name:'Filtros',exact:true}).click();
   await page.getByRole('button',{name:'Sem contagem',exact:true}).click();
   assert.equal(await row('Arroz').count(),0);assert.equal(await row('Nhoque').count(),1);
   await page.getByRole('button',{name:'Todas as contagens',exact:true}).click();
   if(role==='cook'){
    assert.equal(await page.getByRole('button',{name:'Editar Arroz',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Adicionar produtos',exact:true}).count(),0);
   }else{
    await page.getByRole('button',{name:'Editar Arroz',exact:true}).click();
    const edit=page.getByRole('heading',{name:'Editar insumo',exact:true});
    await edit.waitFor();assert.equal(await edit.evaluate(el=>el===document.activeElement),true);
    await page.getByRole('button',{name:'Cancelar',exact:true}).click();
    assert.equal(await edit.count(),0);
    await page.getByRole('button',{name:/^Embalagens/}).click();
    await page.getByRole('heading',{name:'Embalagens e contagem',exact:true}).waitFor();
    assert.equal(await heading.count(),0);
    await page.getByRole('button',{name:/Voltar aos produtos/}).click();
    await heading.waitFor();
    assert.equal(await page.getByRole('button',{name:/^Revisão avançada/}).count(),role==='admin'?1:0);
   }
   assert.deepEqual(writes,[]);await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
