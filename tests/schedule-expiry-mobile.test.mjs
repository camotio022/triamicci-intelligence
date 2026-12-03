import assert from 'node:assert/strict';
import test from 'node:test';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';

const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import {FeedbackProvider} from '/src/FeedbackProvider.jsx';
import TeamMural from '/src/TeamMural.jsx';
import TeamToday from '/src/TeamTodayV31.jsx';
import SchedulePlanner from '/src/SchedulePlanner.jsx';
import '/src/styles.css';
const membership={unitId:'test-expiry',role:'admin'};
const h=React.createElement;
function App(){
 const [screen,setScreen]=React.useState('mural');
 return h(FeedbackProvider,{},h('nav',{'aria-label':'Telas do teste'},
  ...[['mural','Mural'],['team','Equipe'],['planner','Gestão']].map(([key,title])=>h('button',{key,onClick:()=>setScreen(key)},title))),
  screen==='mural'?h(TeamMural,{membership}):screen==='team'?h(TeamToday,{unitId:membership.unitId}):h(SchedulePlanner,{membership}));
}
createRoot(document.getElementById('root')).render(h(App));
</script></html>`;
const mocks={
 '/src/firebase.js':`export const sessionAuth={currentUser:null};export const db=null;`,
 '/src/useUnitLive.js':`import {useEffect,useRef} from 'react';
 export function useUnitLive(id,refresh){
  const latest=useRef(refresh);latest.current=refresh;
  useEffect(()=>{latest.current(true);},[id]);
  return {status:'live'};
 }`,
 '/src/api-client.js':`export const requestJson=async (url,body)=>{const r=await fetch('/__schedule_expiry_api',{method:'POST',body:JSON.stringify({url,...body})});return r.json();};`,
};
const makeSchedule=(period,date,name)=>({id:period,status:'published',period,title:'Escala '+period,revision:1,
 entries:[{uid:'person-'+period,date,type:'work',name}],
 dailyProgramme:[{uid:'person-'+period,date,name,start:'08:00',end:'16:20',shift:'manha',sector:'cozinha'}]});
const november=makeSchedule('2026-11','2026-11-30','Pessoa de novembro');
const december=makeSchedule('2026-12','2026-12-01','Pessoa de dezembro');
const january=makeSchedule('2027-01','2027-01-01','Pessoa de janeiro');

test('Mural e Equipe expiram o mês em São Paulo sem retirar a consulta histórica',{timeout:45000},async()=>{
 const route='/__schedule_expiry_ui';
 const vite=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{name:'isolated-schedule-expiry-fixture',enforce:'pre',
  load(id){const marker=id.lastIndexOf('/src/');return marker<0?undefined:mocks[id.slice(marker)];},
  configureServer(server){server.middlewares.use(route,async(_req,res,next)=>{try{
   res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));
  }catch(e){next(e);}});}
 }]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:920},timezoneId:'Pacific/Auckland'});
   const errors=[],actions=[];
   page.on('pageerror',error=>errors.push(error.message));
   let unitDay='2026-11-30';
   const schedules=width===390?[november,january]:[november,december,january];
   await page.route('**/__schedule_expiry_api',async request=>{
    const {module,action}=request.request().postDataJSON();
    actions.push({module,action,unitDay});
    const reply=module==='schedules'&&action==='list'?{schedules}:action==='teamToday'?{day:unitDay,presence:[]}
     :{items:[],requests:[],requirements:[],operationalPolicy:{},registry:[],members:[]};
    await request.fulfill({json:reply});
   });
   await page.clock.install({time:new Date('2026-12-01T02:59:00Z')});
   await page.goto(new URL(route,vite.resolvedUrls.local[0]).href);
   const nav=page.getByRole('navigation',{name:'Telas do teste'});
   const mural=page.getByRole('region',{name:'Mural da equipe'});
   const muralToday=mural.locator('#mural-v5-team');
   await muralToday.getByText('Pessoa de novembro',{exact:true}).waitFor();
   await mural.getByRole('button',{name:'Escala mensal',exact:true}).click();
   const monthly=mural.getByRole('region',{name:'Escala mensal',exact:true});
   await monthly.getByRole('button',{name:/novembro de 2026.*Mês atual/}).waitFor();
   await monthly.getByText('Administrar publicação',{exact:true}).click();
   await monthly.getByRole('button',{name:'Retirar do Mural'}).waitFor();
   assert.equal(await monthly.getByText(/Escalas encerradas/).count(),0);

   // This is a PWA already open at rollover, not a new visit.
   unitDay='2026-12-01';
   await page.clock.fastForward(120_000);
   await monthly.getByText('Escalas encerradas · 1',{exact:true}).waitFor();
   assert.equal(await monthly.getByRole('button',{name:/novembro de 2026.*Mês atual/}).count(),0);
   await monthly.getByText('Escalas encerradas · 1',{exact:true}).click();
   const history=monthly.getByRole('group',{name:'Histórico de escalas do Mural'});
   await history.getByRole('button',{name:/novembro de 2026.*Encerrada/}).click();
   const historicRoster=history.getByLabel('Folgas oficiais 2026-11');
   assert.equal(await historicRoster.getByText(/novembro de 2026 · Encerrada/).count(),1);
   await historicRoster.getByText('Ver lançamentos completos',{exact:true}).click();
   await historicRoster.getByText('Pessoa de novembro',{exact:true}).waitFor();
   assert.equal(await history.getByRole('button',{name:'Retirar do Mural'}).count(),0);
   if(width===390)await monthly.getByText('Sem escala oficial para este mês.',{exact:true}).waitFor();
   else await monthly.getByRole('button',{name:/dezembro de 2026.*Mês atual/}).waitFor();
   await mural.getByRole('button',{name:'Hoje',exact:true}).click();
   if(width===390)await muralToday.getByText('Sem escala oficial para este mês',{exact:true}).waitFor();
   else await muralToday.getByText('Pessoa de dezembro',{exact:true}).waitFor();
   assert.equal(await muralToday.getByText('Pessoa de novembro',{exact:true}).count(),0);

   await nav.getByRole('button',{name:'Equipe'}).click();
   const team=page.getByRole('region',{name:'Equipe de hoje',exact:true});
   if(width===390)await team.getByText('Sem escala oficial publicada para este mês.',{exact:true}).waitFor();
   else await team.getByText('Pessoa de dezembro',{exact:true}).waitFor();
   assert.equal(await team.getByText('Pessoa de novembro',{exact:true}).count(),0);

   await nav.getByRole('button',{name:'Gestão'}).click();
   await page.getByText('Planejar e gerenciar escalas',{exact:true}).click();
   await page.getByText(/^Histórico de escalas/).click();
   const row=page.locator('.ti-schedule-list-item').filter({hasText:'Escala 2026-11'});
   await row.getByText(/Escala 2026-11.*Encerrada/).waitFor();
   assert.equal(await row.getByRole('button',{name:/Retirar|Lixeira/i}).count(),0);
   await row.getByText('Consultar escala encerrada',{exact:true}).click();
   await row.getByText('Ver lançamentos completos',{exact:true}).click();
   await row.getByText('Pessoa de novembro',{exact:true}).waitFor();
   await row.getByText('Administrar registro histórico',{exact:true}).click();
   await row.getByRole('button',{name:'Retirar publicação histórica'}).waitFor();
   assert.ok(actions.some(a=>a.action==='teamToday'&&a.unitDay==='2026-12-01'));
   assert.ok(!actions.some(a=>['withdrawPublication','scheduleArchive','saveDraft'].includes(a.action)));
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
