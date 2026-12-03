import test from 'node:test';
import assert from 'node:assert/strict';
import {localStock,summarizeLocalBalance} from '../server/ai/local-stock.js';

const member={unitId:'barigui'};
const product=(name,other={})=>({name,unit:'kg',status:'active',operationalCatalogVersion:'56-v1',...other});
const data=(products,balances,profiles={},definitions={})=>{
 const calls=[];
 const query=path=>({
  collection:p=>query(path+'/'+p),
  doc:p=>query(path+'/'+p),
  limit:n=>({get:async()=>{
   calls.push([path,n]);
   assert.equal(path,'units/barigui/products');
   const docs=Object.entries(products).slice(0,n).map(([id,p])=>({id,data:()=>p}));
   return {docs,size:docs.length};
  }}),
  get:async()=>{
   calls.push([path]);
   const [prefix,id]=[path.slice(0,path.lastIndexOf('/')),path.split('/').at(-1)];
   const bucket={'units/barigui/physicalBalances':balances,'units/barigui/operationalProfiles':profiles,productCatalog:definitions}[prefix];
   assert.ok(bucket,prefix);
   return {data:()=>bucket[id]};
  }
 });
 return {db:{collection:p=>query(p)},calls};
};

test('consulta arroz por nome e sinônimo com valores por área do painel mesmo além do 60º item',async()=>{
 const items=Object.fromEntries(Array.from({length:70},(_,i)=>['p'+i,product('Produto '+i)]));
 items.arroz=product('ARROZ',{aliases:['Arroz comum']});
 const {db,calls}=data(items,{arroz:{unit:'kg',reserve:30,rotation:10,total:40,quality:'PHYSICAL_COUNT'}});
 const {card}=await localStock(db,member,'Qual é o saldo atual de arroz COMÚM na minha unidade? Separe Reserva e Giro.');
 assert.deepEqual(card,{type:'stock',title:'ARROZ',unit:'kg',total:40,reserve:30,rotation:10,source:'Último saldo registrado'});
 assert.deepEqual(calls,[['units/barigui/products',201],['units/barigui/physicalBalances/arroz'],['units/barigui/operationalProfiles/arroz']]);
});

test('distingue quantidade ausente, zero real, incompatibilidade e placeholders da contagem parcial',()=>{
 const p=product('Feijão');
 assert.deepEqual(summarizeLocalBalance(p,{unit:'kg',reserve:0,total:0}),{unit:'kg',reserve:0,rotation:null,total:0,source:'Último saldo registrado'});
 assert.deepEqual(summarizeLocalBalance(p,{unit:'kg',reserve:0,rotation:0,total:0,quality:'NOT_COUNTED'}),{unit:'kg',reserve:null,rotation:null,total:null,source:'Saldo não confirmado'});
 assert.deepEqual(summarizeLocalBalance(p,{unit:'kg',reserve:0,rotation:0,total:0,quality:'PARTIAL_LOCATION_COUNT',countSessions:{reserva:'contagem'}}),{unit:'kg',reserve:0,rotation:null,total:null,source:'Conferência parcial'});
 assert.equal(summarizeLocalBalance(p,{unit:'un',reserve:30,rotation:10,total:40}).total,null);
 assert.equal(summarizeLocalBalance(p,{unit:'kg',reserve:30,rotation:10,total:45}).total,null);
 assert.equal(summarizeLocalBalance(p,{unit:'kg',reserve:30,rotation:10,total:40,quality:'ESTIMATED_BY_MOVEMENTS'}).source,'Saldo calculado por movimentos');
});

test('seleciona o nome mais específico sem confundir arroz com arroz integral; ambiguidade pede escolha',async()=>{
 const {db,calls}=data({arroz:product('Arroz'),integral:product('Arroz integral'),feijao:product('Feijão')},{});
 assert.equal((await localStock(db,member,'Quanto tem de arroz integral na Reserva e no Giro?')).card.title,'Arroz integral');
 const r=await localStock(db,member,'Qual o saldo de arroz e feijão no estoque?');
 assert.match(r.answer,/mais de um.*Arroz.*Feijão/);
 assert.equal(r.card,null);
 assert.equal(calls.filter(([path])=>path.includes('/physicalBalances/')).length,1);
});

test('não inventa produto inexistente nem aceita substituição por parte do nome',async()=>{
 const {db,calls}=data({arroz:product('Arroz'),trigo:product('Trigo',{status:'inactive'})},{});
 assert.match((await localStock(db,member,'Existe um item chamado Arroz Lunar QA 87321 no estoque da minha unidade?')).answer,/Não encontrei/);
 assert.match((await localStock(db,member,'Tem Arroz Lunar no estoque?')).answer,/Não encontrei/);
 assert.match((await localStock(db,member,'Qual é o saldo de trigo?')).answer,/Não encontrei/);
 assert.ok(calls.every(([path])=>path.endsWith('/products')));
});

test('continuação consulta novamente o último insumo explícito, nunca ecoa valor do histórico',async()=>{
 const {db}=data({arroz:product('Arroz')},{arroz:{unit:'kg',reserve:30,rotation:10,total:40}});
 const question='E desse mesmo produto, qual é só o saldo do Giro?';
 const previousMessages=[{role:'user',text:'Qual é o saldo de arroz?'},{role:'assistant',text:'Arroz tem 99 kg no giro.'}];
 assert.equal((await localStock(db,member,question,{previousMessages})).card.rotation,10);
 assert.equal((await localStock(db,member,'E nesse produto, qual é o saldo da Reserva?',{previousMessages})).card.reserve,30);
 assert.equal((await localStock(db,member,question)).card,null);
 assert.equal((await localStock(db,member,question,{previousMessages:[{role:'user',text:'Quem tem treinamento de arroz?'}]})).card,null);
});

test('marca catálogo truncado como inconclusivo e não consulta saldo',async()=>{
 const items=Object.fromEntries(Array.from({length:201},(_,i)=>['p'+i,product('Produto '+i)]));
 const {db,calls}=data(items,{});
 const r=await localStock(db,member,'Qual é o saldo de arroz?');
 assert.match(r.answer,/catálogo é maior/);
 assert.equal(r.card,null);
 assert.equal(calls.length,1);
});
