import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogReferenceLoader,mergeCatalogReference} from '../src/catalog-reference-cache.js';
import {changesSince} from '../server/catalog/reference.js';
const id=n=>String(n).padStart(40,'0');
const rev=n=>String(n).padStart(8,'0')+'-0000-4000-8000-000000000000';
const p=(n,name='Produto '+n)=>({id:id(n),name,unit:'kg',physicalBalance:{total:99},quantity:42,profile:{controlMode:'quantitative',countUnit:'kg',updatedBy:'private',trackingNote:'private'}});
const as=(unit,role,fields)=>({protocol:1,unitId:unit,role,cursor:'initial',centralCursor:'initial',...fields});

test('reference cache persists allowlisted catalog only; reload checks latest cursor on server',async()=>{
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},requests=[];
 let identity='u:test:cook:active',server=as('test','cook',{products:[p(1),p(2)]});
 const args={read:async q=>{requests.push(q);return server;},legacy:()=>({products:[]}),scope:()=>identity,storage};
 const a=createCatalogReferenceLoader(args);assert.equal((await a()).products.length,2);
 const serialized=[...map.values()][0];assert.ok(!/physicalBalance|quantity"|updatedBy|trackingNote|private/.test(serialized));
 server=as('test','cook',{unchanged:true});
 const b=createCatalogReferenceLoader(args);assert.equal((await b()).products.length,2);
 assert.deepEqual(requests,[{},{since:'initial',centralSince:'initial'}]);
 server=as('test','cook',{delta:true,cursor:rev(1),products:[p(1,'Novo nome')],removed:[id(2)]});
 assert.deepEqual((await b()).products.map(x=>x.name),['Novo nome']);
 identity='u:other:cook:active';server=as('other','cook',{products:[p(3)]});
 assert.deepEqual((await b()).products.map(x=>x.id),[id(3)]);
 assert.deepEqual(requests.at(-1),{});
 identity='u:test:manager:active';server=as('test','cook',{products:[p(1)]});
 await assert.rejects(b,/outra sessão/);
 identity='u2:test:cook:active';server=as('test','cook',{products:[p(8)]});
 assert.deepEqual((await b()).products.map(x=>x.id),[id(8)]);
 assert.deepEqual(requests.at(-1),{});
 const offline=createCatalogReferenceLoader({...args,read:async()=>{throw Error('offline');}});
 await assert.rejects(offline,/offline/,'even an existing persisted reference does not bypass an unverified session');
});

test('late response from prior tenant never overwrites the current scope',async()=>{
 let identity='u:test:cook:active',resolve;
 const storage={getItem:()=>null,setItem:()=>assert.fail('stale write')};
 const loading=createCatalogReferenceLoader({scope:()=>identity,storage,legacy:()=>null,read:()=>new Promise(r=>{resolve=r})})();
 identity='u:other:cook:active';resolve(as('test','cook',{products:[p(1)]}));
 await assert.rejects(loading,/mudou/);
});
test('catalog journal refuses gaps and coalesces repeated IDs',()=>{
 const history=[{from:'initial',to:rev(1),ids:[id(1)]},{from:rev(1),to:rev(2),ids:[id(1),id(2)]}];
 assert.deepEqual(changesSince({revision:rev(2),history},'initial'),[id(1),id(2)]);
 assert.deepEqual(changesSince({revision:rev(2),history},rev(1)),[id(1),id(2)]);
 assert.deepEqual(changesSince({revision:rev(2),history},rev(2)),[]);
 assert.equal(changesSince({revision:rev(2),history:history.slice(1)},'initial'),null);
 assert.equal(changesSince({revision:rev(2),history:[history[0],{...history[1],from:rev(3)}]},'initial'),null);
 const initial=mergeCatalogReference(null,as('test','cook',{products:[p(1)]}));
 assert.equal(mergeCatalogReference(initial,as('test','cook',{cursor:rev(1),centralCursor:rev(2),delta:true,removed:[],products:[p(2)]})),null);
});
