import './six-screen-polish.css';
import {requestJson} from './api-client.js';
import {useViewState} from './useViewState.js';
import {useUnitLive} from './useUnitLive.js';
import React,{useCallback,useEffect,useMemo,useState,useRef} from 'react';
import {useFeedback} from './FeedbackProvider.jsx';
import {ChevronRight,Clock3,RefreshCw,Search,ShieldCheck} from 'lucide-react';
import './journey-audit.css';
import './lote4-modal-controls.css';
import {DEFAULT_DAY,defaultAvailability} from '../server/team/ux-rules.js';
import {validateProfessionalProfile,eligibleSkills} from '../server/team/profile-rules.js';
const sectors={cozinha:'Cozinha',frente:'Frente',caixa:'Caixa',apoio:'Apoio',gestao:'Gestão'};
const abilities={preparo:'Preparo',montagem:'Montagem',chapa:'Chapa',vitrine:'Vitrine',vendas:'Vendas',ifood:'iFood',caixa:'Caixa',recebimento:'Recebimento',estoque:'Estoque',lideranca:'Liderança',etiquetagem:'Etiquetagem e validades'};
const skillGroups={kitchen:{label:'Cozinha',keys:['preparo','montagem','chapa','recebimento','estoque','etiquetagem']},front:{label:'Atendimento',keys:['vitrine','vendas','ifood','caixa','lideranca']},all:{label:'Todas as habilidades',keys:Object.keys(abilities)}};
const shifts={manha:'Manhã',noite:'Noite',intermediario:'Intermediário',variavel:'Variável'};
const days={seg:'Segunda',ter:'Terça',qua:'Quarta',qui:'Quinta',sex:'Sexta',sab:'Sábado',dom:'Domingo'};
const blank=()=>({sector:'cozinha',jobTitle:'Auxiliar de cozinha',skills:[],certifications:[],sectorExceptions:[],shift:'manha',availability:defaultAvailability(),notes:''});
async function api(action,extra={},cache){
 return requestJson('/api/members/manage',{action,...extra},{sessionMessage:'Sessão expirada.',formatError:data=>data.message||'Não foi possível carregar equipe.',cache});
}
const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const minute=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
const range=(start,end)=>time.test(start)&&time.test(end)&&minute(start)<minute(end)?start+'–'+end:null;
function dailyHours(slot){
 const work=range(slot?.start,slot?.end);
 const pause=work&&range(slot?.breakStart,slot?.breakEnd)&&minute(slot.breakStart)>=minute(slot.start)&&minute(slot.breakEnd)<=minute(slot.end)?range(slot.breakStart,slot.breakEnd):null;
 return {work,pause};
}
function summarizeJourney(availability=[]){
 const slots=availability.filter(s=>s&&Object.hasOwn(days,s.day)).map(dailyHours);
 if(!slots.length||!slots.some(s=>s.work))return {work:'Sem horário cadastrado',pause:'—'};
 if(new Set(slots.map(s=>s.work)).size>1)return {work:'Varia por dia',pause:'Consultar dias'};
 if(new Set(slots.map(s=>s.pause)).size>1)return {work:slots[0].work,pause:'Varia por dia'};
 return {work:slots[0].work,pause:slots[0].pause||'Não informado'};
}
const shiftFilters={all:'Todos',...shifts};
function JourneyList({filtered,shiftFilter,setShiftFilter,search,setSearch,sectorFilter,setSectorFilter,loading,select}){
 const visible=filtered.filter(m=>shiftFilter==='all'||m.professional?.shift===shiftFilter);
 return <section className="ja-panel ja-directory" aria-labelledby="ja-directory-title">
  <header className="ja-panel-head"><span className="ja-clock"><Clock3 size={19} aria-hidden="true"/></span><div><h2 id="ja-directory-title">Jornadas da equipe</h2><p>Horários habituais. Abra o detalhe quando a jornada variar por dia.</p></div></header>
  <div className="ja-filters"><label className="ja-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Buscar colaborador" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar colaborador"/></label>
   <select aria-label="Setor" value={sectorFilter} onChange={e=>setSectorFilter(e.target.value)}><option value="all">Todos os setores</option>{Object.entries(sectors).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>
  <div className="ja-chips" role="group" aria-label="Filtrar por turno">{Object.entries(shiftFilters).filter(([key])=>key!=='intermediario'||shiftFilter===key||filtered.some(m=>m.professional?.shift===key)).map(([key,label])=><button type="button" key={key} aria-pressed={shiftFilter===key} onClick={()=>setShiftFilter(key)}>{label}</button>)}</div>
  {loading&&<p className="ja-empty" role="status">Carregando jornadas…</p>}
  {!loading&&!visible.length&&<p className="ja-empty" role="status">Nenhum colaborador encontrado.</p>}
  {!!visible.length&&<div className="ja-list">
   <div className="ja-columns" aria-hidden="true"><b>Colaborador</b><b>Turno</b><b>Entrada e saída</b><b>Intervalo</b><span aria-label="Ações"/></div>
   <div role="list" aria-label="Horários habituais da equipe">{visible.map(m=>{
    const p=m.professional||{},name=m.name||m.email||'Colaborador',available=p.availability||[],summary=summarizeJourney(available);
    const first=name.trim().split(/\s+/),initials=(first.length>1?first[0][0]+first.at(-1)[0]:first[0].slice(0,2)).toLocaleUpperCase('pt-BR');
    return <div className="ja-entry" role="listitem" key={m.uid}><div className="ja-row">
     <div className="ja-identity"><span className="ja-initials" aria-hidden="true">{initials}</span><div><strong>{name}</strong><small>{sectors[p.sector]||'Setor pendente'}{p.jobTitle?' · '+p.jobTitle:''}</small></div></div>
     <div className="ja-shift"><span className={'ja-pill '+(p.shift==='manha'?'ja-morning':p.shift==='noite'?'ja-night':'')}>{shifts[p.shift]||'Turno não definido'}</span></div>
     <div className="ja-times"><strong>{summary.work}</strong><small className="ja-mobile-break">Intervalo: {summary.pause}</small></div>
     <div className="ja-break"><span className="ja-sr-only">Intervalo: </span>{summary.pause}</div>
     <div className="ja-action"><button type="button" onClick={()=>select(m)} aria-label={'Ver ficha de '+name}>Ver ficha <ChevronRight size={14} aria-hidden="true"/></button></div>
    </div>
    {!!available.length&&<details className="ja-details"><summary>Consultar jornada e intervalos por dia</summary><ul>{Object.entries(days).map(([key,day])=>{
     const slot=available.find(d=>d?.day===key),h=dailyHours(slot);
     return <li key={key}><span>{day}</span><strong>{slot?h.work||'Horário incompleto':'Sem jornada cadastrada'}</strong>{slot&&<small>Intervalo: {h.pause||'Não informado'}</small>}</li>;
    })}</ul></details>}
    </div>;
   })}</div>
  </div>}
 </section>;
}
export default function TeamProfiles({membership,initialTab='profiles',standalone=false}){
 const {notify}=useFeedback();
 const dialogRef=useRef(null);
 const [skillSection,setSkillSection]=useState('matrix'),[skillGroup,setSkillGroup]=useState('kitchen');
 const [requests,setRequests]=useState([]);const [members,setMembers]=useState([]),[activeTab,setTab]=useState(initialTab),[selected,setSelected]=useState(''),
 [form,setForm]=useState(blank()),[error,setError]=useState(''),[notice,setNotice]=useState(''),
 [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[search,setSearch]=useViewState('TeamProfiles.jsx:search',membership.unitId,'');
 const load=useCallback(async(silent=false,force=false)=>{if(!silent)setLoading(true);setError('');
  try{const [reg,q]=await Promise.all([api('masterRegistryPreview',{},force?'no-store':undefined),api('skillReviewList',{},force?'no-store':undefined)]);const registered=(reg.registry||[]).map(p=>({uid:p.id,accountUid:p.accountUid||null,name:p.name,status:p.status,registry:true,role:p.jobTitle==='Cozinheiro'?'cook':p.jobTitle==='Auxiliar de cozinha'?'auxiliar':'staff',professional:{sector:p.sector,jobTitle:p.jobTitle,shift:p.shift,availability:p.availability||[],skills:p.skills||[],certifications:p.certifications||[],notes:p.notes||'',sectorExceptions:[]}}));setMembers(registered);setRequests(q.requests||[])}
  catch(e){setError(e.message)}finally{setLoading(false)}},[]);
 useUnitLive(membership?.unitId,initial=>load(!initial),{domains:['team','profile'],refreshKey:membership.role});

 useEffect(()=>{setTab(initialTab);setSelected('');setError('')},[initialTab]);
 const [sectorFilter,setSectorFilter]=useState('all'),[shiftFilter,setShiftFilter]=useState('all');
 const filtered=useMemo(()=>members.filter(m=>m.status==='active'&&(sectorFilter==='all'||m.professional?.sector===sectorFilter)&&[m.name,m.email,m.professional?.jobTitle,m.professional?.sector].join(' ').toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))),[members,search,sectorFilter]);
 const tab=standalone?initialTab:activeTab;
 const journeyView=standalone&&tab==='shifts';
 const skillView=standalone&&tab==='matrix',showMatrix=tab==='matrix'&&(!skillView||skillSection==='matrix');
 const pendingRequests=requests.filter(r=>r.status==='pending');
 const matrixAbilities=Object.entries(abilities).filter(([k])=>!skillView||skillGroups[skillGroup].keys.includes(k));
 const current=members.find(x=>x.uid===selected);
 const editable=current&&(current.registry||membership.role==='admin'||['cook','auxiliar'].includes(current.role));
 const select=m=>{setSelected(m.uid);setForm(m.professional?{...blank(),...structuredClone(m.professional)}:blank());setNotice('');setError('');setTab('profiles')};
 useEffect(()=>{if(!selected)return;const previous=document.activeElement;const onKey=e=>{if(e.key==='Escape'){setSelected('');return;}if(e.key!=='Tab')return;const controls=[...dialogRef.current?.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')||[]];if(!controls.length)return;const first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}};document.addEventListener('keydown',onKey);dialogRef.current?.querySelector('.ti-profile-close')?.focus();return()=>{document.removeEventListener('keydown',onKey);previous?.focus?.()}},[selected]);
 const update=(key,value)=>setForm(old=>({...old,[key]:value}));
 const toggle=(key,value)=>setForm(old=>{const arr=old[key].includes(value)?old[key].filter(x=>x!==value):[...old[key],value];
  return {...old,[key]:arr,...(key==='skills'?{certifications:old.certifications.filter(x=>arr.includes(x))}:{})}});
 const setDay=(day,checked)=>setForm(old=>({...old,availability:checked?[...old.availability,{day,...DEFAULT_DAY}]:old.availability.filter(x=>x.day!==day)}));
 const setTime=(day,key,value)=>setForm(old=>({...old,availability:old.availability.map(x=>x.day===day?{...x,[key]:value}:x)}));
 const save=async e=>{e.preventDefault();if(!selected||saving)return;
  if(!validateProfessionalProfile(form)){const msg='Confira os horários: entrada anterior à saída e pausa dentro da jornada. Confira também as habilitações.';setError(msg);notify(msg,'error');return;}
  setSaving(true);setNotice('');setError('');
  try{const d=current?.registry?await api('masterRegistryUpdate',{id:selected,changes:{sector:form.sector,jobTitle:form.jobTitle,shift:form.shift,skills:form.skills,certifications:form.certifications,availability:form.availability,notes:form.notes}}):await api('profileSave',{uid:selected,profile:form});setNotice(d.message);notify('Ficha profissional salva com sucesso.','success');await load()}
  catch(e){setError(e.message);notify(e.message,'error')}finally{setSaving(false)}};
 return <section className={journeyView?'team-profiles ja-page':skillView?'team-profiles six-screen six-skills':'team-panel team-profiles'}>
  {journeyView?<header className="ja-panel ja-hero"><div className="ja-top"><div><div className="ja-kicker">Gestão de pessoas{membership.unitName||membership.unitLabel||membership.unitId?' · '+(membership.unitName||membership.unitLabel||membership.unitId):''}</div><h1>Jornadas</h1><p>Consulte turnos e intervalos sem precisar abrir cada ficha.</p></div>
   <button className="ja-refresh" type="button" disabled={loading} onClick={()=>load(false,true)}><RefreshCw size={16} aria-hidden="true"/>{loading?'Atualizando…':'Atualizar'}</button></div>
   <div className="ja-hero-pills"><span className="ja-pill">Jornada cadastrada</span><span className="ja-pill">Não registra presença</span></div>
  </header>:skillView?<><header className="six-heading"><span className="six-icon"><ShieldCheck size={22} aria-hidden="true"/></span><div><h1>Habilidades</h1><p>Encontre competências e revise solicitações da equipe.</p></div><button className="six-secondary" type="button" onClick={()=>load(false,true)} disabled={loading}><RefreshCw size={15} aria-hidden="true"/> {loading?'Atualizando…':'Atualizar'}</button></header><nav className="six-tabs" aria-label="Seções de Habilidades"><button type="button" aria-pressed={skillSection==='matrix'} onClick={()=>setSkillSection('matrix')}>Matriz de habilidades</button><button type="button" aria-pressed={skillSection==='requests'} onClick={()=>setSkillSection('requests')}>Solicitações{!loading&&!error?' · '+pendingRequests.length:''}</button></nav></>:<h2>Gestão operacional da equipe</h2>}
  {!standalone&&<><p>Perfis profissionais, competências e disponibilidade habitual. Permissões de acesso continuam independentes.</p>
  <div className="team-delivery team-profiles-tabs" role="group" aria-label="Áreas da gestão de equipes">
   <button type="button" className={tab==='profiles'?'selected':''} onClick={()=>setTab('profiles')}>Ficha profissional</button>
   <button type="button" className={tab==='matrix'?'selected':''} onClick={()=>setTab('matrix')}>Matriz de habilidades</button>
   <button type="button" className={tab==='shifts'?'selected':''} onClick={()=>setTab('shifts')}>Turnos e disponibilidade</button>
  </div></>}
  {!journeyView&&(!skillView||showMatrix)&&<div className={skillView?'six-panel six-matrix-filter':'team-directory-heading team-profiles-search'}>
   {skillView&&<header className="six-panel-head"><div><h2>Matriz da equipe</h2><p>Compare habilidades declaradas e confirmadas.</p></div></header>}
   <div className={skillView?'six-filters':'six-skill-legacy-filters'}><label className="six-search-field">Buscar colaborador
   <input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome, cargo ou e-mail"/>
   </label><label>Setor<select aria-label="Setor" value={sectorFilter} onChange={e=>setSectorFilter(e.target.value)}><option value="all">Todos os setores</option>{Object.entries(sectors).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>{skillView?<label>Grupo de habilidades<select aria-label="Grupo de habilidades" value={skillGroup} onChange={e=>setSkillGroup(e.target.value)}>{Object.entries(skillGroups).map(([key,g])=><option key={key} value={key}>{g.label}</option>)}</select></label>:<button type="button" onClick={()=>load()} disabled={loading}>Atualizar</button>}</div>
  </div>}
  {(skillView?skillSection==='requests':tab!=='shifts'&&pendingRequests.length>0)&&<section className="six-panel team-review-requests" aria-label="Solicitações de revisão de habilidades">
   <header className="six-panel-head"><div><h2>Solicitações de habilidades pendentes</h2><p>Revise os pedidos na ficha profissional. Abrir a ficha não concede a habilidade.</p></div></header>
   {skillView&&!loading&&!error&&!pendingRequests.length&&<div className="six-empty"><span className="six-icon"><ShieldCheck size={19} aria-hidden="true"/></span><strong>Nenhuma solicitação pendente</strong><p>Novos pedidos da equipe aparecem aqui.</p></div>}
   {pendingRequests.map(r=>{const m=members.find(m=>m.uid===r.uid||m.accountUid===r.uid);return <article className="six-skill-request" key={r.id}><div><strong>{m?.name||'Colaborador da unidade'}</strong>
    <span className="six-chip">{abilities[r.skill]||r.skill}</span><p>{r.reason}</p></div>{m?<button className="six-secondary" type="button" onClick={()=>select(m)}>Revisar na ficha</button>:<small>Conta sem ficha vinculada para revisão.</small>}</article>})}
  </section>}
  {error&&<p role="alert" className="team-error">{error}</p>}
  {notice&&<p role="status" className="team-notice">{notice}</p>}
  {loading&&!journeyView&&<p>Carregando perfis reais da unidade...</p>}
  {tab==='profiles'&&<div className="team-member-list team-profiles-list">
   {filtered.map(m=><article className="team-member" key={m.uid}>
    <div className="team-member-info"><strong>{m.name||m.email}</strong><span>{m.professional?.jobTitle||'Perfil profissional pendente'}</span>
    <div className="team-member-tags"><span>{sectors[m.professional?.sector]||'Setor pendente'}</span><span>{shifts[m.professional?.shift]||'Turno pendente'}</span></div></div>
    <button type="button" className="team-member-edit" onClick={()=>select(m)}>Abrir ficha</button>
   </article>)}
   {!loading&&!filtered.length&&<p>Nenhum colaborador encontrado.</p>}
  </div>}
  {current&&<div className="ti-profile-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected('')}}><div className={journeyView?"ti-profile-dialog team-panel":skillView?"ti-profile-dialog ti-skill-review-modal":"ti-profile-dialog"} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="ti-profile-title"><header className="ti-profile-dialog-header"><div><span>GESTÃO · FICHA PROFISSIONAL</span><h3 id="ti-profile-title">{current.name||current.email}</h3></div><button type="button" className="ti-profile-close" onClick={()=>setSelected('')} aria-label="Fechar ficha">×</button></header><form className="team-edit-form team-profile-form" onSubmit={save}>
    {!editable&&<p className="team-warning">Este perfil é protegido e não pode ser alterado pelo seu nível de acesso.</p>}
    <label htmlFor="ti-profile-sector">Setor</label><select id="ti-profile-sector" disabled={!editable} value={form.sector} onChange={e=>update('sector',e.target.value)}>{Object.entries(sectors).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select>
    <label htmlFor="ti-profile-job">Cargo operacional (não altera permissões)</label><input id="ti-profile-job" disabled={!editable} required maxLength={80} minLength={2} value={form.jobTitle} onChange={e=>update('jobTitle',e.target.value)}/>
    <label htmlFor="ti-profile-shift">Turno habitual</label><select id="ti-profile-shift" disabled={!editable} value={form.shift} onChange={e=>update('shift',e.target.value)}>{Object.entries(shifts).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
    <h4>Habilidades informadas</h4>
    <p className="team-note">Habilidades fora do setor ficam desabilitadas para novas atribuições. As já registradas permanecem no histórico.</p>
    <div className="team-skills-grid">{Object.entries(abilities).map(([v,l])=>{const permitted=(eligibleSkills(form.sector).includes(v)||(form.sectorExceptions||[]).includes(v)),historic=form.skills.includes(v);return <label key={v} title={!permitted?'Habilidade de outro setor':''}><input disabled={!editable||(!permitted&&!historic)} type="checkbox" checked={historic} onChange={()=>toggle('skills',v)}/>{l}{!permitted&&<small> · {historic?'histórico':'outro setor'}</small>}</label>})}</div>
    {membership.role==='admin'&&<><h4>Exceções multifuncionais autorizadas</h4><p className="team-note">Somente administradores podem autorizar novas habilidades fora do setor. A autorização não confirma a habilidade.</p><div className="team-skills-grid">{Object.entries(abilities).filter(([v])=>!eligibleSkills(form.sector).includes(v)).map(([v,l])=><label key={v}><input disabled={!editable} type="checkbox" checked={(form.sectorExceptions||[]).includes(v)} onChange={()=>toggle('sectorExceptions',v)}/>{l}</label>)}</div></>}
    <h4>Habilitações confirmadas pela gerência</h4><p className="team-note">Marque somente habilitações verificadas internamente. Este registro não substitui certificação legal.</p>
    <div className="team-skills-grid">{form.skills.map(v=><label key={v}><input disabled={!editable} type="checkbox" checked={form.certifications.includes(v)} onChange={()=>toggle('certifications',v)}/>{abilities[v]}</label>)}</div>
    <h4>Jornada habitual</h4><button type="button" disabled={!editable} className="team-secondary" onClick={()=>update('availability',defaultAvailability())}>Aplicar horário padrão (segunda a sábado)</button><p className="team-note">Dados de referência para o próximo módulo de escalas; não autorizam folgas ou trabalho fora da jornada.</p>
    {Object.entries(days).map(([key,label])=>{const d=form.availability.find(x=>x.day===key);return <div key={key} className="team-availability-day">
     <label className="team-checkbox"><input disabled={!editable} type="checkbox" checked={Boolean(d)} onChange={e=>setDay(key,e.target.checked)}/>{label}</label>
     {d&&<div className="team-times-grid">{[['start','Entrada'],['end','Saída'],['breakStart','Início da pausa'],['breakEnd','Fim da pausa']].map(([field,text])=><label key={field}>{text}<input disabled={!editable} type="time" value={d[field]} onChange={e=>setTime(key,field,e.target.value)}/></label>)}</div>}
    </div>})}
    <label htmlFor="ti-profile-notes">Observações profissionais</label><textarea id="ti-profile-notes" maxLength={240} disabled={!editable} value={form.notes} onChange={e=>update('notes',e.target.value)}/>
    <div className="team-edit-actions">{editable&&<button disabled={saving} type="submit">{saving?'Salvando...':'Salvar ficha'}</button>}<button type="button" className="team-secondary" onClick={()=>setSelected('')}>Fechar</button></div>
   </form></div></div>}
  {showMatrix&&<div className="inventory-table-wrap team-matrix-scroll" role="region" aria-label="Matriz de habilidades" tabIndex={0}><table className="inventory-table"><thead><tr><th scope="col">Colaborador</th><th scope="col">Setor</th>{matrixAbilities.map(([k,l])=><th scope="col" key={k}>{l}</th>)}</tr></thead><tbody>{filtered.map(m=><tr key={m.uid}><td>{m.name||m.email}</td><td>{sectors[m.professional?.sector]||'—'}</td>{matrixAbilities.map(([k])=><td key={k}>{m.professional?.certifications?.includes(k)?<span className="ti-skill-status confirmed" title="Habilidade confirmada pela gerência" aria-label="Confirmada">✓</span>:m.professional?.skills?.includes(k)?<span className="ti-skill-status declared" title="Habilidade declarada, não certificada" aria-label="Declarada">•</span>:<span className="ti-skill-status missing" aria-label="Não atribuída">—</span>}</td>)}</tr>)}</tbody></table>{!loading&&!error&&!filtered.length&&<p className="six-result">Nenhum colaborador encontrado.</p>}<p className="ti-skill-legend"><span>✓ Confirmada</span><span>• Declarada</span><span>— Sem registro</span></p></div>}
  {showMatrix&&<div className="ti-skill-mobile" aria-label="Habilidades por colaborador">
   {filtered.map(m=>{const p=m.professional||{};const skills=matrixAbilities.filter(([key])=>p.skills?.includes(key)||p.certifications?.includes(key));return <article className="ti-skill-person" key={m.uid}>
    <div className="ti-skill-person-head"><strong>{m.name||m.email}</strong><small>{sectors[p.sector]||'Setor pendente'} · {p.jobTitle||'Cargo pendente'}</small></div>
    {skills.length?<div className="ti-skill-person-tags">{skills.map(([key,title])=><span key={key} className={p.certifications?.includes(key)?'confirmed':'declared'}><b aria-hidden="true">{p.certifications?.includes(key)?'✓':'•'}</b>{title}<small>{p.certifications?.includes(key)?'Confirmada':'Declarada'}</small></span>)}</div>:<p>Nenhuma habilidade cadastrada.</p>}
   </article>})}
   {!loading&&!error&&filtered.length===0&&<p>Nenhum colaborador encontrado.</p>}
  </div>}
  {journeyView&&<JourneyList {...{filtered,shiftFilter,setShiftFilter,search,setSearch,sectorFilter,setSectorFilter,loading,select}}/>}
  {tab==='shifts'&&!journeyView&&<div className="team-shift-list">{filtered.map(m=><article key={m.uid} className="team-shift-card">
  <div className="team-shift-card-head"><div><strong>{m.name||m.email}</strong><span>{m.professional?.jobTitle||'Função não informada'} · {sectors[m.professional?.sector]||'Setor pendente'}</span></div><span className="team-shift-pill">{shifts[m.professional?.shift]||'Turno não definido'}</span></div>
  {(m.professional?.availability||[]).length>0?<details className="team-shift-details"><summary>Consultar jornada e intervalos</summary><div className="team-shift-hours">{Object.entries(days).map(([key,day])=>{const slot=(m.professional?.availability||[]).find(d=>d.day===key);return <div className="team-shift-hour" key={key}><span>{day}</span><strong>{slot?slot.start+'–'+slot.end:'Folga / sem jornada'}</strong>{slot&&<small>Intervalo {slot.breakStart}–{slot.breakEnd}</small>}</div>})}</div></details>:<p className="team-shift-empty">Disponibilidade ainda não cadastrada.</p>}
  <button className="team-member-edit" type="button" onClick={()=>select(m)}>Editar ficha</button>
 </article>)}</div>}
 </section>;
}
