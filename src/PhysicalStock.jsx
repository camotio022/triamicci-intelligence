import {loadCatalogReference} from './catalog-reference-client.js';
import './six-screen-polish.css';
import {History} from 'lucide-react';
import PageHeading from './ui/PageHeading.jsx';
import {historyQuantity} from './operation-time.js';
import {requestJson} from './api-client.js';
import {MANAGEMENT_ROLES} from '../server/permissions/v31-policy.js';
import StockConference from './StockConference.jsx';
import {useUnitLive} from './useUnitLive.js';
import TriamicciHistory from './TriamicciHistory.jsx';
import React,{useCallback,useEffect,useState} from 'react';
import {useFeedback} from './FeedbackProvider.jsx';
import './receiving-experience.css';
import KitchenV3Workflows from './KitchenV3Workflows.jsx';
import PackageConference from './PackageConference.jsx';

async function api(path,action,extra={}){
 return requestJson(path,{action,...extra},{sessionMessage:'Sessão expirada.',formatError:data=>data.message||'Erro de comunicação.'});
}
const fmt=at=>at?new Date(at).toLocaleString('pt-BR'):'—';
const qty=x=>Number(x).toLocaleString('pt-BR',{maximumFractionDigits:3});
const numeric=(s)=>s===''?null:Number(s);
export default function PhysicalStock(props){return props.mode==='count'?<StockConference membership={props.membership} initialProductId={props.initialProductId}/>:<PhysicalOperations {...props}/>;}
function PhysicalOperations({membership,mode='receive',initialProductId=null}){
 const {notify}=useFeedback();
 const [products,setProducts]=useState([]),[catalog,setCatalog]=useState([]),[history,setHistory]=useState({receipts:[],counts:[],outflows:[],transfers:[],productions:[]});
 const [productId,setProductId]=useState(initialProductId||''),[supplier,setSupplier]=useState(''),[weight,setWeight]=useState('');
 const [amount,setAmount]=useState(''),[orderedQuantity,setOrderedQuantity]=useState(''),[pendingId,setPendingId]=useState(null),[reserve,setReserve]=useState(''),[rotation,setRotation]=useState('');
 const [lot,setLot]=useState(''),[expiry,setExpiry]=useState(''),[notes,setNotes]=useState('');
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const [historyReady,setHistoryReady]=useState(false),[historyError,setHistoryError]=useState('');
 const [receiveStep,setReceiveStep]=useState(1);
 const [operational,setOperational]=useState({products:[],orders:[]});
 const [summary,setSummary]=useState(null);
 const [lots,setLots]=useState([]);
 const [more,setMore]=useState({receipts:false,counts:false,outflows:false,transfers:false}),[loadingMore,setLoadingMore]=useState(false);
 const canReceive=MANAGEMENT_ROLES.includes(membership.role);
 const load=useCallback(async(selected=null)=>{
  try{
   const historyRequest=api('/api/operations/stock','list');
   const catalogue=!Array.isArray(selected)||selected.includes('catalog');
   const [p,h,c]=mode==='history'?[null,await historyRequest,null]:await Promise.all([catalogue?loadCatalogReference():null,historyRequest,catalogue?api('/api/catalog/manage','list'):null]);
   if(p)setProducts(p.products||[]);
   if(c)setCatalog(c.catalog||[]);
   setHistory({receipts:h.receipts||[],counts:h.counts||[],outflows:h.outflows||[],transfers:h.transfers||[],productions:h.productions||[]});
   if(mode==='receive'){const d=await api('/api/operations/stock','v3Dashboard');setOperational({products:d.products||[],orders:d.orders||[]});}
   if(mode==='history'){setHistoryReady(true);setHistoryError('');}
   setMore({receipts:!!h.hasMore_receipts,counts:!!h.hasMore_counts,outflows:!!h.hasMore_outflows,transfers:!!h.hasMore_transfers,productions:!!h.hasMore_productions});
  }catch(e){if(mode==='history')setHistoryError(e.message);else setStatus(e.message)}
 },[mode,membership?.unitId,membership?.role]);
 useUnitLive(membership?.unitId,(_initial,changes)=>load(changes),{domains:['stock','catalog','production'],refreshKey:mode});

 useEffect(()=>{if(initialProductId)setProductId(initialProductId)},[initialProductId]);
 useEffect(()=>{
  let active=true;setSummary(null);setLots([]);
  if(!productId)return;
  api('/api/operations/stock','summary',{productId})
   .then(data=>{if(active)setSummary(data.summary)})
   .catch(err=>{if(active)setStatus(err.message)});
  api('/api/operations/stock','lots',{productId})
   .then(data=>{if(active)setLots(data.lots||[])})
   .catch(err=>{if(active)setStatus(err.message)});
  return ()=>{active=false};
 },[productId,history]);
 const loadMore=async()=>{
  const types=['receipts','counts','outflows','transfers','productions'];
  if(loadingMore||!types.some(k=>more[k]))return;
  setLoadingMore(true);
  try{
   const args={};
   for(const key of types){
    if(more[key])args['before_'+key]=history[key].at(-1)?.at;
    else args['skip'+key]=true;
   }
   const h=await api('/api/operations/stock','list',args);
   setHistory(old=>Object.fromEntries(types.map(key=>[key,[...old[key],...(h[key]||[])]])));
   setMore(Object.fromEntries(types.map(key=>[key,!!h['hasMore_'+key]])));
  }catch(e){if(mode==='history')setHistoryError(e.message);else setStatus(e.message)}finally{setLoadingMore(false)}
 };
 const p=products.find(x=>x.id===productId);
 const catalogProduct=catalog.find(x=>x.id===p?.catalogId);
 const physicalUnit=p?.operationalUnitOverride||catalogProduct?.operationalUnit||p?.operationalUnit||(['alcatra-bife','alcatra-cubos','frango-file-120g'].includes(p?.catalogId)?'un':p?.unit||'un');
 const previous=summary?.previous;
 const receivingUnit=p?.receivingUnitOverride||catalogProduct?.receivingUnit||p?.unit||'un';
 const deliveredCommercial=receivingUnit===physicalUnit?Number(amount):receivingUnit==='kg'&&physicalUnit==='un'?Number(weight):null;
 const weightToPieces=receivingUnit==='kg'&&physicalUnit==='un';
 const proteinMismatch=p?.category==='Proteínas'&&physicalUnit!=='un';

 const total=numeric(reserve)!==null&&numeric(rotation)!==null?Number(reserve)+Number(rotation):null;
 const submit=async e=>{
  e.preventDefault();if(busy||!p)return;
  setBusy(true);setStatus('');
  try{
   const requestId=pendingId||crypto.randomUUID();
   if(!pendingId)setPendingId(requestId);
   if(mode==='receive'){
    if(!canReceive)throw Error('Só administrador ou gerente registra recebimentos.');
    await api('/api/operations/stock','receive',{productId,requestId,supplier:supplier.trim(),
     orderedQuantity:Number(orderedQuantity),deliveredWeightKg:weight===''?null:Number(weight),physicalQuantity:Number(amount),
     lot:lot.trim(),expiryDate:expiry,notes:notes.trim()});
    setAmount('');setWeight('');setOrderedQuantity('');setNotes('');setLot('');setExpiry('');
   }else{
    await api('/api/operations/stock','count',{productId,requestId,reserve:Number(reserve),rotation:Number(rotation),notes:notes.trim()});
    setReserve('');setRotation('');setNotes('');
   }
   setPendingId(null);setStatus('Registro salvo no Firebase.');notify(mode==='receive'?'Recebimento registrado com sucesso.':'Contagem registrada com sucesso.','success');
   try{await load()}catch{ /* gravação já confirmada; atualização pode ser repetida */ }
  }catch(e){setStatus(e.message);notify(e.message,'error')}finally{setBusy(false)}
 };
 const rows=(mode==='history'?[
  ...history.receipts.map(x=>({...x,kind:'receive'})),
  ...history.counts.map(x=>({...x,kind:'count'})),
  ...history.outflows.map(x=>({...x,kind:'dispatch'})),
  ...history.transfers.map(x=>({...x,kind:'transfer'})),...history.productions.map(x=>({...x,kind:'production'}))
 ].sort((a,b)=>new Date(b.at||0)-new Date(a.at||0)):mode==='receive'?history.receipts:history.counts)
 .filter(x=>!initialProductId||x.productId===initialProductId||x.kind==='production'&&x.items?.some(i=>i.productId===initialProductId));
 if(mode==='receive')return <section className="receiving-page receiving-audit">{status&&<p role="status">{status}</p>}<KitchenV3Workflows standalone kind="receive" approvedReceipts={history.receipts} products={operational.products} orders={operational.orders} membership={membership} initialProductId={initialProductId} onChange={load} onConfigure={()=>window.dispatchEvent(new CustomEvent('ti-navigate',{detail:'kitchen-v3'}))}/></section>;
 if(mode==='count'&&!canReceive)return <section className="ti-premium-card"><h2>Contagem oficial</h2><p>A contagem física que altera saldos é restrita à gestão. Comunique divergências pela Central de Insumos.</p></section>;
 return <section className={'receiving-page'+(mode==='history'?' l2-history-page':'')}>
  {mode==='history'?<header className="six-heading"><span className="six-icon"><History size={22} aria-hidden="true"/></span><div><h1>Histórico da operação</h1><p>Consulte recebimentos, contagens e movimentações da unidade.</p></div></header>:<>
   <PageHeading className="l2-stock-hero" eyebrow={'CONSULTAS · '+membership.unitId.toUpperCase()} title="Contagem diária — reserva e giro" description="Informe o estoque físico encontrado em cada área; confira o histórico antes de salvar."/>
   <div className="receiving-notice">Cada operação mantém data e responsável. Após a primeira contagem, as movimentações atualizam o saldo. Quantidades antigas sem conferência ficam separadas; lotes com pendência precisam de revisão da gestão.</div>
  </>}
  {mode==='history'?null:mode==='receive'&&!canReceive?<p>Somente administrador ou gerente pode registrar recebimentos.</p>:
  <form className={mode==='receive'?'ti-receive-form':'receiving-card'} onSubmit={submit}>
   {mode==='receive'?<>
    <div className="ti-receive-hero"><div><small>RECEBIMENTO · PASSO A PASSO</small><h2>Conferir mercadoria</h2><p>Selecione o produto e registre a quantidade real. O sistema nunca deve presumir o conteúdo de uma caixa ou pacote.</p></div><span className="ti-receive-progress">Etapa {receiveStep} de 3</span></div>
    <div className="ti-receive-stepbar" aria-label={`Etapa ${receiveStep} de 3`}>{[1,2,3].map(n=><span key={n} className={n<=receiveStep?"active":""}/>)}</div>
    {receiveStep===1&&<section className="ti-receive-stage">
     <h3><span>1</span> Qual mercadoria chegou?</h3>
     <label className="ti-receive-field">Produto recebido<select required value={productId} onChange={e=>{setProductId(e.target.value);setPendingId(null);setStatus('')}}><option value="">Escolher produto da unidade</option>{products.filter(x=>x.status==='active').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
     {p&&<p>Unidade do saldo atualmente configurada: <strong>{physicalUnit}</strong>. Unidade comercial registrada: <strong>{receivingUnit}</strong>.</p>}
     <label className="ti-receive-field">Fornecedor<input required minLength={1} maxLength={160} value={supplier} onChange={e=>{setSupplier(e.target.value);setPendingId(null)}} /></label>
     <button type="button" className="ti-receive-next" disabled={!productId||!supplier.trim()} onClick={()=>setReceiveStep(2)}>Continuar para quantidades</button>
    </section>}
    {receiveStep===2&&<section className="ti-receive-stage">
     <h3><span>2</span> Quanto foi entregue?</h3>
     {p&&summary&&!summary.previous&&<div className="ti-receive-warning" role="status">Ainda não existe uma contagem física inicial deste produto. O recebimento será registrado no histórico, mas não criará automaticamente um saldo físico disponível. Faça a contagem de Reserva e Giro para estabelecer o saldo inicial antes de depender dele nas saídas.</div>}
     {p&&weightToPieces&&<div className="ti-receive-warning" role="status">Pedido em kg e estoque por peças: registre o peso realmente entregue e a contagem efetiva de peças. Não calculamos peças automaticamente a partir de kg.</div>}
     {p&&proteinMismatch&&<div className="ti-receive-warning" role="status">Confira a unidade configurada neste produto. Não modificaremos saldos antigos automaticamente.</div>}
     {p&&receivingUnit!==physicalUnit&&!weightToPieces&&<div className="ti-receive-warning" role="alert">As unidades de compra e estoque são diferentes. A versão atual ainda não possui uma conversão homologada entre elas. Não informe caixas ou pacotes como se fossem kg ou unidades; solicite conferência da unidade antes de registrar.</div>}
     <div className="inventory-fields">
      <label>Quantidade solicitada ({receivingUnit})<input required type="number" min={receivingUnit==='un'?'1':'0.001'} step={receivingUnit==='un'?'1':'0.001'} value={orderedQuantity} onChange={e=>{setOrderedQuantity(e.target.value);setPendingId(null)}}/></label>
      <label>{weightToPieces?'Peças efetivamente recebidas (un)':'Quantidade física recebida ('+physicalUnit+')'}<input required type="number" min={physicalUnit==='un'?'1':'0.001'} step={physicalUnit==='un'?'1':'0.001'} value={amount} onChange={e=>{setAmount(e.target.value);setPendingId(null)}}/></label>
      <label>{weightToPieces?'Peso entregue (kg) — obrigatório':'Peso entregue (kg), se medido'}<input required={weightToPieces} type="number" min="0.001" step="0.001" value={weight} onChange={e=>{setWeight(e.target.value);setPendingId(null)}}/></label>
     </div>
     {deliveredCommercial!==null&&orderedQuantity!==''&&amount!==''&&(receivingUnit===physicalUnit||weight!=='')&&<p>Diferença do pedido: <strong>{qty(deliveredCommercial-Number(orderedQuantity))} {receivingUnit}</strong>.</p>}
     <div className="ti-receive-navigation"><button type="button" className="ti-receive-back" onClick={()=>setReceiveStep(1)}>Voltar</button><button type="button" className="ti-receive-next" disabled={!Number.isFinite(Number(orderedQuantity))||Number(orderedQuantity)<=0||!Number.isFinite(Number(amount))||Number(amount)<=0||(weightToPieces&&(!Number.isFinite(Number(weight))||Number(weight)<=0))||(receivingUnit!==physicalUnit&&!weightToPieces)} onClick={()=>setReceiveStep(3)}>Revisar entrega</button></div>
    </section>}
    {receiveStep===3&&<section className="ti-receive-stage">
     <h3><span>3</span> Conferir e registrar</h3>
     {p?.trackExpiry&&p?.lotTrackingMode!=='per_lot'&&<div className="inventory-fields"><label>Validade da entrega (opcional)<input type="date" value={expiry} onChange={e=>{setExpiry(e.target.value);setPendingId(null)}}/></label></div>}{p?.lotTrackingMode==='per_lot'&&<div className="inventory-fields"><label>Lote<input required maxLength={80} value={lot} onChange={e=>{setLot(e.target.value);setPendingId(null)}}/></label><label>Validade<input required type="date" value={expiry} onChange={e=>{setExpiry(e.target.value);setPendingId(null)}}/></label></div>}
     <label className="ti-receive-field ti-receive-notes">Observações (opcional)<textarea rows={3} maxLength={240} value={notes} onChange={e=>{setNotes(e.target.value);setPendingId(null)}} placeholder="Ex.: caixas conferidas com fornecedor"/></label>
     {p&&<div className="ti-receive-summary"><span>Resumo da entrega</span><b>{p.name}</b><span>{amount||'—'} {physicalUnit} recebidos · pedido de {orderedQuantity||'—'} {receivingUnit}</span><span>Registro vinculado ao responsável e à unidade atual.</span></div>}
     <button type="button" className="ti-receive-back" onClick={()=>setReceiveStep(2)}>Voltar às quantidades</button>
     <button className="ti-receive-primary" type="submit" disabled={busy||!productId||(receivingUnit!==physicalUnit&&!weightToPieces)}>{busy?'Registrando...':'Confirmar recebimento'}</button>
     {status&&<p role="status">{status}</p>}
    </section>}
   </>:<>
    <h2>Registrar contagem</h2>
    <div className="inventory-fields">
     <label>Produto<select required value={productId} onChange={e=>{setProductId(e.target.value);setPendingId(null);setStatus('')}}><option value="">Selecione o produto da unidade</option>{products.filter(x=>x.status==='active').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
     <label>Reserva ({physicalUnit})<input required type="number" min="0" step={physicalUnit==='un'?'1':'0.001'} value={reserve} onChange={e=>{setReserve(e.target.value);setPendingId(null)}}/></label>
     <label>Giro ({physicalUnit})<input required type="number" min="0" step={physicalUnit==='un'?'1':'0.001'} value={rotation} onChange={e=>{setRotation(e.target.value);setPendingId(null)}}/></label>
     <label>Observação<input maxLength={240} value={notes} onChange={e=>{setNotes(e.target.value);setPendingId(null)}}/></label>
    </div>
    {summary&&<p><strong>Última entrega:</strong> {summary.lastDelivery?qty(summary.lastDelivery.physicalQuantity)+' '+summary.lastDelivery.unit+' · '+fmt(summary.lastDelivery.at):'Nenhuma registrada'}. <strong>Entradas desde a contagem anterior:</strong> {summary.entriesSincePrevious===null?'Indisponível':qty(summary.entriesSincePrevious)+' '+summary.unit}. <strong>Saídas registradas:</strong> {summary.exitsSincePrevious===null?'Indisponível':qty(summary.exitsSincePrevious)+' '+summary.unit}.</p>}
    {summary?.complete&&previous&&total!==null&&<p><strong>Diferença física estimada:</strong> {qty(previous.total+summary.entriesSincePrevious-(summary.exitsSincePrevious||0)-total)} {summary.unit}. Essa diferença não é automaticamente venda ou consumo.</p>}
    {summary&&!summary.complete&&<p role="alert">{summary.reason}</p>}
    <p><strong>Total agora:</strong> {total===null?'—':qty(total)+' '+physicalUnit}. <strong>Última contagem:</strong> {previous?qty(previous.total)+' '+summary.unit+' em '+fmt(previous.at):'Não registrada'}</p>
    <button type="submit" disabled={busy||!productId}>{busy?'Salvando...':'Salvar contagem'}</button>
    {status&&<p role="status">{status}</p>}
   </>}
  </form>}
  {(mode==='receive'||mode==='count')&&p&&<PackageConference key={mode+':'+productId} productId={productId} physicalUnit={physicalUnit} mode={mode} canReview={canReceive}/>}
  {mode==='receive'&&p?.lotTrackingMode==='per_lot'&&lots.length>0&&<section className="receiving-card">
   <h2>Lotes recebidos — ordem de validade</h2>
   <p>Recebimentos e saldos disponíveis por lote. Lotes antigos precisam de conciliação administrativa antes da baixa FEFO.</p>
   <div className="receiving-scroll"><table className="receiving-table"><thead><tr><th>LOTE</th><th>VALIDADE</th><th>RECEBIDO</th><th>DISPONÍVEL</th></tr></thead><tbody>
    {lots.map(x=><tr key={x.id}><td>{x.lot}</td><td>{x.expiryDate}</td><td>{qty(x.receivedQuantity)} {x.unit}</td><td>{Number.isFinite(x.availableQuantity)?qty(x.availableQuantity)+' '+x.unit:'A conferir'}</td></tr>)}
   </tbody></table></div>
  </section>}
  <section className={'receiving-card'+(mode==='history'?' six-history-card':'')}>
   {mode==='history'&&historyError&&<p role="alert" className="six-result">{historyError} <button type="button" onClick={load}>Tentar novamente</button></p>}
   <TriamicciHistory compact={mode==='history'} operationView={mode==='history'} loading={mode==='history'&&!historyReady&&!historyError} unavailable={mode==='history'&&!historyReady&&Boolean(historyError)} types={mode==='history'?{receive:'Recebimento',count:'Contagem',dispatch:'Saída',transfer:'Transferência',production:'Produção'}:null} title={mode==='history'?'Movimentações':'Histórico de operações'} records={rows}
    getTitle={r=>r.productName||r.recipeName||(r.productId?'Produto · '+r.productId:'Produto sem identificação no registro')} getDate={r=>r.at}
    getBadge={r=>({receive:'Recebimento',count:'Contagem',dispatch:'Saída',transfer:'Transferência',production:'Produção'})[r.kind]||'Operação'}
    getQuantity={r=>historyQuantity(r.kind==='receive'?r.physicalQuantity:r.kind==='count'?(r.total??(Number.isFinite(r.reserve)&&Number.isFinite(r.rotation)?r.reserve+r.rotation:null)):r.kind==='production'?r.portions:r.quantity,r.kind==='production'?r.outputUnit||'porcao':r.unit)}
    getDescription={r=>r.kind==='count'?qty(r.reserve)+' Reserva · '+qty(r.rotation)+' Giro':r.kind==='transfer'?r.from+' → '+r.to:''}
    getPerson={r=>r.actorName||r.actorUid} renderDetails={r=><div>Tipo: {({receive:'Recebimento',count:'Contagem',dispatch:'Saída',transfer:'Transferência',production:'Produção'})[r.kind]||'Operação'} · ID: {r.id}{(r.productNameSource||r.actorNameSource)&&<p>Nome consultado no cadastro atual; o registro original foi preservado.</p>}</div>}
    empty="Nenhum registro encontrado para o período."/>
   {(more.receipts||more.counts||more.outflows||more.transfers||more.productions)&&<button type="button" onClick={loadMore} disabled={loadingMore}>{loadingMore?'Carregando...':'Carregar registros anteriores'}</button>}
   {mode==='history'&&<details className="six-guide"><summary>Como o histórico calcula os saldos</summary><p>Cada operação mantém data e responsável. Após a primeira contagem, as movimentações atualizam o saldo. Quantidades antigas sem conferência ficam separadas; lotes com pendência precisam de revisão da gestão.</p></details>}
  </section>
 </section>;
}
