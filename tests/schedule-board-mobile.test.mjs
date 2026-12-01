import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1">
<div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import RosterBoard from '/src/RosterBoard.jsx';
import {fiveTwoWeeks,reconcileFiveTwo,shiftScheduleDate} from '/server/schedules/five-two.js';
const period='2026-12', members=[{uid:'a',name:'Colaborador fictício',status:'active'}];
const weeks=fiveTwoWeeks(period);
const dates=weeks.flatMap(week=>Array.from({length:7},(_,index)=>shiftScheduleDate(week,index)));
const plans=[{period:'2026-11',status:'published',entries:[{uid:'a',date:'2026-11-30',type:'work'}]}];
const reconcile=roster=>reconcileFiveTwo({period,roster,members,plans,dates});
function App(){
 const [roster,updateRoster]=React.useState({weekly:Object.fromEntries(weeks.map(week=>[week,{a:2}])),
  sundayPolicy:'replacement',sundayFixed:{a:1},sundays:{a:'2026-12-13'}});
 return React.createElement(RosterBoard,{period,currentMonth:period,members,roster,updateRoster,reconcile,
  entries:reconcile(roster).entries,editable:true,requirements:[],lockedWeeks:['2026-11-30']});
}
createRoot(document.getElementById('root')).render(React.createElement(App));
</script></html>`;

test('o quadro preserva a virada oficial e recalcula sete dias em sessões mobile e desktop',{timeout:45000},async()=>{
 const route='/__schedule_board_fixture';
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{
  name:'schedule-board-fixture',
  configureServer(server){
   server.middlewares.use(route,async (_req,res,next)=>{
    try{
     res.setHeader('Content-Type','text/html');
     res.end(await server.transformIndexHtml(route,fixture));
    }catch(error){next(error);}
   });
  }
 }]});
 let browser;
 try{
  await vite.listen();
  browser=await chromium.launch({headless:true});
  for(const width of [360,1440]){
   const mobile=width===360;
   const page=await browser.newPage({viewport:{width,height:850},isMobile:mobile,hasTouch:mobile});
   await page.goto(new URL(route,vite.resolvedUrls.local[0]).href);
   const card=page.locator('[data-drop-sunday="2026-12-06"]');
   await page.locator('.team [data-person="a"]:visible').click();
   await card.getByRole('button',{name:'Colocar Colaborador fictício'}).click();
   await page.getByText('Esta mudança conflita com uma semana publicada na virada do mês.').waitFor();
   await page.getByLabel('Folga fixa na semana do domingo').selectOption('2');
   await card.getByRole('button',{name:'Colocar Colaborador fictício'}).click();
   const week=page.getByRole('region',{name:'Prévia semanal individual'});
   await week.getByText('5 trabalho · 2 folga').first().waitFor();
   assert.equal(await week.locator('.roster-mini-day:visible').count(),mobile?7:35);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await page.close();
  }
 }finally{
  await browser?.close();
  await vite.close();
 }
});
