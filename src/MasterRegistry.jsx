import {Users,Check,ShieldCheck,Link2} from 'lucide-react';
import './six-screen-polish.css';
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
import './lote4-modal-controls.css';
const sectorLabels={cozinha:'Cozinha',frente:'Frente',caixa:'Caixa',apoio:'Apoio',gestao:'Gestão'};
const shiftLabel=id=>({manha:'Manhã',noite:'Noite',intermediario:'Intermediário',variavel:'Variável'})[id]||'Pendente';
const days=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const states={existing:'Ficha existente',needs_review:'Possível conta existente',ambiguous:'Duplicidade',new:'Sem correspondência'};
async function api(action,extra={}){
 return requestJson('/api/members/manage',{action,...extra},{sessionMessage:'Faça login novamente.',formatError:data=>data.message||'Erro ao consultar cadastro.'});
}
export default function MasterRegistry({membership={}}){
 const {askConfirmation,confirmationSheet}=useAppConfirmation();
 const [query,setQuery]=useViewState('master:query',membership.unitId,''),[statusFilter,setStatusFilter]=useViewState('master:status',membership.unitId,'active');
 const [section,setSection]=useState('directory'),[sectorFilter,setSectorFilter]=useState('all'),[importView,setImportView]=useState('pending');
 const [claimsLoaded,setClaimsLoaded]=useState(false),[claimsError,setClaimsError]=useState('');
 const dialog=useRef(null);
 const [legacyId,setLegacyId]=useState(null);
 const [claims,setClaims]=useState([]),[editing,setEditing]=useState(null),[form,setForm]=useState({}),[data,setData]=useState(null),[selected,setSelected]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const refresh=useCallback(async(silent=false)=>{if(!silent)setBusy(true);setError('');try{const v=await api('masterRegistryPreview');setData({...v,registry:v.registry||[]});if(!silent)setSelected([]);try{const claimsData=await api('masterRegistryClaims');setClaims(claimsData.claims||[]);setClaimsLoaded(true);setClaimsError('')}catch(e){setClaims([]);setClaimsLoaded(false);setClaimsError(e.message)}}catch(e){setError(e.message)}finally{setBusy(false)}},[]);

 useUnitLive(membership.unitId,initial=>refresh(!initial),{domains:['team','profile'],refreshKey:membership.role});
 useDialogFocus(dialog,!!editing,()=>{if(!busy)setEditing(null)});
 const selectable=(data?.people||[]).filter(p=>p.state==='new');
 const pendingImport=(data?.people||[]).filter(p=>p.state!=='existing'),reconciled=(data?.people||[]).filter(p=>p.state==='existing');
 const importRows=importView==='pending'?pendingImport:reconciled;
 const filteredRegistry=(data?.registry||[]).filter(p=>(statusFilter==='all'||p.status===statusFilter)&&(sectorFilter==='all'||p.sector===sectorFilter)&&[p.name,p.jobTitle,p.sector,sectorLabels[p.sector],p.shift,shiftLabel(p.shift)].some(v=>String(v||'').toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR'))));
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
 const saveEdit=async e=>{e.preventDefault();setBusy(true);setError('');try{const creating=editing==='new';const r=creating?await api('masterRegistryCreate',{staff:form,...(legacyId?{legacyId}:{})}):await api('masterRegistryUpdate',{id:editing,changes:form});setNotice(r.message);setEditing(null);if(creating){setSection('directory');setQuery('');setSectorFilter('all');setStatusFilter(form.status);}await refresh()}catch(err){setError(err.message)}finally{setBusy(false)}};
 return <section className="ti-master six-screen">
  <header className="six-heading"><span className="six-icon"><Users size={22} aria-hidden="true"/></span><div><h1>Cadastro Mestre</h1><p>Consulte fichas profissionais, turnos e vínculos da unidade.</p></div><button type="button" className="ti-master-primary" onClick={()=>openCreate()} disabled={busy||!data}>+ Novo colaborador</button></header>
  <nav className="six-tabs" aria-label="Seções do Cadastro Mestre">{[['directory','Colaboradores'],['import','Importação'],['links','Vínculos e escalas']].map(([key,label])=><button type="button" key={key} aria-pressed={section===key} onClick={()=>setSection(key)}>{label}</button>)}</nav>
  {busy&&!data&&<p role="status">Consultando Cadastro Mestre…</p>}
  {!data&&!busy&&error&&<button type="button" onClick={()=>refresh()}>Tentar novamente</button>}
  {error&&<p className="six-feedback" role="alert">{error}</p>}
  {notice&&<p className="six-feedback" role="status">{notice}</p>}
  {data&&section==='directory'&&<>
   <div className="ti-master-directory-stats"><span><strong>{data.registry.filter(p=>p.status==='active').length}</strong> Fichas ativas</span><span><strong>{data.accounts?.length||0}</strong> Contas da unidade</span><span><strong>{data.registry.filter(p=>!p.accountUid).length}</strong> Fichas sem conta vinculada</span></div>
   <section className="six-panel" aria-label="Diretório de colaboradores">
    <header className="six-panel-head"><div><h2>Colaboradores</h2><p>Abra uma ficha para consultar, editar ou copiar o código de vínculo.</p></div></header>
    <div className="six-filters ti-master-filters"><label className="six-search-field">Buscar na equipe<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nome, cargo, setor ou turno"/></label><label>Situação<select aria-label="Filtrar por situação" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="active">Ativos</option><option value="inactive">Inativos</option><option value="all">Todos</option></select></label><label>Setor<select aria-label="Setor" value={sectorFilter} onChange={e=>setSectorFilter(e.target.value)}><option value="all">Todos</option>{Object.entries(sectorLabels).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label></div>
    <p className="six-result" role="status">{filteredRegistry.length} de {data.registry.length} colaboradores</p>
    {!!filteredRegistry.length&&<div className="six-master-list"><div className="six-master-columns" aria-hidden="true"><strong>Colaborador</strong><strong>Setor</strong><strong>Turno</strong><strong>Folga fixa</strong><strong>Vínculo</strong><strong>Ações</strong></div>
    {filteredRegistry.map(p=><article className="ti-master-person six-master-row" key={p.id}>
      <div className="six-person"><span className="six-avatar" aria-hidden="true">{p.name?.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('')||'?'}</span><div><strong>{p.name}</strong><small>{p.jobTitle||'Cargo pendente'} · {p.status==='inactive'?'Inativo':'Ativo'}</small></div></div>
      <div data-label="Setor">{sectorLabels[p.sector]||p.sector||'Pendente'}</div><div data-label="Turno">{shiftLabel(p.shift)}</div><div data-label="Folga fixa">{days[p.fixedWeekday]||'Pendente'}</div>
      <div data-label="Vínculo"><span className={'six-chip '+(p.accountUid?'ok':'')}>{p.accountUid?'Conta vinculada':'Sem conta vinculada'}</span></div>
      <button type="button" disabled={busy} onClick={()=>openEdit(p)}>Abrir ficha</button>
    </article>)}</div>}
    {!filteredRegistry.length&&<p className="six-result">{data.registry.length?'Nenhum colaborador encontrado com os filtros selecionados.':'Nenhuma ficha cadastrada nesta unidade.'}</p>}
   </section>
  </>}
  {data&&section==='import'&&<section className="six-panel" aria-label="Conciliação de fichas">
   <header className="six-panel-head"><div><h2>Conciliação de fichas</h2><p>Trate correspondências e confira duplicidades antes de importar.</p></div><button type="button" onClick={()=>refresh()} disabled={busy}>Verificar pendências</button></header>
   <nav className="six-tabs six-tabs-inset" aria-label="Situação da conciliação"><button type="button" aria-pressed={importView==='pending'} onClick={()=>setImportView('pending')}>Pendências · {pendingImport.length+(data.legacyEntries?.length||0)}</button><button type="button" aria-pressed={importView==='done'} onClick={()=>setImportView('done')}>Já cadastrados · {reconciled.length}</button></nav>
   {importView==='pending'&&!pendingImport.length&&!data.legacyEntries?.length&&<div className="six-empty"><span className="six-icon"><Check size={20} aria-hidden="true"/></span><strong>Tudo conciliado</strong><p>Nenhuma ficha precisa ser importada ou revisada agora.</p><button type="button" onClick={()=>setImportView('done')}>Ver fichas já cadastradas</button></div>}
   {importView==='done'&&!reconciled.length&&<p className="six-result">Nenhuma ficha conciliada nesta importação.</p>}
   {importView==='pending'&&!!selectable.length&&<div className="ti-master-toolbar six-inset"><button type="button" onClick={()=>setSelected(selectable.map(p=>p.name))} disabled={busy}>Selecionar sem conflito</button><button type="button" className="ti-master-primary" onClick={importSelected} disabled={busy||!selected.length}>Criar {selected.length} ficha(s) selecionada(s)</button></div>}
   {!!importRows.length&&<div className="ti-master-import-table">
    <table><thead><tr>{importView==='pending'&&!!selectable.length&&<th>Importar</th>}<th>Colaborador</th><th>Cargo / setor</th><th>Turno</th><th>Folga</th><th>Conciliação</th></tr></thead>
    <tbody>{importRows.map(p=><tr key={p.name}>
     {importView==='pending'&&!!selectable.length&&<td data-label="Importar">{p.state==='new'?<input type="checkbox" aria-label={'Selecionar '+p.name} checked={selected.includes(p.name)} disabled={busy} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,p.name])]:old.filter(x=>x!==p.name))}/>:<span aria-label="Não elegível">—</span>}</td>}
     <td data-label="Colaborador"><strong>{p.name}</strong></td><td data-label="Função">{p.jobTitle} · {sectorLabels[p.sector]||p.sector}</td><td data-label="Turno">{shiftLabel(p.shift)}</td><td data-label="Folga">{days[p.fixedWeekday]||'—'}</td><td data-label="Conciliação">{states[p.state]||p.state}{p.state==='needs_review'&&<div><small>Código para reivindicação: <code>{p.seedId}</code></small></div>}{p.accountMatches>0?' ('+p.accountMatches+' conta(s) possível(is))':''}</td>
    </tr>)}</tbody></table>
   </div>}
   {importView==='pending'&&!!data.legacyEntries?.length&&<div className="six-inset"><h3>Pré-cadastros antigos · {data.legacyEntries.length} pendentes</h3><p>Complete os dados para converter a ficha. O registro anterior fica preservado e nenhuma conta é vinculada automaticamente.</p>{data.legacyEntries.map(p=>{const matches=data.registry.filter(person=>staffIdentityConflict([person],{normalizedName:normalizeStaffName(p.name),email:normalizeStaffEmail(p.email||'')}));return <article className="ti-master-claim" key={p.id}><strong>{p.name}</strong><p>{p.jobTitle} · {p.email}</p>{matches.length?<><small>Possível ficha existente. Confira antes de conciliar.</small>{matches.map(person=><button type="button" key={person.id} disabled={busy} onClick={()=>reconcileLegacy(p,person)}>Conciliar com {person.name}</button>)}</>:<button type="button" disabled={busy} onClick={()=>openCreate(p)}>Completar cadastro</button>}</article>})}</div>}
   <details className="six-guide"><summary>Como funciona a importação</summary><p>Correspondências ficam bloqueadas até a conferência de identidade e vínculo. Daniel e Geraldo não fazem parte desta importação.</p></details>
  </section>}
  {data&&section==='links'&&<>
   <section className={'six-source '+(data.activated?'is-active':'')}><span className="six-icon"><ShieldCheck size={20} aria-hidden="true"/></span><div><h2>Fonte oficial das escalas</h2><p>{data.activated?'Novas escalas usam as fichas ativas do Cadastro Mestre, não contas de teste.':'As escalas continuam no modelo anterior até a ativação do Cadastro Mestre.'}</p></div>
    {data.activated?<span className="six-chip ok">Cadastro ativo</span>:<button type="button" disabled={busy} className="ti-master-primary" onClick={activate}>Ativar Cadastro Mestre após conferência</button>}</section>
   <section className="six-panel" aria-label="Solicitações de vínculo"><header className="six-panel-head"><div><h2>Solicitações de vínculo</h2><p>Pedidos iniciados pelos colaboradores em Minha ficha.</p></div><span className="six-chip">{claims.length} pendente{claims.length===1?'':'s'}</span></header>
    {claimsError?<p role="alert" className="six-result">{claimsError} <button type="button" disabled={busy} onClick={()=>refresh()}>Tentar novamente</button></p>:!claimsLoaded?<p role="status" className="six-result">Consultando solicitações…</p>:!claims.length&&<div className="six-empty"><span className="six-icon"><Link2 size={20} aria-hidden="true"/></span><strong>Nenhum vínculo pendente</strong><p>Os novos pedidos aparecem aqui para a gestão verificar e decidir.</p></div>}
    {claims.map(claim=><article className="ti-master-claim six-inset" key={claim.id}><strong>{data.registry.find(p=>p.id===claim.registryId)?.name||data.people?.find(p=>p.seedId===claim.registryId)?.name||'Ficha '+claim.registryId}</strong> · Conta {data.accounts?.find(x=>x.uid===claim.accountUid)?.name||claim.accountUid}<p>Confirme a identidade do colaborador antes de vincular. Nome parecido não é comprovação.</p><button type="button" disabled={busy} onClick={()=>linkAccount(claim)}>Confirmar vínculo</button></article>)}
    <details className="six-guide"><summary>Como vincular uma conta a uma ficha</summary><p>Em Colaboradores → Abrir ficha, copie o código e compartilhe só com o próprio colaborador. Ele usa o código em Minha ficha. Depois a gestão verifica a identidade e confirma o pedido aqui.</p></details>
   </section>
  </>}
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
   {editing!=='new'&&<details className="six-guide six-link-code"><summary>Vincular conta existente</summary><p>Compartilhe este código apenas com o próprio colaborador.</p><code>{editing}</code> <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(editing);setNotice('Código copiado.');}catch{setError('Não foi possível copiar. Selecione o código e copie manualmente.');}}}>Copiar código</button>{notice==='Código copiado.'&&<p role="status">{notice}</p>}</details>}
   <p>Não altera a conta de acesso nem as escalas já publicadas.</p>
   <button type="submit" className="ti-master-primary" disabled={busy}>{editing==='new'?'Cadastrar colaborador':'Salvar ficha'}</button>
   <button type="button" onClick={()=>setEditing(null)}>Cancelar</button>
  </form></div></div>}

  {confirmationSheet}
 </section>;
}
