import test from 'node:test';
import assert from 'node:assert/strict';
import {planKitchenMovement} from '../server/production/origin-plan.js';
import {productionDeadline,productionTaskDayLabel,productionTaskState,retainRunForQueue} from '../server/production/rolling.js';

test('48 hours is elapsed time, not the number of calendar days',()=>{
 const createdAt='2026-12-07T23:30:00-03:00',t={createdAt,status:'pending'};
 const end=Date.parse('2026-12-09T23:30:00-03:00');
 assert.equal(productionDeadline(t),end);assert.equal(productionTaskState(t,end-1),'pending');assert.equal(productionTaskState(t,end),'overdue');
 assert.equal(productionTaskState({...t,status:'completed'},end),'completed');
 assert.ok(retainRunForQueue({at:createdAt},end-1));assert.ok(!retainRunForQueue({at:createdAt,taskId:'task'},end-1));
});
test('yesterday is the unit business date for both imported and 48-hour tasks',()=>{
 const now=new Date('2026-12-09T04:00:00Z');
 assert.equal(productionTaskDayLabel({day:'2026-12-08'},now),'Planejada ontem');
 assert.equal(productionTaskDayLabel({createdAt:'2026-12-09T02:59:00Z'},now),'Planejada ontem');
 assert.equal(productionTaskDayLabel({createdAt:'2026-12-09T03:00:00Z'},now),'');
 assert.equal(productionTaskDayLabel({day:'2026-12-07'},now),'');
});
test('an exact lot is consumed from its confirmed area; all outputs move atomically',()=>{
 const b={unit:'kg',reserve:4,rotation:2,total:6},stock=new Map([
  ['a',{unit:'kg',tracked:true,name:'Peixe',balance:b,lots:[{id:'l1',unit:'kg',lot:'L1',reserva:4,giro:0,expiryDate:'2099-12-31'},{id:'l2',unit:'kg',lot:'L2',reserva:0,giro:2,expiryDate:'2099-12-31'}]}],
  ['b',{unit:'un',name:'Filé'}],['c',{unit:'kg',name:'Isca'}]
 ]);
 const request={stock,today:'2026-12-08',items:[{productId:'a',quantity:2,kind:'stock',area:'giro',lotId:'l2'}],outputs:[{productId:'b',quantity:10},{productId:'c',quantity:.8}]};
 const plan=planKitchenMovement(request);
 assert.equal(plan.ok,true);assert.equal(plan.balances[0].b.total,4);assert.equal(plan.origins[0].lots[0].lot,'L2');
 assert.equal(b.total,6);assert.equal(stock.get('a').lots[1].giro,2);
 assert.equal(planKitchenMovement({...request,items:[{...request.items[0],lotId:'l1'}]}).ok,false);
 assert.equal(planKitchenMovement({...request,items:[{...request.items[0],kind:'receipt',receipt:{status:'pending'}}]}).ok,false);
});
