import DataState from './ui/DataState.jsx';
import PageHeading from './ui/PageHeading.jsx';
import {requestJson} from './api-client.js';
import {productMatches} from '../server/operations/configured-product.js';
import {PRODUCT_BASIC_UNITS} from '../server/operations/unit-engine.js';
import {apiFetch} from './api-fetch.js';
import {useViewState} from './useViewState.js';
import {readViewCache,writeViewCache} from './fastCache.js';
import {useUnitLive} from './useUnitLive.js';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {restaurantDay} from '../server/schedules/restaurant-today.js';
import { sessionAuth as auth } from './firebase.js';
import {useFeedback} from './FeedbackProvider.jsx';
import StockMovements from './StockMovements.jsx';
import PreparedProductForm from './PreparedProductForm.jsx';
import CatalogPicker from './CatalogPicker.jsx';
import CatalogV2Review from './CatalogV2Review.jsx';
import OperationalCatalogSetup from './OperationalCatalogSetup.jsx';
import ProductDetails from './ProductDetails.jsx';
import MeasurementEditor from './MeasurementEditor.jsx';
import './catalog-admin-v41.css';
import './catalog-audit.css';
import {CircleAlert, Package, Plus, RefreshCw, Search, Settings2, SlidersHorizontal} from 'lucide-react';
import {isManagement} from '../server/permissions/v31-policy.js';

const categories = ['Preparações','Proteínas','Hortifruti','Laticínios','Mercearia','Congelados','Bebidas','Limpeza','Descartáveis','Outros'];
const units = PRODUCT_BASIC_UNITS;
const blank = {name:'',category:'Proteínas',unit:'kg',minStock:'0',trackExpiry:false,status:'active'};
async function call(action, payload={}) {
 return requestJson('/api/products/manage',{action,...payload},{sessionMessage:'Sessão expirada.',formatError:data=>data.message || 'Erro ao consultar catálogo.'});
}
import {balancePresentation} from './operation-time.js';
const catalogTools=[
 {id:'packages',title:'Embalagens'},
 {id:'setup',title:'Configurar 56 produtos'},
 {id:'review',title:'Revisão avançada'},
];
const countOptions=[['all','Todas as contagens'],['today','Contados hoje'],['previous','Contados antes'],['uncounted','Sem contagem']];
function CatalogBalance({product:p}){
 const b=p.physicalBalance;
 const presentation=balancePresentation(b);
 const unit=b?.unit||p.physicalUnit||p.unit;
 if(!b||!presentation.counted){
  return <><strong>Sem contagem física</strong>{b?<small>{presentation.title}: {b.total??'—'} {unit} · Reserva {b.reserve??'—'} · Giro {b.rotation??'—'}</small>:
   p.quantity!=null&&<small>Saldo legado: {p.quantity} {p.unit}</small>}</>;
 }
 return <><strong>{b.total??'—'} {unit}</strong><small>{presentation.title} · Reserva {b.reserve??'—'} {unit} · Giro {b.rotation??'—'} {unit}</small></>;
}
function CatalogStatus({product:p}){
 const b=p.physicalBalance;
 const minimum=Number(p.minStock);
 const presentation=balancePresentation(b);
 const minimumRisk=p.status==='active'&&presentation.counted&&!presentation.estimated&&b?.quality!=='PARTIAL_LOCATION_COUNT'&&b?.unit===p.unit&&Number.isFinite(b?.total)&&minimum>0&&b.total<minimum;
 return <span className={'cat-pill '+(minimumRisk?'cat-warning':p.status==='active'?'cat-success':'')}>{minimumRisk?'Abaixo do mínimo':p.status==='active'?'Ativo':'Inativo'}</span>;
}
export default function Inventory({membership,mode='stock',onAction,onNavigate}) {
 const {notify}=useFeedback();
 const [hasData,setHasData]=useState(false);
  const cachedProducts=useMemo(()=>readViewCache(auth.currentUser?.uid,membership.unitId,'inventory-products'),[membership.unitId]);
  const [products,setProducts] = useState(()=>Array.isArray(cachedProducts)?cachedProducts:[]);
  const [loading,setLoading] = useState(()=>!Array.isArray(cachedProducts));
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [search,setSearch]=useViewState('Inventory.jsx:search',membership.unitId,'');
  const [countFilter,setCountFilter]=useViewState('Inventory.jsx:countFilter',membership.unitId,'all');
  const [today,setToday]=useState(()=>restaurantDay());
  useEffect(()=>{const timer=setInterval(()=>setToday(restaurantDay()),60000);return()=>clearInterval(timer)},[]);
  const [form,setForm] = useState(blank);
  const [editing,setEditing] = useState(null);
  const [saving,setSaving] = useState(false);
  const [detailId,setDetailId] = useState(null);
 const [catalogArea,setCatalogArea]=useState('products');
 const [creatingPrepared,setCreatingPrepared]=useState(false);
 const [filtersOpen,setFiltersOpen]=useState(false);
 const editHeading=useRef(null);
 const editTrigger=useRef(null);
 useEffect(()=>{if(editing)editHeading.current?.focus()},[editing]);
  const canEdit = isManagement(membership.role);
  const administration = mode === 'catalog';
  const load = useCallback(async (silent=false) => {
    if(!silent)setLoading(true);setError('');
    try { const data = await call('list');const fresh=data.products||[];setProducts(fresh);writeViewCache(auth.currentUser?.uid,membership.unitId,'inventory-products',fresh);setHasData(true); }
    catch(e) {setError(e.message);return false;}
    finally {setLoading(false);}
  },[membership.unitId]);
 useUnitLive(membership?.unitId,initial=>load(!initial),{domains:['stock','catalog']});

  const countDay=p=>{const at=p.physicalBalance?.at;if(!at)return null;const date=new Date(at);return Number.isNaN(date.getTime())?null:restaurantDay(date)};
  const countState=p=>!countDay(p)?'uncounted':p.physicalBalance?.quality==='PARTIAL_LOCATION_COUNT'?'partial':'counted';
  const states=products.reduce((acc,p)=>{acc[countState(p)]++;return acc},{uncounted:0,partial:0,counted:0});
  const visible=useMemo(()=>products.filter(p=>{
   if(!productMatches(p,search))return false;
   const day=countDay(p);
   return countFilter==='all'||countFilter==='today'&&day===today||countFilter==='previous'&&Boolean(day)&&day!==today||countFilter==='uncounted'&&!day||countFilter==='partial'&&countState(p)==='partial'||countFilter==='counted'&&countState(p)==='counted';
  }).sort((a,b)=>countFilter==='all'?String(b.physicalBalance?.at||'').localeCompare(String(a.physicalBalance?.at||''))||a.name.localeCompare(b.name,'pt-BR'):a.name.localeCompare(b.name,'pt-BR')),[products,search,countFilter,today]);
  const edit = (p,event) => {editTrigger.current=event?.currentTarget;setEditing(p);setForm({name:p.name,category:p.category,unit:p.unit,minStock:String(p.minStock),trackExpiry:p.trackExpiry,status:p.status});setNotice('');};
  const cancel = () => {const trigger=editTrigger.current;editTrigger.current=null;setEditing(null);setForm(blank);trigger?.focus();};
 const openCatalogArea=area=>{setCatalogArea(area);setCreatingPrepared(false);cancel();};
 const refreshCatalog=()=>{apiFetch.clearCache();load();};
  const save = async event => {
    event.preventDefault();if(saving) return;
    const minimum = Number(form.minStock);
    if (!form.name.trim() || !form.category.trim() || !Number.isFinite(minimum) || minimum < 0) {
      setNotice('Preencha os campos corretamente.');return;
    }
    setSaving(true);setNotice('');
    try {
      const payload={name:form.name.trim(),category:form.category.trim(),unit:form.unit,
        minStock:minimum,trackExpiry:form.trackExpiry};
      const result=await call(editing?'update':'create',editing?{...payload,productId:editing.id,status:form.status}:payload);
      setNotice(result.message);notify(result.message,'success');cancel();await load();
    } catch(e) {setNotice(e.message);notify(e.message,'error');}
    finally {setSaving(false);}
  };
  const set = (field,value) => setForm(old=>({...old,[field]:value}));
  const detail=products.find(p=>p.id===detailId);
  useEffect(()=>{if(!detailId)return;const previous=document.activeElement;const handle=e=>{if(e.key==='Escape')setDetailId(null)};document.addEventListener('keydown',handle);return()=>{document.removeEventListener('keydown',handle);previous?.focus?.()}},[detailId]);
  if(!hasData)return <DataState title="Catálogo e estoque" error={error} onRetry={()=>{apiFetch.clearCache();load()}}/>;
 return <section className={"inventory-page"+(administration?" cat-audit":" l2-stock-physical")}>
    {administration?<header className="cat-panel cat-hero">
      <div className="cat-hero-row"><div><p className="cat-kicker">Administração · {membership.unitName||membership.unitLabel||membership.unitId}</p><h1>Gestão de Insumos</h1><p>Encontre, revise e configure os insumos da unidade.</p></div>
      <button className="cat-button cat-refresh" type="button" onClick={refreshCatalog} disabled={loading} aria-busy={loading}><RefreshCw size={16} aria-hidden="true"/>{loading?'Atualizando…':'Atualizar'}</button></div>
      <div className="cat-hero-summary" aria-label="Resumo dos insumos"><span className="cat-pill">{products.length} cadastrados</span><span className="cat-pill cat-success">{products.filter(p=>p.status==='active').length} ativos</span><span className="cat-pill">{products.filter(p=>p.trackExpiry).length} com controle de validade</span></div>
    </header>:<PageHeading className="l2-stock-hero" eyebrow={"CONSULTA · "+membership.unitId.toUpperCase()} title="Estoque físico da cozinha" description="Consulte a última contagem de Giro e Reserva e o saldo após movimentações. Sem contagem não significa zero." actions={<button className="l2-stock-refresh" type="button" onClick={refreshCatalog} disabled={loading}><RefreshCw size={16} aria-hidden="true"/>{loading?'Atualizando…':'Atualizar'}</button>}/>}
    {!administration&&<nav className="inventory-actions" aria-label="Ações do estoque"><button type="button" onClick={()=>onNavigate?.('kitchen-v3')}>Registrar movimentação</button><button type="button" onClick={()=>onNavigate?.('daily-inventory')}>Investigar diferenças</button></nav>}
    {!administration&&<div className="ti-stock-overview" aria-label="Resumo do estoque">{[['counted','Com contagem física'],['partial','Contagem parcial'],['uncounted','Sem contagem']].map(([id,label])=><button key={id} type="button" aria-pressed={countFilter===id} onClick={()=>setCountFilter(id)}><strong>{states[id]}</strong><span>{label}</span></button>)}</div>}
    {!administration&&<p className="ti-stock-day-label"><strong>Hoje · {new Date(today+"T12:00:00Z").toLocaleDateString("pt-BR",{timeZone:"UTC"})}</strong> · O saldo inclui as movimentações registradas. A data indica a última contagem; confira antes de usar como quantidade física atual.</p>}
    {administration&&catalogArea!=='products'&&<button type="button" className="cat-button cat-back" onClick={()=>openCatalogArea('products')}>‹ Voltar aos produtos</button>}
    {administration&&catalogArea==='setup'&&canEdit&&<section className="ti-catalog-v41-pane"><OperationalCatalogSetup onActivated={load} /></section>}
    {administration&&catalogArea==='packages'&&canEdit&&<MeasurementEditor products={products}/>}
    {administration && catalogArea==='review' && membership.role === 'admin' && <section className="ti-catalog-v41-pane"><h2>Revisão técnica do catálogo</h2><CatalogV2Review /></section>}
    {administration && catalogArea==='attach' && canEdit && <section className="ti-catalog-v41-pane"><h2>Adicionar ao catálogo da unidade</h2><button type="button" onClick={()=>setCreatingPrepared(true)}>Cadastrar insumo preparado</button>{creatingPrepared&&<PreparedProductForm key={membership.unitId} products={products} call={(_,action,payload)=>call(action,payload)} onCancel={()=>setCreatingPrepared(false)} onCreated={async p=>{setCreatingPrepared(false);setNotice(`${p.name} disponível no catálogo. Nenhum saldo foi lançado.`);await load();}}/>}<CatalogPicker onAttached={load} isAdmin={membership.role === 'admin'} /></section>}
    {administration && catalogArea==='products' && canEdit && editing && <form className="inventory-form" onSubmit={save}>
      <h2 ref={editHeading} tabIndex={-1}>{editing?'Editar insumo':'Cadastrar insumo'}</h2>
      <div className="inventory-fields">
        <label>Nome do insumo<input required maxLength={100} minLength={2} value={form.name} disabled={Boolean(editing)} onChange={e=>set('name',e.target.value)} placeholder="Ex.: Peito de frango"/></label>
        <label>Categoria<select value={form.category} disabled={Boolean(editing?.catalogId)} onChange={e=>set('category',e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Unidade de medida<select value={form.unit} disabled={Boolean(editing?.catalogId||editing?.source==='internal')} onChange={e=>set('unit',e.target.value)}>{units.map(u=><option key={u}>{u}</option>)}</select></label>
        <label>Estoque mínimo<input required type="number" min="0" max="100000000" step="any" value={form.minStock} onChange={e=>set('minStock',e.target.value)}/></label>
        {editing && <label>Situação<select value={form.status} onChange={e=>set('status',e.target.value)}><option value="active">Ativo</option><option value="inactive">Inativo</option></select></label>}
      </div>
      <label className="inventory-check"><input type="checkbox" checked={form.trackExpiry} disabled={Boolean(editing?.catalogId||editing?.source==='internal')} onChange={e=>set('trackExpiry',e.target.checked)}/> Exigir controle de lote e validade nas futuras entradas</label>
      <div className="inventory-actions"><button type="submit" disabled={saving}>{saving?'Salvando...':editing?'Salvar alterações':'Cadastrar insumo'}</button>{editing && <button type="button" className="inventory-cancel" onClick={cancel} disabled={saving}>Cancelar</button>}</div>
      {notice && <p role="status">{notice}</p>}
    </form>}
    {!administration&&<>
    <div className="inventory-list-header"><h2>Produtos da cozinha</h2></div>
    <label className="inventory-search">Buscar insumo<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome ou categoria"/></label>
    </>}
    {!administration&&<div className="ti-stock-filters" role="group" aria-label="Filtrar contagens">{[["all","Todos"],["today","Contados hoje"],["previous","Contados antes"],["uncounted","Sem contagem"],...(countFilter==='counted'?[["counted","Com contagem física"]]:countFilter==='partial'?[["partial","Contagem parcial"]]:[])].map(([id,label])=><button key={id} type="button" className={countFilter===id?"active":""} aria-pressed={countFilter===id} onClick={()=>setCountFilter(id)}>{label}</button>)}</div>}
    {error && <p role="alert">{error}</p>}
    {!administration&&<div className="ti-stock-list" aria-label="Estoque por produto">
     {visible.map(p=>{const u=p.physicalBalance?.unit||p.physicalUnit||p.unit;const presentation=balancePresentation(p.physicalBalance);const counted=presentation.counted;
      const mismatch=counted&&p.physicalUnit&&p.physicalBalance.unit&&p.physicalBalance.unit!==p.physicalUnit;
      const when=countDay(p);
      return <button className={"ti-stock-item"+(when===today?" ti-stock-item-today":"")} key={p.id} type="button" onClick={()=>setDetailId(p.id)} aria-label={"Ver detalhes de "+p.name}>
       <span className="ti-stock-item-main"><strong>{p.name}</strong><small>{p.category} · {when===today?"Contado hoje":when?"Última contagem: "+new Date(p.physicalBalance.at).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Sem contagem física"}</small>
        {counted&&<span className="ti-stock-split"><span>Reserva <b>{p.physicalBalance.reserve??'—'} {u}</b></span><span>Giro <b>{p.physicalBalance.rotation??'—'} {u}</b></span></span>}
        {when&&when!==today&&<small className="ti-focus-warning">Contagem anterior a hoje · conferir data</small>}
        {mismatch&&<small className="ti-stock-unit-warning">Unidade da contagem difere do cadastro · conferir</small>}
       </span>
       <span className="ti-stock-item-total"><strong>{counted?(p.physicalBalance.total??'—')+' '+u:'Sem contagem'}</strong><small className={when===today&&countState(p)==='counted'?"ti-stock-green":""}>{counted?presentation.title:p.physicalBalance?.total!=null?`${presentation.title}: ${p.physicalBalance.total} ${u}`:p.quantity!=null?`Saldo legado: ${p.quantity} ${p.unit}`:"Sem saldo anterior informado"}</small></span>
       <span className="ti-stock-item-chevron" aria-hidden="true">›</span>
      </button>;
     })}
     {!loading&&visible.length===0&&<p className="ti-stock-empty">Nenhum insumo corresponde aos filtros. Experimente “Todos”.</p>}
    </div>}
    {detail&&!administration&&<div className="ti-stock-detail-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setDetailId(null)}}><section className="ti-stock-detail-dialog" role="dialog" aria-modal="true" aria-label={"Detalhes de "+detail.name}><button type="button" className="ti-stock-dialog-close" onClick={()=>setDetailId(null)} aria-label="Fechar detalhes">×</button><ProductDetails product={detail} membership={membership} onBack={()=>{setDetailId(null);load()}} onAction={onAction} onRefresh={load}/></section></div>}
    {administration&&catalogArea==='products'&&<section className="cat-panel cat-products" aria-labelledby="cat-products-heading">
      <div className="cat-section-head"><span className="cat-icon"><Package size={19} aria-hidden="true"/></span><div><h2 id="cat-products-heading">Produtos vinculados à unidade</h2><p>Última contagem e saldo anterior não são a mesma coisa.</p></div></div>
      <div className="cat-controls"><label className="cat-search"><Search size={17} aria-hidden="true"/><input aria-label="Buscar insumo" type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar por nome ou categoria"/></label>
        <button type="button" className="cat-button" aria-expanded={filtersOpen} aria-controls="cat-count-filters" onClick={()=>setFiltersOpen(x=>!x)}><SlidersHorizontal size={15} aria-hidden="true"/>Filtros{countFilter!=='all'?' (1)':''}</button>
        {canEdit&&<button type="button" className="cat-button cat-primary" onClick={()=>openCatalogArea('attach')}><Plus size={16} aria-hidden="true"/>Adicionar produtos</button>}
      </div>
      <div id="cat-count-filters" className="cat-filters" hidden={!filtersOpen}>
        <fieldset><legend>Filtrar contagens</legend>{countOptions.map(([id,label])=><button type="button" key={id} aria-pressed={countFilter===id} className="cat-button" onClick={()=>setCountFilter(id)}>{label}</button>)}</fieldset>
      </div>
      <table className="cat-table" role="table" aria-label="Produtos cadastrados">
       <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Insumo</th><th scope="col" role="columnheader">Contagem / saldo</th><th scope="col" role="columnheader">Mínimo</th><th scope="col" role="columnheader">Validade</th><th scope="col" role="columnheader">Situação</th>{canEdit&&<th scope="col" role="columnheader"><span className="cat-sr">Ação</span></th>}</tr></thead>
       <tbody role="rowgroup">{visible.map(p=><tr role="row" key={p.id}>
        <th role="rowheader" scope="row" className="cat-item-name"><span className="cat-item-ident"><span className="cat-mark" aria-hidden="true">{p.name.slice(0,2).toLocaleUpperCase('pt-BR')}</span><span><strong>{p.name}</strong><small>{p.category}</small></span></span></th>
        <td role="cell" className="cat-item-balance"><CatalogBalance product={p}/></td>
        <td role="cell" className="cat-item-min"><span className="cat-mobile-label">Mínimo: </span>{p.minStock} {p.unit}</td>
        <td role="cell" className="cat-item-expiry"><span className="cat-mobile-label">Validade: </span>{p.trackExpiry?'Controlada':'Não exigida'}</td>
        <td role="cell" className="cat-item-status"><CatalogStatus product={p}/></td>
        {canEdit&&<td role="cell" className="cat-item-edit"><button type="button" className="cat-button" aria-label={'Editar '+p.name} onClick={event=>edit(p,event)}>Editar</button></td>}
       </tr>)}</tbody>
      </table>
      {!loading&&!error&&visible.length===0&&<p className="cat-empty"><CircleAlert size={16} aria-hidden="true"/>Nenhum insumo encontrado.</p>}
    </section>}
    {administration&&canEdit&&<section className="cat-panel cat-tools" aria-label="Ferramentas do catálogo">
      <div className="cat-section-head"><span className="cat-icon"><Settings2 size={19} aria-hidden="true"/></span><div><h2>Ferramentas do catálogo</h2><p>Ajustes que não fazem parte da consulta diária.</p></div></div>
      <nav aria-label="Áreas do catálogo">{catalogTools.filter(x=>x.id!=='review'||membership.role==='admin').map(area=><button key={area.id} type="button" className="cat-button" aria-current={catalogArea===area.id?'page':undefined} onClick={()=>openCatalogArea(area.id)}>{area.title} <span aria-hidden="true">›</span></button>)}</nav>
    </section>}
    {administration && catalogArea==='review' && <details className="inventory-form"><summary>Movimentações legadas (controle antigo)</summary><p>Este é o fluxo antigo e não atualiza o registro de recebimento e contagem física. Utilize Recebimento para novas entregas da cozinha.</p><StockMovements products={products} membership={membership} onUpdated={load}/></details>}
    {(!administration||catalogArea==='products')&&<p className="inventory-footnote">Quantidades anteriores sem conferência ficam separadas do estoque físico. Para começar a operação, revise o cadastro e registre a primeira contagem.</p>}
  </section>;
}
