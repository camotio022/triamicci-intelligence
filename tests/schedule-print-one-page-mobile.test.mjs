import assert from 'node:assert/strict';
import test from 'node:test';
import {writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from './helpers/browser.mjs';
import {fiveTwoWeeks,fiveTwoEntries,fiveTwoSundays} from '../server/schedules/five-two.js';
import {buildSchedulePrint} from '../src/schedule-print-model.js';

const period='2026-12';
const day=period+'-10';
const names=('Alice Amanda Ana André Arthur Bárbara Beatriz Bianca Bruna Bruno Caio Camila Carlos Clara Daniel Daniela Diego Elisa Enzo Felipe Fernanda Gabriela Helena Hugo Iara Isabela Joana Júlia Laura Leandro Lucas Luana Marcos Marta Miguel Nina Otávio Rafael Rita Vitor').split(' ');
const team=names.map((name,i)=>({id:'qa'+i,uid:'qa'+i,name,status:'active',sector:'cozinha',jobTitle:'Cozinheiro',shift:i%2?'noite':'manha',fixedWeekday:i%4+1,sundayFixedWeekday:i%4+1}));
const sunday=fiveTwoSundays(period);
const roster={
 weekly:Object.fromEntries(fiveTwoWeeks(period).map(w=>[w,Object.fromEntries(team.map((p,i)=>[p.uid,i%5]))])),
 sundays:Object.fromEntries(team.map((p,i)=>[p.uid,sunday[i%4]])),
 sundayFixed:Object.fromEntries(team.map((p,i)=>[p.uid,i%4+2])),
 sundayPolicy:'replacement',
};
const entries=fiveTwoEntries({period,members:team,roster}).map(e=>({...e,name:team.find(p=>p.uid===e.uid).name}));
const frozen=entries.filter(e=>e.type==='work').map(e=>{const p=team.find(p=>p.uid===e.uid);return {...e,shift:p.shift,...(p.shift==='manha'?{start:'08:00',breakStart:'14:00',breakEnd:'15:00',end:'17:24'}:{start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'})};});
const official={id:'official-dec',period,title:'Escala de dezembro de 2026',unitId:'qa-unit',revision:4,status:'published',roster,entries,dailyProgramme:frozen};
const draft={...official,id:'draft-dec',title:'Revisão de dezembro',revision:1,status:'draft',dailyProgramme:[]};

test('o quadro usa a semana habitual, as jornadas congeladas e as folgas reais do domingo',()=>{
 const data=buildSchedulePrint({plan:official,members:team.map(p=>({...p,professional:{availability:[{day:'qui',start:'07:00',end:'16:00'}]}}))});
 assert.equal(data.size,40);
 assert.deepEqual(data.regular.map(day=>day.length),[8,16,16,16,16,8,0]);
 assert.deepEqual(data.groups.map(x=>[x.label,x.start,x.breakStart,x.breakEnd,x.end,x.people.length]),[['Manhã','08:00','14:00','15:00','17:24',20],['Noite','12:56','15:00','16:00','22:20',20]]);
 assert.ok(data.sundays.every(s=>s.people.length===10));
 assert.deepEqual(data.sundays[0].people.find(p=>p.name==='Alice').extra,['Ter 01/12']);
 assert.deepEqual(data.missingHours,[]);
 const legacy=buildSchedulePrint({plan:{...official,dailyProgramme:[]},members:team});
 assert.equal(legacy.groups.length,0);
 assert.equal(legacy.missingHours.length,40);
 const swapped={...roster,weekly:{...roster.weekly,[fiveTwoWeeks(period)[1]]:{...roster.weekly[fiveTwoWeeks(period)[1]],qa0:4}}};
 assert.ok(buildSchedulePrint({plan:{...official,roster:swapped}}).variableRest.some(x=>x.name==='Alice'));
});

const route='/__schedule-print';
const fixture=`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module">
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
const user={uid:'qa-print',displayName:'Gerência QA',terminalSessionId:'qa-print',getIdToken:async()=> 'qa-print'};
setTerminalUser(user);emitTerminalLive({connected:true,data:{}});
createRoot(document.getElementById('root')).render(React.createElement(FeedbackProvider,null,
 React.createElement(Workspace,{user,membership:{unitId:'qa-unit',unitName:'Barigui',role:'admin'},logout:()=>{}})));
</script></html>`;
test('na interface cada ação abre uma prévia, oficial por padrão e rascunho quando escolhido, com PDF A4 único para 40 pessoas',{timeout:50000},async()=>{
 const vite=await createServer({server:{host:'127.0.0.1',port:0},plugins:[{name:'schedule-print-fixture',configureServer(server){
  server.middlewares.use(route,async (_req,res,next)=>{try{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(route,fixture));}catch(error){next(error);}});
 }}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true});
  const base=new URL(vite.resolvedUrls.local[0]);
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(12000);
   const writes=[];
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==base.origin)return r.abort();
    if(!u.pathname.startsWith('/api/'))return r.continue();
    const a=r.request().postDataJSON()?.action;
    if(['saveDraft','submit','publish','approve'].includes(a))writes.push(a);
    return r.fulfill({json:({list:{schedules:[official,draft]},masterRegistryPreview:{activated:true,registry:team},leaveList:{requests:[]},dashboard:{plans:[official],requirements:[]},myProfile:{}})[a]||{}});
   });
   await page.addInitScript(()=>{window.print=()=>{document.body.dataset.printCalled='1';};});
   await page.clock.setFixedTime(new Date(day+'T15:00:00Z'));
   await page.goto(new URL(route+'?page=schedule-planning',base).href);
   await page.getByRole('button',{name:'Abrir planejamento da escala',exact:true}).click();
   await page.getByRole('button',{name:'Imprimir escala / PDF',exact:true}).click();
   const modal=page.getByRole('dialog',{name:'Prévia da escala para imprimir'});
   await modal.getByText('Barigui · Publicada · v4',{exact:true}).waitFor();
   assert.equal(await modal.getByRole('heading',{name:'Escala em quadros'}).isVisible(),true);
   assert.equal(await modal.locator('.tsp-shift li').count(),40);
   assert.equal(await modal.locator('.tsp-sunday li').count(),40);
   assert.equal(await modal.getByText('14:00 a 15:00',{exact:true}).isVisible(),true);
   await modal.getByRole('button',{name:'Imprimir / salvar PDF'}).click();
   assert.equal(await page.locator('body').getAttribute('data-print-called'),'1');
   // Chromium PDF export exercises the same print media rules as the dialog.
   await page.evaluate(()=>document.fonts.ready);
   await page.emulateMedia({media:'print'});
   const padding=await page.locator('.tsp-print-host .tsp-sheet').evaluate(el=>{
    const css=getComputedStyle(el);return [parseFloat(css.paddingLeft),parseFloat(css.paddingRight)];
   });
   assert.ok(padding.every(px=>px>=30), 'both printer-side safety margins are at least 8 mm');
   const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});
   await page.emulateMedia({media:null});
   assert.ok(pdf.length>10000,"the A4 page contains rendered content");
   assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1);
   const mediaBox=pdf.toString('latin1').match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
   assert.ok(mediaBox&&Math.abs(+mediaBox[1]-842)<3&&Math.abs(+mediaBox[2]-595)<3,mediaBox?.[0]);
   if(width===1280&&process.env.SCHEDULE_PRINT_QA_PDF)await writeFile(process.env.SCHEDULE_PRINT_QA_PDF,pdf);
   await modal.getByRole('button',{name:'Fechar prévia'}).click();
   await modal.waitFor({state:'hidden'});
   await page.getByRole('button',{name:'Escalas salvas',exact:true}).click();
   await page.getByRole('button',{name:/Revisão de dezembro.*Rascunho.*v1/}).click();
   await page.getByRole('button',{name:'Imprimir escala / PDF'}).click();
   await modal.getByText('RASCUNHO · NÃO É A ESCALA OFICIAL',{exact:true}).waitFor();
   assert.deepEqual(writes,[]);
   await page.close();
  }
 }finally{await browser?.close();await vite.close();}
});
