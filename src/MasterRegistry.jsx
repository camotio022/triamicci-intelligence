import {defaultStaffAvailability,normalizeStaffName,normalizeStaffEmail,staffIdentityConflict} from '../server/team/master-registry.js';
import {eligibleSkills} from '../server/team/profile-rules.js';
import {sundayFixedWeekday} from '../server/schedules/five-two.js';
import useAppConfirmation from './useAppConfirmation.jsx';
import {requestJson} from './api-client.js';
import {useDialogFocus} from './useDialogFocus.js';
import {useUnitLive} from './useUnitLive.js';
import {useViewState} from './useViewState.js';
import React,{useCallback,useEffect,useState,useRef} from 'react';
import './master-registry.css';
const days=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const states={existing:'Ficha existente',needs_review:'Possível conta existente',ambiguous:'Duplicidade',new:'Sem correspondência'};
async function api(action,extra={}){
 return requestJson('/api/members/manage',{action,...extra},{sessionMessage:'Faça login novamente.',formatError:data=>data.message||'Erro ao consultar cadastro.'});
}
export default function MasterRegistry({membership={}}){
 const {askConfirmation,confirmationSheet}=useAppConfirmation();
 const [query,setQuery]=useViewState('master:query',membership.unitId,''),[statusFilter,setStatusFilter]=useViewState('master:status',membership.unitId,'active');
 const dialog=useRef(null);
 const [legacyId,setLegacyId]=useState(null);
 const [claims,setClaims]=useState([]),[editing,setEditing]=useState(null),[form,setForm]=useState({}),[data,setData]=useState(null),[selected,setSelected]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const refresh=useCallback(async(silent=false)=>{if(!silent)setBusy(true);setError('');try{const v=await api('masterRegistryPreview');setData(v);const claimsData=await api('masterRegistryClaims');setClaims(claimsData.claims||[]);if(!silent)setSelected([])}catch(e){setError(e.message)}finally{setBusy(false)}},[]);

 useUnitLive(membership.unitId,initial=>refresh(!initial),{domains:['team','profile'],refreshKey:membership.role});
 useDialogFocus(dialog,!!editing,()=>{if(!busy)setEditing(null)});
 const selectable=(data?.people||[]).filter(p=>p.state==='new');
 const filteredRegistry=(data?.registry||[]).filter(p=>(statusFilter==='all'||p.status===statusFilter)&&[p.name,p.jobTitle,p.sector,p.shift].some(v=>String(v||'').toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR'))));
 const activate=async()=>{if(!await askConfirmation('Confirmou os 12 colaboradores, cargos, folgas e vínculos? Ativar esta base como fonte de novas escalas?'))return;setBusy(true);setError('');try{const d=await api('masterRegistryActivate',{confirm:true});setNotice(d.message);await refresh()}catch(err){setError(err.message);notifyLocal(err.message)}finally{setBusy(false)}};
 const notifyLocal=message=>setError(message);
 const linkAccount=async(claim)=>{if(!await askConfirmation('Confirmou pessoalmente que esta conta pertence ao colaborador?'))return;setBusy(true);try{const d=await api('masterRegistryLink',{id:claim.registryId,uid:claim.accountUid});setNotice(d.message);await refresh()}catch(e){setError(e.message)}finally{setBusy(false)}};
 const importSelected=async()=>{
  if(!selected.length||!await askConfirmation('Criar '+selected.length+' fichas sem login? Contas já existentes não serão modificadas.'))return;
  setBusy(true);setError('');
  try{const r=await api('masterRegistryImport',{confirm:true,names:selected});setNotice(r.message);await refresh()}catch(e){setError(e.message)}finally{setBusy(false)}
 };
 const reconcileLegacy=async(legacy,person)=>{if(!await askConfirmation('Confirma que '+legacy.name+' e '+person.name+' são a mesma pessoa? Nenhum acesso ou dado profissional será alterado.'))return;setBusy(true);setError('');try{const r=await api('masterRegistryReconcileLegacy',{id:person.id,legacyId:legacy.id,confirm:true});setNotice(r.message);await refresh()}catch(e){setError(e.message)}finally{setBusy(false)}};
 const openCreate=(legacy=null)=>{setLegacyId(legacy?.id||null);setEditing('new');setForm({name:legacy?.name||'',email:legacy?.email||'',jobTitle:legacy?.jobTitle||'',sector:legacy?.sector||'cozinha',shift:'manha',fixedWeekday:1,sundayFixedWeekday:null,status:'active',skills:[],certifications:[],availability:defaultStaffAvailability('manha',null),notes:''});setError('');setNotice('');};
 const openEdit=p=>{setLegacyId(null);setEditing(p.id);setForm({email:p.email||'',availability:p.availability||[],notes:p.notes||'',jobTitle:p.jobTitle||'',sector:p.sector||'cozinha',shift:p.shift||'manha',fixedWeekday:p.fixedWeekday||1,sundayFixedWeekday:sundayFixedWeekday(p)??null,status:p.status||'active',skills:p.skills||[],certifications:p.certifications||[]});setError('');};
 const toggleSkill=(skill)=>setForm(old=>{const skills=old.skills.includes(skill)?old.skills.filter(s=>s!==skill):[...old.skills,skill];return {...old,skills,certifications:old.certifications.filter(s=>skills.includes(s))}});
 const saveEdit=async e=>{e.preventDefault();setBusy(true);setError('');try{const creating=editing==='new';const r=creating?await api('masterRegistryCreate',{staff:form,...(legacyId?{legacyId}:{})}):await api('masterRegistryUpdate',{id:editing,changes:form});setNotice(r.message);setEditing(null);if(creating){setQuery('');setStatusFilter(form.status);}await refresh()}catch(err){setError(err.message)}finally{setBusy(false)}};
 return <section className="ti-planning-card ti-master">
  <div className="ti-master-hero"><p className="ti-master-eyebrow">PESSOAS · GESTÃO</p><h2>Cadastro Mestre</h2><p>Uma única base de colaboradores. Contas de acesso e fichas profissionais são independentes.</p></div>
  <div className="ti-master-directory-heading"><div><p className="ti-master-eyebrow">EQUIPE DA UNIDADE</p><h3>Colaboradores</h3><p>Consulte e edite as fichas da equipe.</p></div><button type="button" className="ti-master-primary" onClick={()=>openCreate()} disabled={busy||!data}>+ Novo colaborador</button></div>
  {data&&!data.activated&&<p role="status" className="ti-master-hint">O Cadastro Mestre ainda não foi ativado como fonte das escalas. Confira a ativação em Importação e vínculos.</p>}
  <div className="ti-master-directory-stats"><span><strong>{(data?.registry||[]).filter(p=>p.status==='active').length}</strong> ativos</span><span><strong>{data?.accounts?.length||0}</strong> contas da unidade</span><span><strong>{(data?.registry||[]).filter(p=>!p.accountUid).length}</strong> sem conta vinculada</span></div>
  <div className="ti-master-filters"><label>Buscar na equipe<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nome, cargo, setor ou turno"/></label><label>Situação<select aria-label="Filtrar por situação" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="active">Ativos</option><option value="inactive">Inativos</option><option value="all">Todos</option></select></label></div>
  <p className="ti-master-result-count" role="status">{filteredRegistry.length} de {data?.registry?.length||0} colaboradores</p>
  {!data?.registry?.length&&<p>Nenhuma ficha cadastrada nesta unidade.</p>}
  <div className="ti-master-cards">
   {filteredRegistry.map(p=><article className="ti-master-person" key={p.id}>
    <div className="ti-master-person-main"><strong>{p.name}</strong><span>{p.status==='inactive'?'Desligado':'Ativo'}</span></div>
    <div className="ti-master-person-role">{p.jobTitle||'Cargo pendente'} · {p.shift==='manha'?'Manhã':p.shift==='noite'?'Noite':p.shift||'Turno pendente'}</div>
    <div className="ti-master-person-secondary"><small>{p.sector} · Folga: {days[p.fixedWeekday]||'pendente'} · {p.accountUid?'Conta vinculada':'Sem conta vinculada'}</small></div><details className="ti-master-technical"><summary>Vincular conta existente</summary><p>Compartilhe este código apenas com o próprio colaborador.</p><code>{p.id}</code><button type="button" onClick={()=>navigator.clipboard?.writeText(p.id)}>Copiar código</button></details>
    <button type="button" disabled={busy} onClick={()=>openEdit(p)}>Abrir ficha</button>
   </article>)}
  </div>
  {data?.registry?.length>0&&filteredRegistry.length===0&&<p>Nenhum colaborador encontrado com os filtros selecionados.</p>}
  {error&&<p role="alert" style={{color:'#ad2727'}}>{error}</p>}
  {notice&&<p role="status">{notice}</p>}
  {!!data?.legacyEntries?.length&&<details className="ti-master-admin"><summary>Pré-cadastros antigos · {data.legacyEntries.length} pendentes</summary><p>Complete os dados operacionais para converter uma pessoa. Nenhuma conta será vinculada automaticamente e o registro anterior será preservado.</p>{data.legacyEntries.map(p=>{const matches=(data.registry||[]).filter(person=>staffIdentityConflict([person],{normalizedName:normalizeStaffName(p.name),email:normalizeStaffEmail(p.email||'')}));return <article className="ti-master-claim" key={p.id}><strong>{p.name}</strong><p>{p.jobTitle} · {p.email}</p>{matches.length?<><small>Possível ficha existente. Confira antes de conciliar.</small>{matches.map(person=><button type="button" key={person.id} disabled={busy} onClick={()=>reconcileLegacy(p,person)}>Conciliar com {person.name}</button>)}</>:<button type="button" disabled={busy} onClick={()=>openCreate(p)}>Completar cadastro</button>}</article>})}</details>}
  <details className="ti-master-admin ti-master-admin-secondary"><summary>Importação e vínculos · {selectable.length+claims.length+(data?.people||[]).filter(p=>['needs_review','ambiguous'].includes(p.state)).length} pendências</summary><div className="ti-master-toolbar"><button type="button" onClick={refresh} disabled={busy}>Atualizar</button><button type="button" className="ti-master-primary" onClick={()=>setSelected(selectable.map(p=>p.name))} disabled={busy||!selectable.length}>Selecionar sem conflito</button></div>
  <div className="ti-master-metrics"><div><strong>{data?.registry?.length||0}</strong><span>Fichas cadastradas</span></div><div><strong>{data?.accounts?.length||0}</strong><span>Contas da unidade</span></div><div><strong>{selectable.length}</strong><span>Sem conflito</span></div></div>
  <div className="ti-master-import-table">
   <table>
    <thead><tr><th>Importar</th><th>Colaborador</th><th>Cargo / setor</th><th>Turno</th><th>Folga</th><th>Conciliação</th></tr></thead>
    <tbody>{(data?.people||[]).map(p=><tr key={p.name}>
     <td data-label="Importar"><input type="checkbox" aria-label={'Selecionar '+p.name} checked={selected.includes(p.name)} disabled={busy||p.state!=='new'} onChange={e=>setSelected(old=>e.target.checked?[...old,p.name]:old.filter(x=>x!==p.name))}/></td>
     <td data-label="Colaborador"><strong>{p.name}</strong></td><td data-label="Função">{p.jobTitle} · {p.sector}</td><td data-label="Turno">{p.shift==='manha'?'Manhã':'Noite'}</td><td data-label="Folga">{days[p.fixedWeekday]}</td><td data-label="Conciliação">{states[p.state]}{p.state==='needs_review'&&<div><small>Código para reivindicação: <code>{p.seedId}</code></small></div>}{p.accountMatches>0?' ('+p.accountMatches+' conta(s) possível(is))':''}</td>
    </tr>)}</tbody>
   </table>
  </div>
  <section className="ti-master-activation"><h3>Fonte oficial para escalas</h3><p>{data?.activated?'Cadastro Mestre ativado. Novas escalas usarão apenas as fichas ativas, não contas de teste.':'Ainda em conferência. Escalas continuam no modelo anterior até você ativar os 12 cadastros completos.'}</p><button type="button" disabled={busy||!data||data.activated} onClick={activate}>{data?.activated?'Cadastro ativado':'Ativar Cadastro Mestre após conferência'}</button></section>
  <h3>Vínculos solicitados pelos próprios usuários</h3>
  {!claims.length&&<p>Nenhuma solicitação pendente.</p>}
  {claims.map(claim=><article className="ti-master-claim" key={claim.id}><strong>{data?.registry?.find(p=>p.id===claim.registryId)?.name||data?.people?.find(p=>p.seedId===claim.registryId)?.name||'Ficha '+claim.registryId}</strong> · Conta {data?.accounts?.find(x=>x.uid===claim.accountUid)?.name||claim.accountUid}<p>Confirme a identidade do colaborador antes de vincular. Nome parecido não é comprovação.</p><button type="button" disabled={busy} onClick={()=>linkAccount(claim)}>Confirmar vínculo</button></article>)}
  <p>Para pessoas com conta existente, compartilhe o código da ficha mostrado na prévia. O colaborador solicita o vínculo em Minha ficha; a gerência verifica a identidade e confirma aqui.</p><p>Colaboradores com correspondência ficam bloqueados para importação até conferirmos identidade e vínculo. Daniel e Geraldo não participam desta importação.</p>{selectable.length>0&&<button type="button" className="ti-master-primary" onClick={importSelected} disabled={busy||selected.length===0}>Criar {selected.length} ficha(s) selecionada(s)</button>}</details>
  {editing&&<div className="ti-unified-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setEditing(null)}}><div ref={dialog} className="ti-unified-modal" role="dialog" aria-modal="true" aria-label={editing==='new'?'Novo colaborador':'Editar ficha do Cadastro Mestre'}><div className="ti-unified-modal-top"><strong>{editing==='new'?'Novo colaborador':'Editar ficha do Cadastro Mestre'}</strong><button type="button" aria-label="Fechar janela" onClick={()=>setEditing(null)}>×</button></div><form onSubmit={saveEdit} className="ti-master-editor">
   {editing==='new'?<><p>Cadastre a ficha profissional agora. O vínculo de conta pode ser feito depois.</p><label>Nome completo <input required maxLength={100} minLength={2} readOnly={!!legacyId} value={form.name} onChange={e=>setForm(old=>({...old,name:e.target.value}))}/></label></>:<h3>Editar ficha · {data.registry.find(p=>p.id===editing)?.name}</h3>}
   <label>E-mail (opcional) <input type="email" maxLength={254} readOnly={!!legacyId} value={form.email} onChange={e=>setForm(old=>({...old,email:e.target.value}))}/></label>
   <label>Cargo <input required maxLength={80} value={form.jobTitle} onChange={e=>setForm(old=>({...old,jobTitle:e.target.value}))}/></label>
   <label>Setor <select value={form.sector} onChange={e=>setForm(old=>({...old,sector:e.target.value,skills:[],certifications:[]}))}>{[['cozinha','Cozinha'],['frente','Frente'],['caixa','Caixa'],['apoio','Apoio'],['gestao','Gestão']].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <label>Turno <select value={form.shift} onChange={e=>setForm(old=>({...old,shift:e.target.value,availability:defaultStaffAvailability(e.target.value,null)}))}>{[['manha','Manhã'],['noite','Noite'],['intermediario','Intermediário'],['variavel','Variável']].map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <label>Folga habitual cadastrada <select value={form.fixedWeekday} onChange={e=>setForm(old=>({...old,fixedWeekday:Number(e.target.value)}))}>{[1,2,3,4,5,6].map(i=><option key={i} value={i}>{days[i]}</option>)}</select></label>
   <label>Folga na semana do domingo mensal
    <select value={form.sundayFixedWeekday??''} onChange={e=>setForm(old=>({...old,sundayFixedWeekday:e.target.value?Number(e.target.value):null}))}>
     <option value="">A definir</option>
     {days.slice(1).map((day,index)=><option key={day} value={index+1}>{day}</option>)}
    </select>
   </label>
   <details className="ti-master-journey"><summary>Jornada habitual e intervalos · {form.availability.length} dias</summary><p>Referência 5×2: segunda a sábado, manhã 08:00–17:24 e noite 12:56–22:20, com uma hora de intervalo. Domingo mantém horário especial. A escala define os dias trabalhados. Confira antes de salvar.</p><button type="button" disabled={!['manha','noite'].includes(form.shift)} onClick={()=>setForm(old=>({...old,availability:defaultStaffAvailability(old.shift,null)}))}>Aplicar horários padrão</button>{['dom','seg','ter','qua','qui','sex','sab'].map((day,i)=>{const slot=form.availability.find(x=>x.day===day);return <div key={day}><label className="ti-master-check"><input type="checkbox" checked={!!slot} onChange={e=>setForm(old=>({...old,availability:e.target.checked?[...old.availability,defaultStaffAvailability(old.shift,null).find(x=>x.day===day)||{day,start:'',end:'',breakStart:'',breakEnd:''}]:old.availability.filter(x=>x.day!==day)}))}/>{days[i]}</label>{slot&&<div className="ti-master-time-grid">{[['start','Entrada'],['breakStart','Início da pausa'],['breakEnd','Fim da pausa'],['end','Saída']].map(([key,label])=><label key={key}>{label}<input type="time" required value={slot[key]} onChange={e=>setForm(old=>({...old,availability:old.availability.map(x=>x.day===day?{...x,[key]:e.target.value}:x)}))}/></label>)}</div>}</div>})}</details>
   <label>Observações profissionais <textarea maxLength={240} value={form.notes} onChange={e=>setForm(old=>({...old,notes:e.target.value}))}/></label>
   <fieldset><legend>Habilidades informadas</legend>{eligibleSkills(form.sector).map(skill=><label key={skill} className="ti-master-check"><input type="checkbox" checked={form.skills.includes(skill)} onChange={()=>toggleSkill(skill)}/>{skill}</label>)}</fieldset>
   <fieldset><legend>Certificações validadas</legend>{form.skills.map(skill=><label key={skill} className="ti-master-check"><input type="checkbox" checked={form.certifications.includes(skill)} onChange={()=>setForm(old=>({...old,certifications:old.certifications.includes(skill)?old.certifications.filter(x=>x!==skill):[...old.certifications,skill]}))}/>{skill}</label>)}</fieldset>
   <label>Situação <select aria-label="Situação" value={form.status} onChange={e=>setForm(old=>({...old,status:e.target.value}))}><option value="active">Ativo</option><option value="inactive">Inativo</option></select></label>
   {editing==='new'&&<p>Sem conta vinculada. A situação escolhida define a disponibilidade para novas operações.</p>}
   {error&&<p role="alert">{error}</p>}
   <p>Não altera a conta de acesso nem as escalas já publicadas.</p>
   <button type="submit" className="ti-master-primary" disabled={busy}>{editing==='new'?'Cadastrar colaborador':'Salvar ficha'}</button>
   <button type="button" onClick={()=>setEditing(null)}>Cancelar</button>
  </form></div></div>}

  {confirmationSheet}
 </section>;
}
