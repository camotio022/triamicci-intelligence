import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const route='/__external_registry_fixture';
const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import ExternalCoverageRegistry from '/src/ExternalCoverageRegistry.jsx';
import '/src/coverage.css';
const db=[];
const request=async (action,body={})=>{
 if(action==='externalList')return {professionals:structuredClone(db)};
 if(action==='externalCreate'){
  const row={uid:'ext_qa',...body.professional};
  db.push(row);return {professional:row,message:'Cadastrado.'};
 }
 if(action==='externalUpdate'){
  const row=db.find(p=>p.uid===body.id);Object.assign(row,body.changes);return {professional:row,message:'Atualizado.'};
 }
 throw Error('Unexpected action');
};
createRoot(document.querySelector('#root')).render(React.createElement(ExternalCoverageRegistry,{request,run:async fn=>fn(),busy:false}));
</script></html>`;

test('cadastro externo cria e inativa profissional no celular e notebook',{timeout:45000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'external-registry-fixture',configureServer(server){
  server.middlewares.use(route,async(_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}catch(error){next(error)}});
 }}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  for(const width of [320,1280]){
   const page=await browser.newPage({viewport:{width,height:850}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(4000);
   await page.goto(new URL(route,vite.resolvedUrls.local[0]).href);
   await page.getByText('Nenhum profissional externo cadastrado.').waitFor();
   await page.getByRole('button',{name:'Cadastrar externo'}).click();
   await page.getByLabel('Nome',{exact:true}).fill('Reforço de teste');
   await page.getByLabel('Cargo',{exact:true}).fill('Cozinheiro');
   await page.getByLabel('Chapa',{exact:true}).check();
   await page.getByLabel('Certificação de Chapa',{exact:true}).check();
   await page.getByRole('button',{name:'Adicionar dia'}).click();
   await page.getByLabel('Dia da faixa 1',{exact:true}).selectOption('qua');
   await page.getByLabel('Disponível até',{exact:true}).fill('17:24');
   await page.getByLabel('Início da pausa',{exact:true}).fill('14:00');
   await page.getByLabel('Fim da pausa',{exact:true}).fill('15:00');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`Editor excede largura ${width}`);
   await page.getByRole('button',{name:'Salvar profissional externo'}).click();
   await page.getByText('Cozinheiro · Cozinha · Ativo',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Editar Reforço de teste'}).click();
   assert.equal(await page.getByLabel('Certificação de Chapa',{exact:true}).isChecked(),true);
   assert.equal(await page.getByLabel('Disponível até',{exact:true}).inputValue(),'17:24');
   await page.getByLabel('Situação',{exact:true}).selectOption('inactive');
   await page.getByRole('button',{name:'Salvar profissional externo'}).click();
   await page.getByText('Cozinheiro · Cozinha · Inativo',{exact:true}).waitFor();
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
