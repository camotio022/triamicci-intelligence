import {previousProductionDay} from '../server/production/daily-task.js';
import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {chromium} from './helpers/browser.mjs';
test('V4 actual screens render and interact at mobile and desktop widths',{timeout:180000},async t=>{
 let viewport=null,screenInProgress='bootstrap';
 const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4179','--strictPort'],{stdio:'pipe'});let browser;
 try{
  for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:4179/qa/v4-mobile.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,100));}
  browser=await chromium.launch({headless:true});
  const fixtureNow=new Date(); // Keep the app clock and the API fixtures on the same business day even across midnight.
  for(const width of [320,390,768,1280]){
   viewport=width;screenInProgress='bootstrap';
   const page=await browser.newPage({viewport:{width,height:width>720?1200:900}}),errors=[],counts=[],reads=[],finishes=[];let savedRoster, createdStaff, activeScreen, rejectRosterLoad=width===390;page.on('pageerror',e=>errors.push(e.message));await page.clock.setFixedTime(fixtureNow);
   await page.route('**/api/**',route=>{const b=route.request().postDataJSON()||{};reads.push({path:new URL(route.request().url()).pathname,action:b.action});const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(fixtureNow);const a='c'.repeat(40),out='d'.repeat(40);const product={id:a,name:'Frango grelhado',status:'active',unit:'un',physicalUnit:'un',physicalBalance:{reserve:50,rotation:0,total:50,unit:'un',at:fixtureNow.toISOString()}};
    const base={message:'Consulta de teste',shipments:[],people:[],accounts:[],claims:[],notifications:[],members:[],orders:[],signals:[],products:[product,{...product,id:out,name:'Parmegiana',physicalBalance:{reserve:0,rotation:0,total:0,unit:'un'}}],catalog:[],registry:[{id:'qa-user',accountUid:'qa-user',name:'Pessoa de teste',status:'active',sector:'cozinha',shift:'manha'}],schedules:[{id:'official',period:today.slice(0,7),status:'published',entries:[{uid:'qa-user',date:today,type:'work',name:'Pessoa de teste'}]}],presence:[],tasks:[{id:'abcdefghijklmnopqrst',recipeId:'parmegiana',recipeName:'Parmegiana de frango',day:previousProductionDay(today),plannedQuantity:30,status:'pending'}],recipes:[{id:'parmegiana',name:'Parmegiana de frango',yieldQuantity:1,outputProductId:out,version:1,lines:[{productId:a,quantity:1,substitutes:[]}]}],runs:[{id:'qa-today',recipeName:'Produção de hoje',portions:1,at:fixtureNow.toISOString(),items:[]},{id:'qa-old',recipeName:'Produção da semana passada',portions:1,at:new Date(+fixtureNow-7*86400000).toISOString(),items:[]}],items:[{id:'notice',title:'Conferência das entregas',body:'Conferir itens e validade antes de encaminhar para aprovação.',priority:'important',publishedByName:'Gestão da unidade',publishedAt:fixtureNow.toISOString()}],requests:[],closures:[],investigations:[],professional:{name:'Pessoa de teste',skills:[],certifications:[],availability:[]},personal:{},recognition:{},proposals:[],record:null,day:today,complete:true,entry:null,nextOff:null,pending:false,official:false,report:null};
    if(b.action==='list'&&route.request().url().includes('/api/production/manage')){
     base.recipes.push({id:'isca-medida',name:'Isca de tilápia',stockEffect:'measured_transformation',outputProductId:'f'.repeat(40),outputUnit:'un',yieldQuantity:1,lines:[{productId:'e'.repeat(40),quantity:null,location:'reserva',substitutes:[]}]});
     base.blockedRecipes=[{id:'blocked',name:'Preparação bloqueada',errors:['Matéria-prima desativada no catálogo.']}];
    }
    if(b.action==='list'&&(route.request().url().includes('/api/products/manage')||b.includeProducts&&route.request().url().includes('/api/production/manage')))base.products.push({id:'e'.repeat(40),name:'Tilápia em kg',unit:'kg',physicalUnit:'kg',status:'active'},{id:'f'.repeat(40),name:'Isca pronta',unit:'un',physicalUnit:'un',status:'active',lotTrackingMode:'per_lot'});
    if(b.action==='masterRegistryPreview'&&activeScreen==='Cadastro'){
     base.activated=true;
     if(createdStaff)base.registry.push(createdStaff);
    }
    if(b.action==='masterRegistryCreate'){
     createdStaff={...b.staff,id:'new-staff-qa',accountUid:null};
     Object.assign(base,{id:createdStaff.id,message:'Colaborador cadastrado'});
    }
    if(b.action==='masterRegistryUpdate'&&createdStaff?.id===b.id){createdStaff={...createdStaff,...b.changes};}
    if(b.action==='masterRegistryPreview'&&activeScreen==='Escalas'){
     base.activated=true;
     base.registry[0].sundayFixedWeekday=2;
     base.registry[0].availability=[{day:'dom',start:'08:00',end:'16:20'}];
     base.registry.push({id:'frente-noite',name:'Atendimento de teste',status:'active',sector:'frente',shift:'noite',
      availability:[{day:'dom',start:'12:00',end:'20:20'}]});
    }
    if(b.action==='planningRules'&&activeScreen==='Escalas')base.operationalPolicy={recurring:[{absentId:'frente-noite',coverId:'qa-user',paid:true,planning:true}]};
    if(b.module==='schedules'){
     if(activeScreen==='Escalas'&&b.action==='list'&&rejectRosterLoad){
      return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'Origem não autorizada.'})});
     }
     if(b.action==='saveDraft'){
      savedRoster={id:'roster-draft',revision:1,status:'draft',period:b.period,title:b.title,entries:b.entries,roster:b.roster};
      Object.assign(base,{id:savedRoster.id,revision:savedRoster.revision});
     }
     if(b.action==='list'&&savedRoster)base.schedules.push(savedRoster);
     if(b.action==='list'&&activeScreen==='Escalas')base.schedules.push({
      id:'past-qa-roster',title:'Escala anterior de teste',period:'2026-10',status:'approved',revision:1,
      roster:{weekly:{},sundays:{}},entries:[],
     });
    }
    if(b.action==='finish')finishes.push(b);
    if(b.module==='operationalCatalog'&&b.action==='status')base.items=[{id:'bacon',active:false,reason:'missing_profile',needsReconciliation:true,matches:[{id:'e'.repeat(40),name:'Bacon',configuration:{stockUnit:'un',operationalUnit:'un',receivingUnit:'kg',source:'supplier',trackExpiry:false,minStock:5,countFrequency:'daily',critical:true}}]}];
    if(b.action==='shipmentsList'){base.shipments=[{id:'closed',status:'approved',supplier:'Entrega recente',createdAt:fixtureNow.toISOString(),lines:[{productName:'Tilápia',commercialQuantity:1,commercialUnit:'caixa',stockQuantity:12.5,stockUnit:'kg',location:'giro',lot:'LOTE-TILAPIA'}]}];base.pendingShipments=[{id:'pending-old',status:'pending',supplier:'Pendência antiga de teste',createdAt:'2020-01-01T12:00:00Z',lines:[{productName:'Óleo de soja',commercialQuantity:4,commercialUnit:'L',stockQuantity:4,stockUnit:'L',location:'reserva'}]}];base.pendingComplete=true;}
    if(b.action==='list'&&route.request().url().includes('/api/operations/stock'))base.productions=base.runs;
    if(b.action==='v3Count')counts.push(b);
    if(['v3Dashboard','v3Conference'].includes(b.action))base.products=[{...product,catalogId:'bacon',operationalCatalogVersion:'56-v1',name:'Bacon',trackExpiry:true,unit:'kg',profile:{origin:'supplier',controlMode:'quantitative',countUnit:'kg',locations:['reserva','giro']},v3Balance:{reserva:1,giro:1,total:2,unit:'kg'}}];
    if(b.action==='v3Lots')base.lots=[];
    if(b.action==='todayCounts')base.products=[{productId:a,name:'Frango grelhado',at:fixtureNow.toISOString()}];
    return route.fulfill({contentType:'application/json',body:JSON.stringify(base)});
   });
   await page.goto('http://127.0.0.1:4179/qa/v4-mobile.html');await page.waitForTimeout(500);assert.deepEqual(errors,[],errors.join('\n'));
   const signal=async(stock,attendance)=>{const response=await fetch('http://127.0.0.1:8080/v1/projects/demo-triamicci-v31/databases/(default)/documents/units/qa-unit/live/attendance',{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:{protocolVersion:{integerValue:'2'},revision:{stringValue:stock+attendance},domains:{mapValue:{fields:{stock:{stringValue:stock},attendance:{stringValue:attendance}}}}}})});assert.equal(response.ok,true)};
   await signal('stock-initial','attendance-initial');
   for(const screen of ['Escalas','Mural','Produção','Inventário','Folgas','Minha ficha','Cozinha','Recebimento','Recebimento pendente','Recebimento com lote','Contagem','Acessos','Cadastro','Navegação'].filter(s=>!process.env.QA_SCREEN||s===process.env.QA_SCREEN)){
    activeScreen=screen;screenInProgress=screen;
    const beforeReads=reads.length;
    if(screen==='Escalas'){
     await page.clock.setFixedTime(new Date('2026-12-01T01:45:00Z'));
     if(width===390){
      // The fixture starts in Mural, which can share its successful schedules
      // response with the planner. Exercise a fresh planner request on this case.
      await page.evaluate(async()=>{const {apiFetch}=await import('/src/api-fetch.js');apiFetch.clearCache();});
     }
    }
    await page.getByRole('navigation',{name:'Telas de teste'}).getByRole('button',{name:screen,exact:true}).click();
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`${screen} overflows at ${width}`);
    if(screen==='Escalas'){
     await page.getByRole('heading',{name:'Escalas',exact:true}).waitFor();
     await page.getByText('Planejar e gerenciar escalas',{exact:true}).click();
     let board=page.locator('.roster-board[data-period="2026-11"]:visible');
     await board.getByRole('heading',{name:'Quadro de folgas',exact:true}).waitFor();
     assert.equal(await board.locator('.ti-page-heading h1').count(),1);
     assert.equal(await board.locator(':is(.hero,.top-inner,.brand)').count(),0,'O planejador usa o cabeçalho padrão do app');
     if(width===390){
      const failure=board.getByRole('alert');
      await failure.getByText('Origem não autorizada.').waitFor();
      assert.equal(await board.getByRole('complementary',{name:'Equipe'}).count(),0,'Falha de consulta não exibe equipe vazia');
      // Live refreshes can race the initial request. Keep the endpoint failing
      // until the user takes the recovery action, rather than failing just once.
      const retried=page.waitForResponse(response=>{
       if(!response.url().endsWith('/api/members/manage')||!response.ok())return false;
       const body=response.request().postDataJSON();
       return body?.module==='schedules'&&body?.action==='list';
      });
      rejectRosterLoad=false;
      await failure.getByRole('button',{name:'Tentar novamente'}).click();
      await retried;
     }
     await page.getByText('Coberturas e reforços previstos',{exact:true}).click();
     await page.getByText('Coberturas fixas previstas · 0',{exact:true}).waitFor();
     await page.getByText('Coberturas e reforços previstos',{exact:true}).click();
     assert.equal(await page.locator('.roster-board:visible').count(),1,'Não duplica o quadro quando carrega as regras');
     const month=board.locator('.month-control select');
     assert.equal(await month.inputValue(),'2026-11','O mês inicial segue a data da unidade, inclusive na virada UTC');
     const availableMonths=()=>board.locator('.month-control select option').evaluateAll(options=>options.map(option=>option.value));
     const months=await availableMonths();
     assert.equal(months[0],'2026-11');
     assert.equal(months.at(-1),'2027-11');
     assert.ok(months.every(value=>value>='2026-11'));
     await month.selectOption('2027-01');
     board=page.locator('.roster-board[data-period="2027-01"]:visible');
     await board.locator('.month-control select option[value="2027-01"]').waitFor({state:'attached'});
     assert.deepEqual(await availableMonths(),months,'Selecionar um mês futuro não muda o início da lista');
     await page.getByText(/Escalas da unidade ·/).click();
     assert.equal(await page.getByRole('button',{name:/Escala anterior de teste/}).count(),0);
     await page.getByText(/^Histórico de escalas/).click();
     await page.getByText('Escala anterior de teste',{exact:true}).waitFor();
     await board.locator('.sw-board-main > .board-heading > .count:visible').filter({hasText:'5 domingos'}).first().waitFor();
     const roster=board.getByRole('group',{name:'Quem trabalha',exact:true});
     const morning=roster.getByRole('button',{name:'Manhã 1',exact:true});
     const night=roster.getByRole('button',{name:'Noite 1',exact:true});
     await morning.waitFor();
     assert.equal(await roster.getByText('Cozinha',{exact:true}).isVisible(),false);
     await morning.click();
     await roster.getByText('Cozinha',{exact:true}).waitFor();
     await night.click();
     assert.equal(await roster.getByText('Cozinha',{exact:true}).isVisible(),false);
     await roster.getByText('Frente',{exact:true}).waitFor();
     await roster.getByText('· 12:00–20:20',{exact:true}).waitFor();
     const memberList=board.locator('.team :is(.mobile-people,.people):visible');
     const memberCard=memberList.getByRole('button',{name:/Pessoa de teste/});
     const sundayCard=board.locator('[data-drop-sunday="2027-01-31"]');
     if(width<=720){
      await memberCard.click();
      await sundayCard.locator('.day-title').click();
      await sundayCard.getByRole('button',{name:'Colocar Pessoa de teste'}).click();
     }else{
      await memberCard.waitFor();
      const targetTitle=sundayCard.locator('.day-title');
      await targetTitle.scrollIntoViewIfNeeded();
      const source=await memberCard.boundingBox(),target=await targetTitle.boundingBox();
      assert.ok(source&&target&&source.y>=0&&target.y>=0,`Origem e destino do arraste visíveis em ${width}px`);
      await page.mouse.move(source.x+source.width/2,source.y+source.height/2);
      await page.mouse.down();
      await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:12});
      await page.mouse.up();
     }
     assert.equal(await board.getByRole('status').textContent(),'Pessoa de teste ficou com 31/01.',`Movimentação do domingo em ${width}px`);
     await board.getByRole('heading',{name:'Domingo 31/01',exact:true}).waitFor();
     await morning.waitFor({state:'hidden'});
     await night.click();
     await roster.getByText(/Atendimento de teste/).waitFor();
     await board.getByRole('button',{name:'Semana 5×2',exact:true}).click();
     await board.getByLabel('Semana',{exact:true}).selectOption('2027-01-04');
     await memberList.getByRole('button',{name:/Pessoa de teste/}).click();
     if(width<=720)await board.locator('[data-drop-pair="1"] .day-title').click();
     await board.locator('[data-drop-pair="1"]').getByRole('button',{name:'Colocar Pessoa de teste'}).click();
     await board.getByRole('heading',{name:'Terça-feira · 05/01',exact:true}).waitFor();
     await board.getByRole('heading',{name:'Quarta-feira · 06/01',exact:true}).waitFor();
     const save=page.waitForResponse(response=>response.request().postDataJSON()?.action==='saveDraft');
     await board.getByRole('button',{name:width<=720?'Salvar':'Salvar rascunho',exact:true}).click();
     await save;
     assert.equal(await page.locator('.roster-board:visible').count(),1,'Salvar mantém um único quadro');
     assert.equal(await page.getByLabel('Rascunho em edição').inputValue(),'roster-draft');
     assert.equal(savedRoster.roster.sundays['qa-user'],'2027-01-31');
     assert.equal(savedRoster.roster.weekly['2027-01-04']['qa-user'],1);
     assert.deepEqual(savedRoster.entries.filter(entry=>entry.type==='off').map(entry=>entry.date),[
      '2027-01-05','2027-01-06','2027-01-12','2027-01-13',
      '2027-01-19','2027-01-20','2027-01-26',
     ]);
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Quadro de folgas cabe na tela');
     await page.clock.setFixedTime(fixtureNow);
    }
    if(screen==='Mural'){
     const nav=page.getByRole('navigation',{name:'Navegar no mural'});
     await page.getByRole('heading',{name:'Equipe de hoje',exact:true}).waitFor();
     assert.equal(await nav.getByRole('button',{name:'Hoje',exact:true}).getAttribute('aria-pressed'),'true');
     assert.equal(await page.locator('#mural-v5-production').isVisible(),false);
     assert.equal(await page.locator('#mural-v5-team').isVisible(),true);
     await page.getByText('Folgas de hoje',{exact:false}).first().click();
     await nav.getByRole('button',{name:'Escala mensal',exact:true}).click();
     assert.equal(await page.locator('#mural-v5-team').isVisible(),false);
     await page.getByRole('heading',{name:'Escala mensal',exact:true}).waitFor();
     await nav.getByRole('button',{name:'Produção',exact:true}).click();
     await page.getByText(/Planejada ontem/).waitFor();
     await nav.getByRole('button',{name:/Comunicados/}).click();
     await page.getByText('Publicar comunicado',{exact:true}).click();
     await page.getByLabel('Título',{exact:true}).fill('Comunicado de teste');
     await nav.getByRole('button',{name:'Hoje',exact:true}).click();
     assert.equal(await page.locator('#mural-v5-notices').isVisible(),false);
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Mural sem overflow em '+width);
     if(width===390)await page.screenshot({path:'/tmp/mural-operacional-390.png',fullPage:true});
    }
    if(screen==='Produção'){await page.getByText(/Planejada ontem/).first().waitFor();if(width===390)await page.screenshot({path:'/tmp/triamicci-production-today-390.png',fullPage:true});await page.getByRole('navigation',{name:'Seções da produção'}).getByRole('button',{name:'Histórico',exact:true}).click();assert.equal(await page.getByText('Produção da semana passada',{exact:true}).isVisible(),false);await page.getByRole('region',{name:'Histórico de produção',exact:true}).getByRole('button',{name:'Todos',exact:true}).click();assert.equal(await page.getByText('Produção da semana passada',{exact:true}).isVisible(),true);const history=page.getByRole('region',{name:'Histórico de produção',exact:true});await history.getByRole('button',{name:'Personalizado',exact:true}).click();const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(fixtureNow);await history.getByLabel('De',{exact:true}).fill(today);await history.getByLabel('Até',{exact:true}).fill(today);assert.equal(await page.getByText('Produção da semana passada',{exact:true}).count(),0);await page.getByRole('navigation',{name:'Seções da produção'}).getByRole('button',{name:'Hoje',exact:true}).click();await page.getByRole('button',{name:'Registrar produção',exact:true}).click();await page.getByLabel('Quantidade produzida (un)',{exact:true}).fill('10');
     assert.equal(await page.getByText('1 preparação precisa de revisão',{exact:true}).isVisible(),true);await page.getByRole('navigation',{name:'Seções da produção'}).getByRole('button',{name:'Preparações',exact:true}).click();assert.equal(await page.getByRole('heading',{name:'Preparações da unidade'}).isVisible(),true);assert.equal(await page.getByText('Fichas anteriores',{exact:false}).count(),0,'Ficha legada não deve aparecer na interface');assert.equal(await page.getByRole('option',{name:'Criar nova ficha',exact:true}).count(),0);await page.getByRole('navigation',{name:'Seções da produção'}).getByRole('button',{name:'Hoje',exact:true}).click();
     const execution=page;await execution.getByRole('button',{name:'Registrar produção não planejada'}).click();await execution.getByLabel('Preparação para registrar produção',{exact:true}).selectOption('isca-medida');
     const raw=execution.getByLabel('Quantidade realmente utilizada (kg)',{exact:true});assert.equal(await raw.inputValue(),'','Transformação não presume consumo');await raw.fill('2');
     await execution.getByLabel('Quantidade produzida (un)',{exact:true}).fill('5');assert.equal(await raw.inputValue(),'2','Alterar rendimento não recalcula matéria-prima');
     await execution.getByLabel('Lote do preparo final',{exact:true}).fill('ISCA-UI');await execution.getByLabel('Validade do preparo',{exact:true}).fill('2099-12-30');await execution.getByRole('checkbox').check();await execution.getByRole('button',{name:'Confirmar transformação na reserva',exact:true}).click();
     const confirmation=page.getByRole('alertdialog');
     const beforeConfirmation=finishes.length;
     await confirmation.getByRole('button',{name:'Cancelar',exact:true}).click();
     assert.equal(finishes.length,beforeConfirmation,'Cancelar não envia a produção');
     assert.equal(await raw.inputValue(),'2','Cancelar preserva o formulário');
     await execution.getByRole('button',{name:'Confirmar transformação na reserva',exact:true}).click();
     await confirmation.getByRole('button',{name:'Confirmar',exact:true}).click();
     await page.getByRole('status').filter({hasText:'Consulta de teste'}).first().waitFor();assert.equal(finishes.at(-1).portions,5);assert.equal(finishes.at(-1).items[0].quantity,2);assert.equal(finishes.at(-1).taskId,null,'Execução avulsa não conclui tarefa anterior');
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'Transformação cabe em '+width);
    }
    if(screen==='Cozinha'){
     await page.getByRole('button',{name:/Produção de hoje/}).first().waitFor();
     assert.equal(await page.getByRole('heading',{name:'Operação da cozinha',exact:true}).count(),1);
     assert.equal(await page.getByText('Produção da semana passada',{exact:true}).count(),0);
     const ownReads=()=>reads.slice(beforeReads).filter(r=>r.action==='list'&&['/api/products/manage','/api/operations/stock'].includes(r.path)).length;
     const initialReads=ownReads();assert.ok(initialReads>=1&&initialReads<=2,'Resumo deve carregar; catálogo pode reutilizar snapshot válido');
     assert.equal(await page.getByText('Frango grelhado',{exact:true}).count()>0,true,'Catálogo correto continua visível mesmo quando reutilizado');
     await signal('stock-initial','attendance-changed');await page.waitForTimeout(150);
     assert.equal(ownReads(),initialReads,'Presença não recarrega estoque nem produção da cozinha');
     await signal('stock-changed','attendance-changed');
     for(let n=0;n<100&&ownReads()<initialReads+2;n++)await page.waitForTimeout(100);
     assert.equal(ownReads(),initialReads+2,'Mudança de estoque atualiza catálogo e resumo uma única vez');
     assert.deepEqual(errors,[],errors.join('\n'));
    }
    if(['Recebimento','Recebimento pendente','Recebimento com lote'].includes(screen))await page.getByRole('button',{name:'＋ Nova conferência',exact:true}).click();
    if(screen==='Recebimento'){
     assert.equal(await page.getByText('Pendência antiga de teste',{exact:true}).count(),1,'Pendência antiga não desaparece com a paginação do histórico');
     const pendingReceipt=page.getByRole('region',{name:'Pendências de aprovação'});
     assert.equal(await pendingReceipt.locator('summary').getByText('4 L',{exact:true}).isVisible(),true);
     assert.equal(await pendingReceipt.locator('summary').getByText('Reserva',{exact:true}).isVisible(),true);
     await pendingReceipt.locator('summary').getByText('Óleo de soja',{exact:true}).click();
     assert.equal(await pendingReceipt.getByRole('button',{name:'Revisar e aprovar entrega'}).isVisible(),true);
     const historySearch=page.getByRole('searchbox',{name:'Buscar registros históricos'});
     await historySearch.fill('Tilápia');
     const receipt=page.locator('.ti-receipt-card[data-status="approved"]').filter({hasText:'Entrega recente'});
     assert.equal(await receipt.getByText('12,5 kg',{exact:true}).first().isVisible(),true);
     assert.equal(await receipt.getByText('Giro · Entrega: 1 caixa',{exact:true}).first().isVisible(),true);
     await receipt.locator('summary').click();
     assert.equal(await receipt.getByText('Lote LOTE-TILAPIA',{exact:true}).isVisible(),true);
     await historySearch.fill('');
     if(width===390)await page.screenshot({path:'/tmp/recebimento-cards-390.png',fullPage:true});
     await page.getByLabel('Fornecedor da entrega não prevista',{exact:true}).fill('Fornecedor teste');
     await page.getByLabel('Por que a entrega não estava prevista?').fill('Compra experimental autorizada');
     await page.getByRole('button',{name:'Conferir itens',exact:true}).click();await page.screenshot({path:'/tmp/v4-receive-step-'+width+'.png',fullPage:true});
     await page.getByLabel('Produto do item 1',{exact:true}).selectOption('c'.repeat(40));
     await page.getByLabel('Quanto chegou?').fill('5');
     if(await page.getByLabel('Quantidade física conferida (un)').count())await page.getByLabel('Quantidade física conferida (un)').fill('5'); // Unidades iguais: quantidade física acompanha o peso/contagem informada.
     assert.equal(await page.getByLabel('Lote',{exact:true}).count(),0,'Recebimento padrão não deve exigir lote individual');
     await page.getByRole('button',{name:'Revisar conferência',exact:true}).click();
     assert.equal(await page.getByRole('heading',{name:'Revisar entrega',exact:true}).count(),1);
     assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Revisar entrega');
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`Recebimento review overflows at ${width}`);
    }
    if(screen==='Recebimento pendente'){
     await page.getByRole('combobox',{name:'Entrega',exact:true}).selectOption('11111111-1111-4111-8111-111111111111');
     await page.getByRole('button',{name:'Conferir itens',exact:true}).click();
     assert.equal(await page.getByLabel('Produto do item 1').inputValue(),'c'.repeat(40),'The ordered product must remain selected without an operational profile');
     assert.match(await page.getByRole('alert').innerText(),/precisa de configuração para recebimento/);
     await page.getByLabel('Quanto chegou?').fill('1');
     assert.equal(await page.getByRole('button',{name:'Revisar conferência',exact:true}).isDisabled(),true);
     assert.equal(await page.getByRole('button',{name:'Configurar produto do pedido',exact:true}).count(),1);
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`Pending receipt overflows at ${width}`);
    }
    if(screen==='Recebimento com lote'){
     await page.getByLabel('Fornecedor da entrega não prevista',{exact:true}).fill('TESTE LOTES');
     await page.getByLabel('Por que a entrega não estava prevista?').fill('Conferência de teste com validade');
     await page.getByRole('button',{name:'Conferir itens',exact:true}).click();
     await page.getByLabel('Produto do item 1',{exact:true}).selectOption('c'.repeat(40));
     await page.getByLabel('Quanto chegou?').fill('1');
     assert.equal(await page.getByLabel('Lote',{exact:true}).count(),1);
     await page.getByRole('button',{name:'Revisar conferência',exact:true}).click();
     assert.equal(await page.getByRole('heading',{name:'Revisar entrega',exact:true}).count(),0,'Lote obrigatório não pode ser omitido');
     await page.getByLabel('Lote',{exact:true}).fill('TESTE-LOTE');
     await page.getByLabel('Validade',{exact:true}).fill('2099-12-31');
     await page.getByRole('button',{name:'Revisar conferência',exact:true}).click();
     assert.equal(await page.getByRole('heading',{name:'Revisar entrega',exact:true}).count(),1);
     assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Revisar entrega');
    }
    if(screen==='Contagem'){
     const dismissMessages=async()=>{for(let i=0;i<4&&await page.getByRole('button',{name:'Fechar mensagem',exact:true}).count();i++)await page.getByRole('button',{name:'Fechar mensagem',exact:true}).first().click();};
     await dismissMessages();
     await page.getByRole('button',{name:'Operações',exact:true}).click();
     await page.getByRole('button',{name:'Contagem oficial',exact:true}).click();
     for(const area of ['Reserva','Giro']){
      await page.getByRole('navigation',{name:'Área de conferência'}).getByRole('button',{name:area,exact:true}).click();
      await page.getByRole('button',{name:'Contar',exact:true}).first().click();
      await page.getByLabel('Quantidade encontrada',{exact:true}).fill('1');
      await page.getByLabel('Lote físico inicial',{exact:true}).fill('TESTE-LOTE');
      await page.getByLabel('Validade do lote',{exact:true}).fill('2099-12-31');
      await page.getByRole('button',{name:'Confirmar e próximo',exact:true}).click();
      await page.getByRole('navigation',{name:'Área de conferência'}).waitFor();
      await dismissMessages();
     }
     assert.equal(counts.length,2);assert.equal(counts[0].sessionId,counts[1].sessionId);
     assert.deepEqual(counts.map(c=>c.location),['reserva','giro']);
    }
    if(screen==='Acessos'){
     for(const role of ['admin','manager','submanager','cook','auxiliar']){
      await page.getByRole('navigation',{name:'Perfis de homologação'}).getByRole('button',{name:'Perfil '+role,exact:true}).click();
      const management=['admin','manager','submanager'].includes(role);
      const menuToggle=page.getByRole('button',{name:'Abrir menu',exact:true});
      if(await menuToggle.isVisible()&&await menuToggle.getAttribute('aria-expanded')!=='true')await menuToggle.click();
      const sidebar=page.locator('#primary-sidebar');
      const adminGroup=sidebar.getByRole('button',{name:'Administração',exact:true});
      assert.equal(await adminGroup.count(),management?1:0,'Grupo Administração respeita perfil '+role);
      if(management&&await adminGroup.getAttribute('aria-expanded')!=='true')await adminGroup.click();
      const adminNav=sidebar.getByRole('button',{name:'Gestão de Insumos',exact:true});
      assert.equal(await adminNav.count(),management?1:0,'Menu respeita perfil '+role);
      if(management){
       await adminNav.click();
       await page.locator('section.inventory-page').getByRole('heading',{name:'Gestão de Insumos',exact:true}).waitFor();
       await page.getByRole('button',{name:/^Embalagens/}).click();
       await page.getByRole('combobox',{name:'Selecionar insumo',exact:true}).waitFor();
       assert.equal(await page.getByRole('heading',{name:'Embalagens e contagem',exact:true}).count(),1);
       assert.equal(await page.getByRole('heading',{name:'Produtos vinculados à unidade',exact:true}).count(),0);
       assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`Embalagens overflows at ${width}`);
       await page.getByRole('button',{name:/^Configurar 56 produtos/}).click();
       await page.getByRole('button',{name:'Bacon Configuração pendente · Proteínas e carnes',exact:true}).click();
       await page.getByRole('heading',{name:'Configuração da cozinha preservada',exact:true}).waitFor();
       assert.equal(await page.getByRole('combobox',{name:'Unidade de estoque',exact:true}).inputValue(),'un');
       assert.equal(await page.getByRole('combobox',{name:'Unidade de recebimento',exact:true}).inputValue(),'kg');
       assert.equal(await page.getByLabel('Exigir controle de validade',{exact:true}).isChecked(),false);
       assert.equal(await page.getByLabel('Estoque mínimo',{exact:true}).inputValue(),'5');

      }
      if(!management)assert.equal(await page.getByRole('heading',{name:'Administração · Catálogo',exact:true}).count(),0,'Revogar papel fecha área administrativa');
     }
    }
    if(screen==='Cadastro'){
     await page.getByLabel('Buscar na equipe').fill('Pessoa');await page.getByRole('button',{name:'Abrir ficha',exact:true}).click();
     const dialog=page.getByRole('dialog');await dialog.waitFor();
     assert.equal(await dialog.evaluate(el=>el.contains(document.activeElement)),true);
     await page.keyboard.press('Shift+Tab');assert.equal(await dialog.evaluate(el=>el.contains(document.activeElement)),true);
     await page.keyboard.press('Escape');assert.equal(await dialog.count(),0);
     await page.getByRole('button',{name:'+ Novo colaborador',exact:true}).click();
     const create=page.getByRole('dialog',{name:'Novo colaborador'});
     await create.getByLabel('Nome completo').fill('Nova pessoa de teste');
     await create.getByLabel('Cargo',{exact:true}).fill('Cozinheiro');
     assert.equal(await create.getByLabel('Situação',{exact:true}).inputValue(),'active');
     assert.equal(await create.getByLabel('E-mail (opcional)').inputValue(),'');
     await create.getByLabel('Situação',{exact:true}).selectOption('inactive');
     await create.getByRole('button',{name:'Cadastrar colaborador',exact:true}).click();
     await page.getByText('Nova pessoa de teste',{exact:true}).waitFor();
     assert.equal(createdStaff.status,'inactive');
     assert.equal(createdStaff.accountUid,null);
     const card=page.locator('.ti-master-person').filter({hasText:'Nova pessoa de teste'});
     await card.getByRole('button',{name:'Abrir ficha',exact:true}).click();
     const edit=page.getByRole('dialog',{name:'Editar ficha do Cadastro Mestre'});
     await edit.getByLabel('Situação',{exact:true}).selectOption('active');
     await edit.getByRole('button',{name:'Salvar ficha',exact:true}).click();
     await edit.waitFor({state:'hidden'});
     await page.getByLabel('Filtrar por situação',{exact:true}).selectOption('active');
     await page.getByText('Nova pessoa de teste',{exact:true}).waitFor();
     assert.equal(createdStaff.status,'active');
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    }
    if(screen==='Navegação'){
     assert.equal(await page.getByRole('navigation',{name:'Atalhos rápidos'}).count(),0);
     if(await page.getByRole('button',{name:'Abrir menu',exact:true}).isVisible()&&await page.getByRole('button',{name:'Abrir menu',exact:true}).getAttribute('aria-expanded')!=='true')await page.getByRole('button',{name:'Abrir menu',exact:true}).click();
     await page.locator('#primary-sidebar').getByRole('button',{name:'Estoque e insumos',exact:true}).click();
     const stockNav=page.getByRole('navigation',{name:'Seções de estoque e insumos',exact:true});
     await page.getByRole("heading",{level:1,name:"Estoque e insumos",exact:true}).waitFor();
     assert.equal(await page.getByRole("heading",{level:1,name:"Estoque e insumos",exact:true}).count(),1);
     await stockNav.getByRole('button',{name:'Operações',exact:true}).click();
     const stockOperations=page.getByRole('navigation',{name:'Operações e consultas de estoque'});
     await stockOperations.getByRole('button',{name:'Entregas',exact:true}).click();
     assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Operação selecionada');
     await stockNav.getByRole('button',{name:'Hoje',exact:true}).click();
     await page.getByPlaceholder('Nome do insumo').fill('Frango');
     if(await page.getByRole('button',{name:'Abrir menu',exact:true}).isVisible()&&await page.getByRole('button',{name:'Abrir menu',exact:true}).getAttribute('aria-expanded')!=='true')await page.getByRole('button',{name:'Abrir menu',exact:true}).click();
     await page.locator('#primary-sidebar').getByRole('button',{name:'Produção',exact:true}).click();
     assert.equal(await page.locator('.topbar .ti-context-back').count(),0,'Produção é uma tela principal');
     await page.goBack();
     await page.getByPlaceholder('Nome do insumo').waitFor();
     assert.equal(await page.getByPlaceholder('Nome do insumo').inputValue(),'Frango');
    }
    if(screen==='Mural'&&width===390)await page.screenshot({path:'/tmp/triamicci-v4-mural.png',fullPage:true});
   }
   assert.deepEqual(errors,[],errors.join('\n'));await page.close();
   t.diagnostic('Viewport '+width+' px validada');
  }
 }catch(error){t.diagnostic('Falha em '+screenInProgress+' a '+viewport+' px');throw error;}
 finally{await browser?.close();server.kill();}
});
