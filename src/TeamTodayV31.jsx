import CoverageMiniatures from './CoverageMiniatures.jsx';
import {requestJson} from './api-client.js';
import {useUnitLive} from './useUnitLive.js';
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {AlertCircle,Clock3,Layers,Moon,RefreshCw,Sun,UsersRound} from 'lucide-react';
import {currentPublishedSchedule,publishedTeamToday,restaurantDay,RESTAURANT_TZ} from '../server/schedules/restaurant-today.js';
import './team-today.css';
const clockFormat=new Intl.DateTimeFormat('pt-BR',{timeZone:RESTAURANT_TZ,hour:'2-digit',minute:'2-digit',hour12:false});
const dateFormat=new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long',timeZone:RESTAURANT_TZ});
const shiftLabels={manha:'Manhã',intermediario:'Intermediário',tarde:'Tarde',noite:'Noite',variavel:'Variável',other:'Turno não informado'};
const sectors={cozinha:'Cozinha',frente:'Frente',caixa:'Caixa',apoio:'Apoio',gestao:'Gestão','gestão':'Gestão'};
const plural=(n,one,many)=>n+' '+(n===1?one:many);
const todayLabel=day=>{const label=dateFormat.format(new Date(day+'T12:00:00Z'));return label.charAt(0).toUpperCase()+label.slice(1);};
function displayStatus(p){
 if(p.attendanceStatus==='absent')return ['Ausência confirmada','absent'];
 if(p.pendingExit)return ['Saída a confirmar','attention'];
 if(p.extended)return ['Prorrogação declarada','confirmed'];
 if(p.attendanceStatus==='on_break')return ['Em intervalo','confirmed'];
 if(p.attendanceStatus==='finished')return ['Saída registrada','confirmed'];
 if(p.attendanceStatus==='working')return [p.verified?'Presença validada':'Em turno','confirmed'];
 if(p.ended)return ['Turno previsto encerrado','neutral'];
 return [p.start&&!p.due?'Entrada prevista':'Previsto','neutral'];
}
async function request(module,action,extra={},cache){
 return requestJson('/api/members/manage',{module,action,...extra},{sessionMessage:'Sessão expirada.',formatError:data=>data.message||'Dados indisponíveis.',cache});
}
export default function TeamTodayV31({unitId,unitLabel}){
 const [correction,setCorrection]=useState({targetUid:'',workDay:restaurantDay(),status:'working',reason:''}),[correctionBusy,setCorrectionBusy]=useState(false),[correctionNotice,setCorrectionNotice]=useState('');
 const [clock,setClock]=useState(()=>clockFormat.format(new Date()));
 const [today,setToday]=useState(()=>restaurantDay()),[staff,setStaff]=useState([]),[schedules,setSchedules]=useState([]),[presence,setPresence]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(true),[updatedAt,setUpdatedAt]=useState(null);
 const refreshSequence=useRef(0);
 const refresh=useCallback(async({silent=false,force=false}={})=>{
  const sequence=++refreshSequence.current;
  if(!silent)setBusy(true);
  const cache=force?'no-store':undefined;
  try{
   const [a,b,c]=await Promise.all([request('schedules','list',{},cache),request('attendanceV31','teamToday',{},cache),request(undefined,'masterRegistryPreview',{},cache)]);
   if(sequence!==refreshSequence.current)return;
   const now=new Date();
   setClock(clockFormat.format(now));setToday(b.day);
   setSchedules((a.schedules||[]).filter(x=>x.status==='published'&&x.period===b.day.slice(0,7)));
   setPresence(Object.fromEntries((b.presence||[]).map(x=>[x.uid,x])));
   setStaff((c.registry||[]).filter(x=>x.status==='active'));
   setUpdatedAt(now);setError('');
  }catch(e){if(sequence===refreshSequence.current)setError(e.message);return false;}
  finally{if(sequence===refreshSequence.current)setBusy(false);}
 },[]);
 useUnitLive(unitId,initial=>refresh({silent:!initial}),{domains:['attendance','team','schedules']});
 useEffect(()=>{const timer=setInterval(()=>{const now=new Date();setClock(clockFormat.format(now));setToday(restaurantDay(now));},30000);return()=>clearInterval(timer);},[]);
 const submitCorrection=async e=>{e.preventDefault();if(correctionBusy)return;setCorrectionBusy(true);setCorrectionNotice('');setError('');try{
  const result=await request('attendanceV31','correct',{...correction,requestId:crypto.randomUUID()});setCorrectionNotice(result.message);setCorrection(p=>({...p,reason:''}));await refresh()
 }catch(e){setError(e.message)}finally{setCorrectionBusy(false)}};
 const current=currentPublishedSchedule(schedules,today);
 const people=useMemo(()=>publishedTeamToday(current,today,clock,presence,staff),[current,today,staff,presence,clock]);
 const gaps=(current?.openCoverage||[]).filter(r=>r.date===today);
 const hasCoverage=gaps.length>0||(current?.coverageAssignments||current?.coverageReinforcements||[]).some(r=>r.date===today);
 return <section className="ti-team-today" aria-label="Equipe de hoje">
  <header className="tt-panel tt-hero"><div className="tt-hero-row"><div className="tt-heading">
   <small>Operação{unitLabel?' · '+unitLabel:''}</small><h1>Equipe de hoje</h1><p>{todayLabel(today)}</p>
  </div><div className="tt-refresh-group">
   <button type="button" className="tt-refresh" onClick={()=>refresh({force:true})} disabled={busy} aria-busy={busy}><RefreshCw size={17} aria-hidden="true"/>{busy?'Atualizando…':'Atualizar'}</button>
   <p className="tt-updated" aria-live="polite">{updatedAt?<time dateTime={updatedAt.toISOString()}>Atualizado às {clockFormat.format(updatedAt)}</time>:null}</p>
  </div></div>
  <div className="tt-metrics">
   {current&&<span className="tt-metric"><UsersRound size={15} aria-hidden="true"/>{plural(people.length,'escalado','escalados')}</span>}
   {gaps.length>0&&<span className="tt-metric tt-tone-attention"><AlertCircle size={15} aria-hidden="true"/>{plural(gaps.length,'cobertura pendente','coberturas pendentes')}</span>}
   <p>Escala e presença são registros diferentes.</p>
  </div></header>
  {error&&<p className="tt-message tt-tone-attention" role="alert">{error}</p>}
  {!error&&busy&&!updatedAt&&<p className="tt-message" role="status">Carregando equipe…</p>}
  {!error&&!busy&&people.length===0&&<p className="tt-message">{current?'Não há colaboradores escalados para trabalhar hoje nesta publicação.':'Sem escala oficial publicada para este mês.'}</p>}
  {current&&!current.dailyProgramme&&<p className="tt-message" role="status">Publicação anterior sem horários congelados. Revise e publique uma nova versão para completar.</p>}
  {people.length>0&&<div className="tt-shifts">
   {Object.entries(shiftLabels).map(([key,shift])=>{
    const group=people.filter(p=>(Object.hasOwn(shiftLabels,p.shift)?p.shift:'other')===key);
    if(!group.length)return null;
    const Icon=key==='manha'?Sun:key==='noite'?Moon:Clock3;
    const hours=[...new Set(group.filter(p=>p.start&&p.end).map(p=>p.start+'–'+p.end))];
    return <section key={key} className={'tt-panel tt-shift tt-shift-'+key} aria-label={'Equipe '+shift}>
     <div className="tt-section-head"><span className="tt-icon"><Icon size={20} aria-hidden="true"/></span><div><h2>{shift}</h2>
      <small>{hours.length===1?hours[0]:hours.length>1?'Horários por pessoa':'Sem horário publicado'}</small></div>
      <span className="tt-count">{plural(group.length,'escalado','escalados')}</span></div>
     <div className="tt-people">{group.map(p=>{
      const [status,tone]=displayStatus(p);
      return <article key={p.uid} className="tt-person">
       <div className="tt-identity"><span className="tt-avatar" aria-hidden="true">{p.name.trim().slice(0,2).toLocaleUpperCase('pt-BR')}</span><div><strong>{p.name}</strong><small>{sectors[p.sector]||'Setor não informado'}</small></div></div>
       <div className="tt-person-meta"><small>{p.start&&p.end?p.start+'–'+p.end:'Sem horário publicado'}</small><span className={'tt-badge tt-tone-'+tone} title={p.label}>{status}</span></div>
      </article>;
     })}</div>
    </section>;
   })}
  </div>}
  {hasCoverage&&<section className="tt-panel tt-coverage" aria-label="Coberturas do dia"><div className="tt-section-head">
   <span className="tt-icon"><Layers size={20} aria-hidden="true"/></span><div><h2>Coberturas do dia</h2><small>Apoios extras, sem duplicar a equipe.</small></div>
  </div><CoverageMiniatures schedule={current} date={today} compact/></section>}
  <details className="tt-panel ti-team-correction"><summary>Corrigir presença de um funcionário</summary><p>Ajustes são auditados. Use somente após conferir a ocorrência real; motivos pessoais permanecem restritos à gestão.</p>
   <form onSubmit={submitCorrection}><label>Funcionário<select required value={correction.targetUid} onChange={e=>setCorrection(p=>({...p,targetUid:e.target.value}))}><option value="">Selecione um colaborador</option>{staff.map(p=><option key={p.id} value={p.id}>{p.name}{p.accountUid?'':' · sem conta'}</option>)}</select></label>
   <label>Data da jornada<input required type="date" max={today} value={correction.workDay} onChange={e=>setCorrection(p=>({...p,workDay:e.target.value}))}/></label>
   <label>Situação corrigida<select value={correction.status} onChange={e=>setCorrection(p=>({...p,status:e.target.value}))}><option value="working">Em serviço</option><option value="on_break">Em intervalo</option><option value="finished">Turno encerrado</option><option value="absent">Ausência confirmada</option></select></label>
   <label>Justificativa gerencial<textarea required minLength={8} maxLength={240} value={correction.reason} onChange={e=>setCorrection(p=>({...p,reason:e.target.value}))}/></label>
   <button disabled={correctionBusy||!correction.targetUid} type="submit">{correctionBusy?"Registrando…":"Salvar correção auditada"}</button></form>
   {correctionNotice&&<p role="status">{correctionNotice}</p>}
  </details>
 </section>;
}
