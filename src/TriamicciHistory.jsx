import {useOperationDay} from './useOperationDay.js';
import {recordDay,inPeriod} from './operation-time.js';
import HistoryPeriod from './HistoryPeriod.jsx';
import React,{useMemo,useState} from 'react';
import {History,ChefHat,Search,ChevronDown,ChevronUp,CalendarDays} from 'lucide-react';
import './triamicci-history.css';
const day=recordDay;
const periods=[['today','Hoje'],['yesterday','Ontem'],['week','7 dias'],['all','Todos'],['custom','Personalizado']];
const stamp=v=>{if(!v)return 'Data indisponível';const d=new Date(v);return Number.isNaN(d.getTime())?'Data indisponível':new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(d)};
export default function TriamicciHistory({title='Histórico',records=[],getId=r=>r.id,getTitle=r=>r.title,getQuantity=()=>'',getBadge,getDate=r=>r.at,getDescription=()=>'',getPerson=r=>r.actorName,renderDetails,renderRecord,getSearchText,empty='Nenhum registro encontrado.',loading=false,defaultPeriod='today',compact=false,operationView=false,types=null,unavailable=false}){
 const [period,setPeriod]=useState(defaultPeriod),[query,setQuery]=useState(''),[expanded,setExpanded]=useState(null),[from,setFrom]=useState(''),[to,setTo]=useState(''),[type,setType]=useState('all');
 const clear=()=>{setQuery('');setType('all');setPeriod(defaultPeriod);setFrom('');setTo('');setExpanded(null);};
 const today=useOperationDay(),yesterday=day(new Date(Date.parse(today+'T12:00:00Z')-86400000));
 const filtered=useMemo(()=>records.filter(r=>{const date=getDate(r),dateKey=day(date),when=date?new Date(date).getTime():NaN;const valid=period==='all'||period==='custom'&&inPeriod(date,from,to)||period==='today'&&dateKey===today||period==='yesterday'&&dateKey===yesterday||period==='week'&&Number.isFinite(when)&&when>=Date.now()-7*86400000&&when<=Date.now();const term=[getTitle(r),getDescription(r),getBadge?.(r),getPerson(r),getSearchText?.(r)].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR');return valid&&(type==='all'||r.kind===type)&&term.includes(query.trim().toLocaleLowerCase('pt-BR'))}),[records,period,query,type,today,yesterday,from,to,getDate,getTitle,getDescription,getBadge,getPerson,getSearchText]);
 const cleanToday=period==='today'&&!query.trim()&&type==='all';
 return <section className={'ti-history-shell'+(compact?' l2-history':'')+(operationView?' six-history':'')} aria-label={title}>
  {operationView?<header className="six-panel-head"><div><h2>{title}</h2><p>Filtre pelo período, pelo tipo de registro ou pelo produto.</p></div></header>:<header className="ti-history-banner"><div><h2><History size={19} aria-hidden="true"/>{title}</h2><small>TRIAMICCI INTELLIGENCE</small></div><ChefHat size={23} aria-hidden="true"/></header>}
  <div className="ti-history-tools"><div className="ti-history-toolbar">{operationView?<div className="six-filters">
   <label className="six-search-field">Buscar no histórico<input aria-label="Buscar registros históricos" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Produto, responsável ou observação"/></label>
   <label>Tipo de operação<select aria-label="Tipo de operação" value={type} onChange={e=>{setType(e.target.value);setExpanded(null)}}><option value="all">Todos</option>{Object.entries(types||{}).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
   <label>Período<select aria-label="Período" value={period} onChange={e=>{setPeriod(e.target.value);setExpanded(null)}}>{periods.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
  </div>:<><div className="ti-history-periods" role="group" aria-label="Período">{periods.map(([value,label])=><button type="button" key={value} className={period===value?'selected':''} aria-pressed={period===value} onClick={()=>setPeriod(value)}>{label}</button>)}</div><label className="ti-history-search"><Search size={16} aria-hidden="true"/><input aria-label="Buscar registros históricos" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar no histórico..."/></label></>}</div>
  {period==='custom'&&<HistoryPeriod from={from} to={to} onFrom={setFrom} onTo={setTo}/>}</div>
  {!loading&&!unavailable&&<p className="ti-history-count" aria-live={operationView?'polite':undefined}>{operationView?<><span className="six-chip">{periods.find(([value])=>value===period)?.[1]||'Período'}</span> {filtered.length} {filtered.length===1?'registro':'registros'}</>:filtered.length+' registro(s) encontrado(s)'}</p>}
  {unavailable?null:loading?<p role="status" className="six-result">Consultando registros...</p>:filtered.length===0?(operationView?
   <div className="six-empty"><span className="six-icon"><History size={20} aria-hidden="true"/></span><strong>{cleanToday?'Nenhum lançamento hoje':'Nenhum registro corresponde aos filtros'}</strong><p>{cleanToday?'Não há movimentações registradas para hoje.':'Escolha outro período ou limpe os filtros para ampliar a consulta.'}</p><div className="six-empty-actions">{period!=='week'&&<button type="button" onClick={()=>{setPeriod('week');setExpanded(null)}}><CalendarDays size={15} aria-hidden="true"/> Ver últimos 7 dias</button>}{!cleanToday&&<button type="button" onClick={clear}>Limpar filtros</button>}</div></div>
   :<p className="ti-history-empty">{empty}</p>):<div className="ti-history-cards">{filtered.map((r,index)=>{const id=getId(r)??index;if(renderRecord)return <React.Fragment key={id}>{renderRecord(r,stamp(getDate(r)))}</React.Fragment>;const isOpen=expanded===id;return <article className="ti-history-card" key={id}>
   <button type="button" className="ti-history-trigger" aria-label={(isOpen?'Fechar':'Ver')+' detalhes de '+getTitle(r)} aria-expanded={isOpen} onClick={()=>setExpanded(isOpen?null:id)}>
    <span className="ti-history-record-title"><strong>{getTitle(r)}</strong>{getQuantity(r)&&<b>{getQuantity(r)}</b>}</span>
    <span className="ti-history-record-meta">{getBadge?.(r)&&<b>{getBadge(r)}</b>}<span>{stamp(getDate(r))}</span></span>
    {getDescription(r)&&<span className="ti-history-record-description">{getDescription(r)}</span>}
    {isOpen?<ChevronUp size={17} aria-hidden="true"/>:<ChevronDown size={17} aria-hidden="true"/>}
   </button>
   {isOpen&&<div className="ti-history-expanded"><div>Responsável: {getPerson(r)||'Não identificado'}</div>{renderDetails?.(r)}</div>}
  </article>})}</div>}
 </section>;
}
