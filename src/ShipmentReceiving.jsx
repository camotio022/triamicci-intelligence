import {requestJson} from './api-client.js';
import {MANAGEMENT_ROLES} from '../server/permissions/v31-policy.js';
import {RECEIVING_UNITS,previewStock,previewYields} from '../server/operations/receiving-model.js';
import {useOperationDay} from './useOperationDay.js';
import TriamicciHistory from './TriamicciHistory.jsx';
import {AlertCircle,ChevronDown,PackageCheck,Plus} from 'lucide-react';
import {recordDay} from './operation-time.js';
import ConfirmSheet from './ConfirmSheet.jsx';
import './shipment-receiving-mobile.css';
import './shipment-receiving-v2.css';
import './receiving-audit.css';
import {usesPhysicalLots} from '../server/operations/catalog-identity.js';
import React,{useEffect,useRef,useState} from 'react';
import './v3-kitchen.css';
import {useUnitLive} from './useUnitLive.js';
import {useFeedback} from './FeedbackProvider.jsx';
import {receivingUnit, receivingLineError} from '../server/operations/receiving-input.js';
const blank=()=>({productId:'',commercialQuantity:'',commercialUnit:'kg',stockQuantity:'',location:'reserva',lot:'',expiryDate:''});
const formatQuantity=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});
const formatDate=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const formatClock=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
const amount=(value,unit)=>Number.isFinite(value)&&unit?formatQuantity.format(value)+' '+unit:null;
const locationLabel=area=>({reserva:'Reserva',giro:'Giro'})[area];

function ShipmentLines({lines,details=false}){
 return <ul className="ti-receipt-items">{lines.map((line,index)=>{
  const physical=amount(line.stockQuantity,line.stockUnit);
  const commercial=amount(line.commercialQuantity,line.commercialUnit);
  const destination=physical?locationLabel(line.location):null;
  return <li key={index}>
   <div className="ti-receipt-item-top"><strong>{line.productName||'Insumo não identificado'}</strong><b>{physical||commercial||'Quantidade indisponível'}</b></div>
   {(destination||physical&&commercial&&physical!==commercial)&&<small>{destination}{destination&&commercial&&physical!==commercial?' · ':''}{physical&&commercial&&physical!==commercial?'Entrega: '+commercial:''}</small>}
   {details&&(line.lot||line.expiryDate)&&<small>{line.lot&&'Lote '+line.lot}{line.lot&&line.expiryDate?' · ':''}{line.expiryDate&&'Validade '+line.expiryDate.split('-').reverse().join('/')}</small>}
  </li>;
 })}</ul>;
}

function ShipmentCard({record,date,children,compact=false}){
 const lines=record.lines||[], hidden=Math.max(0,lines.length-2);
 const status={pending:'Aguardando aprovação',approved:'Aprovada',rejected:'Recusada'}[record.status];
 return <details className={"ti-receipt-card"+(compact?" ti-receipt-compact":"")} data-status={record.status}>
  <summary>
   {compact?<><div className="rc-card-ident"><strong>{record.supplier||'Fornecedor não informado'}</strong><small>{date} · {lines.length?lines.length+' '+(lines.length===1?'item conferido':'itens conferidos'):'Itens indisponíveis'}</small></div><span className="rc-record-status">{status}</span><span className="rc-record-view">{record.status==='pending'?'Abrir conferência':'Ver detalhes'} <ChevronDown size={12} aria-hidden="true"/></span>{lines.length>0&&<ShipmentLines lines={lines.slice(0,2)}/>}</>:<>
   <div className="ti-receipt-top"><PackageCheck size={19} aria-hidden="true"/><span>{status}</span><ChevronDown className="ti-receipt-chevron" size={18} aria-hidden="true"/></div>
   {lines.length?<ShipmentLines lines={lines.slice(0,2)}/>:<strong>Itens indisponíveis</strong>}
   <div className="ti-receipt-meta"><span>{record.supplier||'Fornecedor não informado'}</span><span>{date}</span>{hidden>0&&<b>+{hidden} {hidden===1?'item':'itens'}</b>}</div>
   </>}
  </summary>
  <div className="ti-shipment-pending-body ti-receipt-details">
   {lines.length>0&&<ShipmentLines lines={lines} details/>}
   {(record.inspectedByName||record.createdByName)&&<p>Responsável: {record.inspectedByName||record.createdByName}</p>}
   {record.notes&&<p>Observação: {record.notes}</p>}
   {record.reason&&<p>Motivo da recusa: {record.reason}</p>}
   {children}
  </div>
 </details>;
}
async function api(action,payload={}){
 return requestJson('/api/operations/stock',{action,...payload},{sessionMessage:'Faça login.',formatError:data=>data.message});
}
export default function ShipmentReceiving({approvedReceipts=[],products,orders,membership,onChange,onConfigure,standalone=false}){
 const {notify}=useFeedback(),[step,setStep]=useState(1),[showWizard,setShowWizard]=useState(false),[orderId,setOrderId]=useState(''),[supplier,setSupplier]=useState(''),[notes,setNotes]=useState(''),[lines,setLines]=useState([blank()]),[requestId,setRequestId]=useState(()=>crypto.randomUUID()),[busy,setBusy]=useState(false),[error,setError]=useState(''),[shipments,setShipments]=useState([]),[cursor,setCursor]=useState(null),[reasons,setReasons]=useState({}),[decision,setDecision]=useState(null),[pendingShipments,setPendingShipments]=useState([]),[pendingComplete,setPendingComplete]=useState(null);
 const wizardHeading=useRef(null);
 const startButton=useRef(null);
 const wasOpen=useRef(false);
 useEffect(()=>{
  if(showWizard)wizardHeading.current?.focus();
  else if(wasOpen.current)startButton.current?.focus();
  wasOpen.current=showWizard;
 },[showWizard,step]);
 const [hasData,setHasData]=useState(false),[lastLoadedAt,setLastLoadedAt]=useState(null),[listError,setListError]=useState('');
 const management=MANAGEMENT_ROLES.includes(membership.role);
 const load=async(more=false)=>{const d=await api('shipmentsList',more&&cursor?{before:cursor}:{});if(!Array.isArray(d.shipments))throw Error('Resposta incompleta. Não foi possível confirmar as entregas.');setError('');setListError('');if(!more)setLastLoadedAt(new Date());setShipments(a=>more?[...a,...(d.shipments||[])]:d.shipments||[]);setPendingShipments(d.pendingShipments||(d.shipments||[]).filter(s=>s.status==='pending'));setPendingComplete(d.pendingComplete??null);setCursor(d.nextCursor||null);setHasData(true);};
 useUnitLive(membership.unitId,()=>load().catch(e=>{setListError(e.message);return false}),{domains:['receiving'],refreshKey:membership.role});
 const selected=orders.find(o=>o.id===orderId);
 const setLine=(index,values)=>{setError('');setLines(a=>a.map((x,i)=>i===index?{...x,...values}:x));};
 const chooseOrder=id=>{setOrderId(id);const order=orders.find(o=>o.id===id);setSupplier(order?.supplier||'');setLines(order?order.items.filter(l=>l.quantity>(order.received?.[l.productId]||0)).map(l=>({...blank(),productId:l.productId,commercialUnit:l.unit})): [blank()]);};
 const needsConfiguration=p=>!p||p.status!=='active'||!p.profile||!['supplier','both'].includes(p.profile.origin);
 const blocked=lines.some(l=>Number(l.commercialQuantity)>0&&needsConfiguration(products.find(p=>p.id===l.productId)));
 const review=e=>{if(blocked){e.preventDefault();setError('Configure os produtos da entrega antes de revisar.');return;}e.preventDefault();const invalid=lines.map(l=>receivingLineError(l,products.find(p=>p.id===l.productId)?.profile,products.find(p=>p.id===l.productId))).find(Boolean);if(invalid){setError(invalid);return;}if(!lines.some(l=>Number(l.commercialQuantity)>0)){setError('Informe ao menos um item entregue.');return;}if(!orderId&&notes.trim().length<8){setError('Justifique a entrega não prevista.');return;}setError('');setStep(3);};
 const submit=async()=>{if(busy||blocked)return;setBusy(true);try{const payload=lines.filter(l=>Number(l.commercialQuantity)>0).map(l=>({...l,commercialQuantity:Number(l.commercialQuantity),stockQuantity:Number(l.stockQuantity||0)}));if(!payload.length)throw Error('Informe ao menos um item entregue.');const d=await api('shipmentInspect',{requestId,orderId:orderId||null,supplier,notes,lines:payload});notify(d.message,'success');setRequestId(crypto.randomUUID());setStep(1);setShowWizard(false);setLines([blank()]);setOrderId('');setSupplier('');setNotes('');await load();await onChange?.()}catch(e){setError(e.message)}finally{setBusy(false)}};
 const askDecision=(item,approved)=>{if(busy)return;const reason=(reasons[item.id]||'').trim();if(!approved&&reason.length<8){setError('Informe uma justificativa de pelo menos 8 caracteres para recusar esta entrega.');return;}setError('');setDecision({id:item.id,approved,reason,supplier:item.supplier||'Entrega',items:item.lines?.length||0});};
 const confirmDecision=async()=>{if(busy||!decision)return;const action=decision;setBusy(true);setError('');try{const d=await api(action.approved?'shipmentApprove':'shipmentReject',{requestId:action.id,reason:action.reason});notify(d.message,'success');await load();await onChange?.();setReasons(old=>{const copy={...old};delete copy[action.id];return copy});setDecision(null)}catch(e){setError(e.message);notify(e.message,'error')}finally{setBusy(false)}};
 const pending=pendingShipments;
 const completed=[
  ...shipments.filter(s=>s.status!=='pending'),
  ...approvedReceipts.map(r=>({id:'legacy-'+r.id,createdAt:r.at,status:'approved',supplier:r.supplier,
   lines:[{productName:r.productName,commercialQuantity:r.physicalQuantity,commercialUnit:r.unit,
    stockQuantity:r.physicalQuantity,stockUnit:r.unit,location:r.location||'reserva',lot:r.lot,expiryDate:r.expiryDate}],
   notes:r.notes,inspectedByName:r.actorName||r.recordedBy||'',legacy:true}))
 ].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
 const todayKey=useOperationDay();
 const todaysCount=shipments.filter(s=>recordDay(s.createdAt)===todayKey).length;
 const countPartial=Boolean(cursor&&shipments.length&&recordDay(shipments.at(-1).createdAt)===todayKey);
 const start=<button className="ti-shipment-start" ref={startButton} type="button" aria-controls="shipment-wizard" aria-expanded={showWizard} aria-label={showWizard?'Fechar conferência':'＋ Nova conferência'} onClick={()=>{setShowWizard(v=>!v);setError('')}}>{showWizard?'Fechar conferência':<><Plus size={17} aria-hidden="true"/> Nova conferência</>}</button>;

 return <section className={"v3-page ti-shipment ti-shipment-v2"+(standalone?" rc-dashboard":"")} data-unsaved-navigation={showWizard&&Boolean(orderId||supplier.trim()||notes.trim()||lines.some(line=>line.productId||line.commercialQuantity))}>
  {standalone?<header className="rc-hero">
   <div className="rc-hero-top"><div><span className="rc-kicker">OPERAÇÃO{membership.unitName||membership.unitLabel||membership.unitId?' · '+(membership.unitName||membership.unitLabel||membership.unitId):''}</span>
    <h1>Recebimento de mercadorias</h1><p>Confira a mercadoria e acompanhe o que foi enviado para aprovação.</p></div>{start}</div>
   <div className="rc-metrics">
    <span className={hasData&&pending.length?'rc-attention':''}>{hasData?(pendingComplete===false?'Mais de ':'')+pending.length:'—'} aguardando aprovação</span>
    <span>{hasData?todaysCount+(countPartial?'+':''):'—'} {todaysCount===1&&!countPartial?'entrega hoje':'entregas hoje'}</span>
    {lastLoadedAt&&<time dateTime={lastLoadedAt.toISOString()}>{listError?'Última consulta válida às ':'Atualizado às '}{formatClock.format(lastLoadedAt)}</time>}
   </div>
  </header>:<><header className="ti-shipment-heading"><h2>Recebimento</h2></header>{start}</>}
  {pendingComplete===false&&<p role="alert">Há mais de 200 conferências pendentes. Resolva as primeiras e consulte novamente.</p>}
  {listError&&<p role="alert" className="v3-error">{listError}{standalone&&hasData?' · Exibindo a última consulta válida.':''}</p>}
  {error&&<p role="alert" className="v3-error">{error}</p>}
  {showWizard&&<div id="shipment-wizard" className="v3-card v3-workflow ti-shipment-wizard"><div className="inventory-list-header"><h3 ref={wizardHeading} tabIndex={-1}>{['Identificar entrega','Conferir itens','Revisar entrega'][step-1]}</h3><span aria-live="polite">Etapa {step} de 3</span></div>
 {step===1&&<form className="v3-form" onSubmit={e=>{e.preventDefault();setStep(2)}}><label>Entrega<select value={orderId} onChange={e=>chooseOrder(e.target.value)}><option value="">Não prevista · informar justificativa</option>{orders.filter(o=>!['received','cancelled'].includes(o.status)).map(o=><option key={o.id} value={o.id}>{o.supplier} · {o.etaDate} · {o.items.length} itens</option>)}</select></label>{selected?<p className="v3-info"><strong>Fornecedor:</strong> {selected.supplier}. {selected.createdAt&&<><strong>Pedido registrado em:</strong> {new Date(selected.createdAt).toLocaleDateString('pt-BR')}. </>}<strong>Entrega prevista:</strong> {selected.etaDate||'sem data informada'}. Confira o que chegou; o pedido já contém os dados de compra.</p>:<label>Fornecedor da entrega não prevista<input required minLength={2} maxLength={100} value={supplier} onChange={e=>setSupplier(e.target.value)}/></label>}<label>{orderId?'Observações da entrega':'Por que a entrega não estava prevista?'}<textarea required={!orderId} minLength={orderId?0:8} maxLength={400} value={notes} onChange={e=>setNotes(e.target.value)}/></label><button type="submit">Conferir itens</button></form>}
 {step===2&&<form className="v3-form v3-wizard" onSubmit={review}>{lines.map((line,index)=>{const p=products.find(p=>p.id===line.productId),cfg=p?.profile,planned=selected?.items.find(x=>x.productId===line.productId);return <fieldset key={index}><legend>Item {index+1}</legend><label>Produto<select aria-label={"Produto do item "+(index+1)} required value={line.productId} onChange={e=>{const p=products.find(x=>x.id===e.target.value);setLine(index,{productId:e.target.value,commercialUnit:selected?.items.find(l=>l.productId===e.target.value)?.unit||receivingUnit(p?.profile,p),commercialQuantity:'',stockQuantity:'',location:p?.profile?.locations?.[0]||'reserva'})}}><option value="">Selecionar</option>{products.filter(p=>selected?selected.items.some(i=>i.productId===p.id):p.status==='active'&&['supplier','both'].includes(p.profile?.origin)).map(p=><option key={p.id} value={p.id}>{p.name}{needsConfiguration(p)?' · configurar recebimento':''}</option>)}</select></label>{line.productId&&needsConfiguration(p)&&<aside className="v3-info" role="alert"><p>{p?.name||'Produto do pedido'} precisa de configuração para recebimento antes da conferência. A gestão deve revisar origem, unidade física e locais.</p>{management&&onConfigure&&p&&<button type="button" className="v3-secondary" onClick={()=>onConfigure(p)}>Configurar produto do pedido</button>}</aside>}{cfg?.receivingPresentation&&<p className="v3-info">Embalagem habitual: {cfg.receivingPresentation}</p>}{planned&&<p className="v3-info">Pendente no pedido: {Math.max(0,planned.quantity-(selected.received?.[line.productId]||0))} {planned.unit}. Deixe zero se este item não chegou.</p>}<div className="v3-line"><label>Quanto chegou?<input required type="number" min="0" step="0.001" value={line.commercialQuantity} onChange={e=>setLine(index,{commercialQuantity:e.target.value,...(cfg?.countUnit===line.commercialUnit?{stockQuantity:e.target.value}:{stockQuantity:''})})}/></label><label>Unidade da entrega<select disabled={!!planned} value={planned?.unit||line.commercialUnit} onChange={e=>setLine(index,{commercialUnit:e.target.value,stockQuantity:cfg?.countUnit===e.target.value?line.commercialQuantity:''})}>{RECEIVING_UNITS.map(u=><option key={u}>{u}</option>)}</select></label></div>{cfg?.receivingModel&&Number(line.commercialQuantity)>0&&<div className="ti-shipment-measure-preview"><strong>Prévia · {line.commercialQuantity} {line.commercialUnit}</strong>{(()=>{const suggested=previewStock(Number(line.commercialQuantity),line.commercialUnit,cfg.receivingModel,cfg.countUnit);return suggested?<small>Equivalência configurada: {suggested.quantity.toLocaleString('pt-BR')} {suggested.unit} · confirme a contagem física</small>:<small>Sem equivalência fixa · informe a quantidade física conferida</small>})()}{previewYields(Number(line.commercialQuantity),line.commercialUnit,cfg.receivingModel).map((y,i)=><small key={i}>Estimativa: {y.quantity.toLocaleString('pt-BR')} {y.unit} · {y.label} (sem lançar estoque)</small>)}</div>}{cfg?.controlMode==='quantitative'&&<div className="v3-line">{cfg.countUnit!==line.commercialUnit&&<label>Quantidade física conferida ({cfg.countUnit})<input required={Number(line.commercialQuantity)>0} type="number" min="0" step={['un','pacote','duzia','porcao'].includes(cfg.countUnit)?'1':'0.001'} value={line.stockQuantity} onChange={e=>setLine(index,{stockQuantity:e.target.value})}/></label>}<label>Destino<select value={line.location} onChange={e=>setLine(index,{location:e.target.value})}>{(cfg.locations||['reserva']).map(l=><option key={l} value={l}>{l==='reserva'?'Reserva':'Giro'}</option>)}</select></label></div>}{p?.trackExpiry&&!usesPhysicalLots(p)&&<div className="v3-line"><label>Validade da entrega (opcional)<input type="date" value={line.expiryDate} onChange={e=>setLine(index,{expiryDate:e.target.value})}/></label></div>}{usesPhysicalLots(p)&&<div className="v3-line"><label>Lote<input required={Number(line.commercialQuantity)>0} maxLength={80} value={line.lot} onChange={e=>setLine(index,{lot:e.target.value})}/></label><label>Validade<input required={Number(line.commercialQuantity)>0} type="date" value={line.expiryDate} onChange={e=>setLine(index,{expiryDate:e.target.value})}/></label></div>}<button type="button" disabled={lines.length===1} onClick={()=>setLines(a=>a.filter((_,i)=>i!==index))}>Remover item</button></fieldset>})}<div className="receiving-actions"><button type="button" onClick={()=>setStep(1)}>Voltar à entrega</button><button type="button" disabled={lines.length>=20} onClick={()=>setLines(a=>[...a,blank()])}>Adicionar item</button><button type="submit" disabled={blocked}>Revisar conferência</button></div></form>}
 {step===3&&<section><h4>Resumo da conferência</h4><p>{supplier} · {orderId?'Entrega vinculada a pedido':'Entrega não prevista'}</p><ShipmentLines details lines={lines.filter(l=>Number(l.commercialQuantity)>0).map(l=>{
  const product=products.find(p=>p.id===l.productId);
  return {...l,productName:product?.name,commercialQuantity:Number(l.commercialQuantity),
    stockQuantity:Number(l.stockQuantity),stockUnit:product?.profile?.countUnit};
 })}/>{notes&&<p>{notes}</p>}<p className="v3-info">Enviar não altera estoque. A gestão revisará os itens antes da entrada.</p><div className="receiving-actions"><button type="button" onClick={()=>setStep(2)} disabled={busy}>Corrigir itens</button><button type="button" onClick={submit} disabled={busy}>Confirmar e enviar conferência</button></div></section>}
 </div>}
  {!standalone&&<div className="ti-shipment-stats"><div><span>Aguardando aprovação</span><strong>{hasData?pending.length:'—'}</strong></div><div><span>Entregas hoje</span><strong>{hasData?todaysCount:'—'}</strong></div></div>}
 <div className={standalone?"rc-columns":"rc-embedded-sections"}>
 <section className="ti-shipment-pending" aria-label="Pendências de aprovação"><div className="ti-shipment-section-heading"><div className="rc-section-title">{standalone&&<span className="rc-section-icon"><AlertCircle size={18} aria-hidden="true"/></span>}<div><h3>Pendências de aprovação</h3>{standalone&&<small>O que precisa de atenção agora.</small>}</div></div>{!standalone&&<span aria-label={!hasData?'Pendências ainda não consultadas':undefined}>{hasData?pending.length+' pendente(s)':'—'}</span>}</div>
 {pending.length===0?<p className="ti-shipment-empty">{hasData?'Nenhuma conferência aguardando aprovação.':'Aguardando uma consulta válida para confirmar as pendências.'}</p>:<div className="ti-shipment-pending-list">{pending.map(item=><ShipmentCard key={item.id} compact={standalone} record={item} date={item.createdAt&&Number.isFinite(Date.parse(item.createdAt))?formatDate.format(new Date(item.createdAt)):'Data indisponível'}>{management&&<><label>Justificativa para recusar<textarea minLength={8} maxLength={400} value={reasons[item.id]||''} onChange={e=>setReasons(old=>({...old,[item.id]:e.target.value}))}/></label><div className="receiving-actions"><button type="button" disabled={busy} onClick={()=>askDecision(item,true)}>Revisar e aprovar entrega</button><button type="button" disabled={busy||(reasons[item.id]||'').trim().length<8} onClick={()=>askDecision(item,false)}>Recusar entrega</button></div></>}</ShipmentCard>)}</div>}{standalone&&<p className="rc-footnote">O estoque só muda após a aprovação da conferência.</p>}</section>
 <section className="ti-shipment-history" aria-label="Histórico de recebimentos" data-history-known={hasData}><TriamicciHistory title="Histórico de recebimentos" records={completed}
 getId={r=>r.id} getDate={r=>r.createdAt} getTitle={r=>r.supplier||r.lines?.map(l=>l.productName).join(', ')||'Entrega'}
 getDescription={r=>r.status==='approved'?'Aprovada':'Recusada'}
 getPerson={r=>r.inspectedByName||r.createdByName||''}
 getSearchText={r=>r.lines?.map(line=>[line.productName,line.lot].filter(Boolean).join(' ')).join(' ')}
 renderRecord={(record,date)=><ShipmentCard compact={standalone} record={record} date={date}/>}
 loading={!hasData&&!listError} empty={hasData?'Nenhuma entrega concluída nesse período.':'Histórico indisponível. Nenhuma ausência de entregas foi confirmada.'}/>
 {cursor&&<button className="ti-shipment-more" type="button" disabled={busy} onClick={()=>load(true).catch(e=>setListError(e.message))}>Carregar entregas anteriores</button>}</section>
 </div>
 <ConfirmSheet open={!!decision} title={decision?.approved?'Aprovar conferência':'Recusar conferência'} description={decision?.approved?'Confirmar a entrada no estoque de '+decision?.items+' item(ns) da entrega '+decision?.supplier+'? A aprovação altera o saldo físico.':'A entrega '+decision?.supplier+' será recusada sem alterar o estoque. Justificativa: '+(decision?.reason||'')} confirmLabel={decision?.approved?'Aprovar e registrar entrada':'Confirmar recusa'} tone={decision?.approved?'primary':'danger'} busy={busy} error={error} onCancel={()=>{if(!busy)setDecision(null)}} onConfirm={confirmDecision}/>
 </section>;
}
