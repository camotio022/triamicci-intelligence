import test from 'node:test';
import assert from 'node:assert/strict';
import {createApiFetch} from '../src/api-fetch.js';
const request=(action,actor='Bearer person')=>['/api/operations/stock',{method:'POST',headers:{Authorization:actor,'Content-Type':'application/json'},body:JSON.stringify({action})}];
test('expensive stock reads reuse successful responses for a short interval',async()=>{
 let clock=1000,hits=0;const api=createApiFetch(async()=>new Response(JSON.stringify({seq:++hits}),{status:200}),{now:()=>clock,cacheMs:12000});
 assert.equal((await (await api(...request('storageList'))).json()).seq,1);
 assert.equal((await (await api(...request('storageList'))).json()).seq,1);
 assert.equal((await (await api(...request('v3Dashboard'))).json()).seq,2);
 assert.equal((await (await api(...request('v3Dashboard'))).json()).seq,2);
 assert.equal(hits,2);clock+=12001;
 assert.equal((await (await api(...request('storageList'))).json()).seq,3);
});
test('stock mutation invalidates stale cache',async()=>{
 let hits=0;const api=createApiFetch(async()=>new Response(JSON.stringify({seq:++hits})),{cacheMs:30000});
 await api(...request('storageList'));await api(...request('storageList'));assert.equal(hits,1);
 await api(...request('storageCount'));assert.equal(hits,2);
 assert.equal((await (await api(...request('storageList'))).json()).seq,3);
});
test('Firestore quota cooldown covers all new storage reads',async()=>{
 let clock=1000,hits=0;const api=createApiFetch(async()=>{hits++;return new Response(JSON.stringify(hits===1?{code:'DATA_QUOTA_EXHAUSTED'}:{ok:true}),{status:hits===1?503:200})},{now:()=>clock,cooldownMs:60000});
 assert.equal((await api(...request('storageList'))).status,503);
 const stopped=await api(...request('storageHistory'));
 assert.equal(stopped.status,503);assert.equal((await stopped.json()).code,'DATA_QUOTA_EXHAUSTED');
 assert.equal(hits,1);clock+=60001;
 assert.equal((await api(...request('storageHistory'))).status,200);assert.equal(hits,2);
});
test('503 on mutation protects subsequent reads',async()=>{
 let hits=0;const api=createApiFetch(async()=>{hits++;return new Response(JSON.stringify({code:'DATA_QUOTA_EXHAUSTED'}),{status:503})});
 assert.equal((await api(...request('storageCount'))).status,503);
 assert.equal((await api(...request('storageList'))).status,503);assert.equal(hits,1);
});
test('memory cache is isolated by bearer authorization and can be invalidated',async()=>{
 let hits=0;const api=createApiFetch(async()=>new Response(JSON.stringify({seq:++hits})));
 await api(...request('v3Alerts','Bearer a'));await api(...request('v3Alerts','Bearer b'));
 await api(...request('v3Alerts','Bearer a'));assert.equal(hits,2);
 api.clearCache();await api(...request('v3Alerts','Bearer a'));assert.equal(hits,3);
});

test('in-flight reads started before a mutation cannot repopulate cache',async()=>{
 let release;let hits=0;
 const api=createApiFetch(async(_url,init)=>{
  hits++;
  if(JSON.parse(init.body).action==='storageList'&&hits===1){
   await new Promise(resolve=>{release=resolve});
  }
  return new Response(JSON.stringify({seq:hits}),{status:200});
 },{cacheMs:30000});
 const old=api(...request('storageList'));
 await Promise.resolve();
 await api(...request('storageCount'));
 release();
 await old;
 const fresh=await api(...request('storageList'));
 assert.equal(fresh.status,200);
 assert.equal(hits,3);
});


test('list and dayList reuse short-lived reads but remain scoped by URL, payload and actor',async()=>{
 let hits=0,clock=1000;
 const api=createApiFetch(async()=>new Response(JSON.stringify({seq:++hits}),{status:200}),{now:()=>clock,cacheMs:12000});
 const req=(url,action,actor='Bearer a',more={})=>[url,{method:'POST',headers:{Authorization:actor},body:JSON.stringify({action,...more})}];
 const prod=req('/api/products/manage','list');
 const recipes=req('/api/production/manage','list');
 assert.equal((await (await api(...prod)).json()).seq,1);
 assert.equal((await (await api(...prod)).json()).seq,1);
 assert.equal((await (await api(...recipes)).json()).seq,2);
 assert.equal((await (await api(...recipes)).json()).seq,2);
 assert.equal((await (await api(...req('/api/products/manage','list','Bearer b'))).json()).seq,3);
 assert.equal((await (await api(...req('/api/production/manage','dayList'))).json()).seq,4);
 assert.equal((await (await api(...req('/api/production/manage','dayList'))).json()).seq,4);
 assert.equal((await (await api(...req('/api/products/manage','list','Bearer a',{preview:true}))).json()).seq,5);
 assert.equal(hits,5);
 clock+=12001;
 assert.equal((await (await api(...prod)).json()).seq,6);
});

test('notification cache is invalidated immediately after a successful mutation',async()=>{
 let hits=0;
 const api=createApiFetch(async()=>new Response(JSON.stringify({seq:++hits}),{status:200}),{cacheMs:12000});
 const req=action=>['/api/members/manage',{method:'POST',headers:{Authorization:'Bearer a'},body:JSON.stringify({action})}];
 await api(...req('notifications'));
 await api(...req('notifications'));
 assert.equal(hits,1);
 await api(...req('notificationRead'));
 assert.equal(hits,2);
 assert.equal((await (await api(...req('notifications'))).json()).seq,3);
});

test('inventory and current mural reuse only verified same-day data on live connection',async()=>{
 let clock=Date.parse('2026-12-04T23:56:00-03:00'),hits=0,day='2026-12-04',state='clear',unit='shop',domain={stock:'1',catalog:'1',team:'1',schedules:'1',coverage:'1',production:'1'};
 const api=createApiFetch(async(_url)=>new Response(JSON.stringify({seq:++hits,day,complete:true,products:[{state}]})),{now:()=>clock,scope:()=>`user:${unit}:manager:active`});
 const stock=(options={})=>api('/api/operations/stock',{method:'POST',headers:{Authorization:'Bearer fixture'},body:JSON.stringify({action:'todayCounts',...options})});
 const schedule=(extra={})=>api('/api/members/manage',{method:'POST',headers:{Authorization:'Bearer fixture'},body:JSON.stringify({action:'list',module:'schedules',muralView:'month',period:'2026-12',...extra})});
 const live=(connected=true)=>api.observeLive('user:'+unit,{connected,data:{protocolVersion:2,domains:{...domain}}});
 const seq=async promise=>(await (await promise).json()).seq;
 assert.equal(await seq(stock()),1);assert.equal(await seq(stock()),2,'no successful cache without confirmed listener');
 assert.equal(await seq(schedule()),3);assert.equal(await seq(schedule()),4);
 live();assert.equal(await seq(stock()),5);assert.equal(await seq(schedule()),6);
 clock+=60000; domain.production='2';live();
 assert.equal(await seq(stock()),5);assert.equal(await seq(schedule()),6,'an unrelated event preserves both');
 assert.equal(await seq(stock({before:'cursor'})),7);assert.equal(await seq(stock({before:'cursor'})),8,'cursor pages are not cached');
 domain.stock='2';live();state='unavailable';
 assert.equal(await seq(stock()),9);assert.equal(await seq(stock()),10,'incomplete item is never retained');
 assert.equal(await seq(schedule()),6);
 state='clear';assert.equal(await seq(stock()),11);
 domain.coverage='2';live();assert.equal(await seq(schedule()),12);
 assert.equal(await seq(stock()),11,'a coverage change does not reread inventory');
 clock+=181000;day='2026-12-05';
 assert.equal(await seq(stock()),13,'a new date drops a still-valid time-based cache');
 assert.equal(await seq(schedule()),14);
 live(false);assert.equal(await seq(stock()),15);assert.equal(await seq(schedule()),16);
 unit='other';live();assert.equal(await seq(stock()),17);assert.equal(await seq(schedule()),18);
 clock+=300001;assert.equal(await seq(stock()),19,'finite cache even without a live event');
 assert.equal(await seq(schedule()),20);
});
