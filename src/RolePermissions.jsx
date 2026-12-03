import React,{Fragment,useEffect,useId,useRef,useState} from 'react';
import {Check,Clock3,History,LockKeyhole,Minus,Search,ShieldCheck,ChevronDown} from 'lucide-react';
import {ROLE_ACTIONS,PROFILE_NAMES,profileCan,canCustomize,applyRoleChanges,roleChanges} from '../server/permissions/role-controls.js';
import {requestJson} from './api-client.js';
import ConfirmSheet from './ConfirmSheet.jsx';
import './role-permissions.css';

const roles=Object.keys(PROFILE_NAMES);
const modules=[...new Set(ROLE_ACTIONS.map(a=>a.group))];
const actions=new Map(ROLE_ACTIONS.map(a=>[a.id,a]));
const lower=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const request=(action,extra={})=>requestJson('/api/members/manage',{module:'roleControls',action,...extra},{sessionMessage:'Faça login novamente.',formatError:d=>d.message||'Não foi possível consultar as permissões.'});
const label=(allowed,row)=>!allowed?'Não pode':row.review?'Fluxo com revisão':'Pode fazer';
function Badge({allowed,row,locked=false}){
 const Icon=locked?LockKeyhole:!allowed?Minus:row.review?Clock3:Check;
 return <span className={'rp-badge '+(!allowed?'rp-no':row.review?'rp-review':'rp-yes')}><Icon size={13} aria-hidden="true"/>{label(allowed,row)}</span>;
}
function dateLabel(value){
 return value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(value)):'Data não informada';
}

export default function RolePermissions({unitId}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [role,setRole]=useState('auxiliar'),[query,setQuery]=useState(''),[group,setGroup]=useState(''),[editing,setEditing]=useState(false);
 const [openGroups,setOpenGroups]=useState(['Estoque']),[draft,setDraft]=useState([]),[expanded,setExpanded]=useState(null),[pending,setPending]=useState(null),[busy,setBusy]=useState(false),[confirmError,setConfirmError]=useState('');
 const refreshId=useRef(0),mutation=useRef(false);
 const detailId=useId();
 const load=async()=>{
  const id=++refreshId.current;
  setLoading(true);setError('');
  try{const next=await request('list');if(refreshId.current===id)setData(next)}
  catch(e){if(refreshId.current===id)setError(e.message)}
  finally{if(refreshId.current===id)setLoading(false)}
 };
 useEffect(()=>{load();return()=>{refreshId.current++}},[unitId]);
 const filtered=modules.map(g=>({group:g,items:ROLE_ACTIONS.filter(a=>a.group===g&&(!group||group===g)&&lower(a.name+' '+a.help).includes(lower(query.trim())))})).filter(x=>x.items.length);
 const overrides=data?.overrides||{};
 const draftOverrides=draft.length?applyRoleChanges(overrides,draft):overrides;
 const changes=roleChanges(overrides,draftOverrides);
 const toggle=(id,allowed)=>setDraft(prev=>{
  const rest=prev.filter(x=>x.role!==role||x.id!==id);
  return allowed===profileCan(role,id,overrides)?rest:[...rest,{role,id,allowed}];
 });
 const cancelEdit=()=>{setEditing(false);setDraft([]);setNotice('')};
 const confirmRestore=entry=>{setConfirmError('');setPending({restore:entry.revision,delta:roleChanges(overrides,entry.overrides||{})})};
 const submit=async()=>{
  if(!pending||mutation.current)return;
  mutation.current=true;setBusy(true);setConfirmError('');setNotice('');
  try{
   const result=pending.restore!==undefined?await request('restore',{baseRevision:data.revision,restoreRevision:pending.restore,confirm:true}):
    await request('apply',{baseRevision:data.revision,changes:draft,confirm:true});
   setData(prior=>({...prior,revision:result.revision,overrides:result.overrides}));
   setNotice(pending.restore!==undefined&&result.changed?'Versão restaurada.':result.message);
   setPending(null);setEditing(false);setDraft([]);await load();
  }catch(e){setConfirmError(e.message)}
  finally{mutation.current=false;setBusy(false)}
 };
 const rolePicker=<label className="rp-role-picker"><span>Perfil</span><select aria-label="Perfil" value={role} onChange={e=>setRole(e.target.value)}>{roles.map(r=><option key={r} value={r}>{PROFILE_NAMES[r]}</option>)}</select></label>;
 const state=(row,r)=>profileCan(r,row.id,editing?draftOverrides:overrides);
 const detail=(row,surface)=>expanded===row.id&&<p id={detailId+surface} className="rp-detail">{row.help}</p>;
 const rowButton=(row,surface)=> <button type="button" className="rp-action-title" aria-expanded={expanded===row.id} aria-controls={expanded===row.id?detailId+surface:undefined} onClick={()=>setExpanded(expanded===row.id?null:row.id)}>{row.name}</button>;
 const actionControl=(row)=>{
  const allowed=state(row,role);
  if(editing&&canCustomize(role,row.id))return <select aria-label={row.name} value={allowed?'allow':'deny'} onChange={e=>toggle(row.id,e.target.value==='allow')}>
   <option value="allow">{row.review?'Permitir com revisão':'Permitir'}</option><option value="deny">Bloquear</option></select>;
  return <Badge row={row} allowed={allowed} locked={editing}/>;
 };
 return <div className={'rp'+(editing?' rp-editing':'')}>
  <header className="rp-heading">
   <div className="rp-title"><span className="rp-icon"><ShieldCheck aria-hidden="true" size={22}/></span><div><h1>Perfis e permissões</h1><p>Veja o que cada perfil pode fazer nesta unidade.</p></div></div>
   {data?.canEdit&&!editing&&<button className="rp-primary" type="button" onClick={()=>{setEditing(true);setNotice('');setGroup('');setQuery('')}}>Editar permissões</button>}
  </header>
  {notice&&<p className="rp-status" role="status">{notice}</p>}
  {error&&<div className="rp-danger" role="alert">{error} <button type="button" onClick={()=>{cancelEdit();load()}}>Recarregar</button></div>}
  {!data&&loading&&<p role="status" className="rp-panel">Consultando permissões…</p>}
  {data&&<section className="rp-panel" aria-label="Quadro de acessos">
   <div className="rp-panel-top"><div><h2>{editing?'Configurar perfil':'Quadro de acessos'}</h2><p>{editing?'Aplique as mudanças somente depois de revisar.':'Selecione uma ação para entender a regra.'}</p></div>
    <span className="rp-mode">{editing?'Modo edição':<><LockKeyhole aria-hidden="true" size={13}/> Somente leitura</>}</span></div>
   <div className="rp-filters">{rolePicker}<label className="rp-search"><Search size={17} aria-hidden="true"/><input type="search" placeholder="Buscar ação" aria-label="Buscar ação" value={query} onChange={e=>{setExpanded(null);setQuery(e.target.value)}}/></label>
    <select aria-label="Filtrar por módulo" value={group} onChange={e=>{setExpanded(null);setGroup(e.target.value)}}><option value="">Todos os módulos</option>{modules.map(g=><option key={g}>{g}</option>)}</select>
   </div>
   {!editing&&!!filtered.length&&<div className="rp-matrix"><table aria-label="Comparar os cinco perfis"><thead><tr><th scope="col">Ação</th>{roles.map(r=><th key={r} scope="col">{PROFILE_NAMES[r]}</th>)}</tr></thead><tbody>
    {filtered.map(g=><Fragment key={g.group}><tr className="rp-module"><th scope="row" colSpan={6}>{g.group}</th></tr>{g.items.map(row=><Fragment key={row.id}><tr><th scope="row">{rowButton(row,'table')}</th>{roles.map(r=><td key={r}><Badge row={row} allowed={state(row,r)}/></td>)}</tr>{expanded===row.id&&<tr><td colSpan={6}>{detail(row,'table')}</td></tr>}</Fragment>)}</Fragment>)}
   </tbody></table></div>}
   <div className="rp-cards">{filtered.map(g=>{
    const open=!!query.trim()||!!group||openGroups.includes(g.group);
    return <section key={g.group} className="rp-card"><button className="rp-card-title" type="button" aria-expanded={open} onClick={()=>{setExpanded(null);setOpenGroups(curr=>curr.includes(g.group)?curr.filter(s=>s!==g.group):[...curr,g.group])}}><strong>{g.group}</strong><span>{g.items.length} {g.items.length===1?'ação':'ações'} <ChevronDown size={17} aria-hidden="true"/></span></button>
     {open&&g.items.map(row=><div className="rp-action" key={row.id}><div>{rowButton(row,'cards')}{editing&&!canCustomize(role,row.id)&&<small>Regra protegida</small>}</div>{actionControl(row)}{detail(row,'cards')}</div>)}
    </section>
   })}</div>
   {!filtered.length&&<p className="rp-info">Nenhuma ação corresponde aos filtros.</p>}
   {editing&&<div className="rp-footer"><span>{changes.length} {changes.length===1?'alteração não aplicada':'alterações não aplicadas'}</span><button type="button" className="rp-secondary" onClick={cancelEdit}>Cancelar</button><button type="button" className="rp-primary" disabled={!changes.length||loading} onClick={()=>{setConfirmError('');setPending({delta:changes})}}>Revisar alterações</button></div>}
  </section>}
  {data&&!editing&&<details className="rp-history">
   <summary><History size={18} aria-hidden="true"/> Histórico de permissões <ChevronDown size={16} aria-hidden="true"/></summary>
   {!data.history.length&&<p className="rp-info">Nenhuma configuração foi alterada. A unidade usa as permissões padrão.</p>}
   {data.history.map(event=><div className="rp-revision" key={event.revision}><div><strong>Versão {event.revision}</strong><small>{event.by} · {dateLabel(event.at)}{event.restoredFrom!==null?' · Restauração':''}</small>
    {event.changes.map(c=><small key={c.role+':'+c.id}>{PROFILE_NAMES[c.role]}: {actions.get(c.id)?.name||c.id} · {c.after?'Permitido':'Bloqueado'}</small>)}</div>
    {data.canEdit&&event.revision<data.revision&&<button className="rp-secondary" type="button" onClick={()=>confirmRestore(event)}>Restaurar versão {event.revision}</button>}</div>)}
   {data.canEdit&&data.revision>0&&!!Object.keys(overrides).length&&<div className="rp-revision"><span>Configuração inicial da unidade</span><button className="rp-secondary" type="button" onClick={()=>confirmRestore({revision:0,overrides:{}})}>Restaurar padrão</button></div>}
  </details>}
  <ConfirmSheet open={!!pending} title={pending?.restore===undefined?'Aplicar alterações?':'Restaurar permissões?'} description={pending&&<span className="rp-confirm-copy"><span>Vale para todas as pessoas dos perfis listados em <strong>{unitId}</strong>, incluindo novos vínculos.</span>
   {pending.delta.length?pending.delta.map(c=><span key={c.role+':'+c.id}><strong>{PROFILE_NAMES[c.role]}</strong> · {actions.get(c.id).name}<small>{label(c.before,actions.get(c.id))} → {label(c.after,actions.get(c.id))}</small></span>):<span>Os acessos desta versão já são iguais aos atuais.</span>}</span>}
   confirmLabel={pending?.restore===undefined?'Aplicar alterações':'Restaurar permissões'} busy={busy} error={confirmError} onCancel={()=>{setPending(null);setConfirmError('')}} onConfirm={submit}/>
 </div>;
}
