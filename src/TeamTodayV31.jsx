import {requestJson} from './api-client.js';
import {useUnitLive} from './useUnitLive.js';
import React,{useCallback,useEffect,useMemo,useState} from 'react';
import {restaurantDay} from '../server/schedules/restaurant-today.js';
import {currentPublishedSchedule,publishedTeamToday} from '../server/schedules/restaurant-today.js';
async function request(module,action,extra={}){
 return requestJson('/api/members/manage',{module,action,...extra},{sessionMessage:'Sessão expirada.',formatError:data=>data.message||'Dados indisponíveis.'});
}
export default function TeamTodayV31({unitId}){
 const [correction,setCorrection]=useState({targetUid:'',workDay:restaurantDay(),status:'working',reason:''}),[correctionBusy,setCorrectionBusy]=useState(false),[correctionNotice,setCorrectionNotice]=useState('');
 const [clock,setClock]=useState(()=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date()));
 const [today,setToday]=useState(()=>restaurantDay()),[staff,setStaff]=useState([]),[schedules,setSchedules]=useState([]),[presence,setPresence]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(true);
 const refresh=useCallback(async({silent=false}={})=>{setClock(new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date()));if(!silent)setBusy(true);try{
  const [a,b,c]=await Promise.all([request('schedules','list'),request('attendanceV31','teamToday'),request(undefined,'masterRegistryPreview')]);
  setToday(b.day);setSchedules((a.schedules||[]).filter(x=>x.status==='published'&&x.period===b.day.slice(0,7)));
  setPresence(Object.fromEntries((b.presence||[]).map(x=>[x.uid,x])));
  setStaff((c.registry||[]).filter(x=>x.status==='active'));
  setError('');
 }catch(e){setError(e.message)}finally{if(!silent)setBusy(false)}},[]);
 useUnitLive(unitId,initial=>refresh({silent:!initial}),{domains:['attendance','team','schedules']});
 useEffect(()=>{const timer=setInterval(()=>{setClock(new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date()));setToday(restaurantDay())},30000);return()=>clearInterval(timer)},[refresh]);
 const submitCorrection=async e=>{e.preventDefault();if(correctionBusy)return;setCorrectionBusy(true);setCorrectionNotice('');setError('');try{
  const result=await request('attendanceV31','correct',{...correction,requestId:crypto.randomUUID()});setCorrectionNotice(result.message);setCorrection(p=>({...p,reason:''}));await refresh()
 }catch(e){setError(e.message)}finally{setCorrectionBusy(false)}};
 const current=currentPublishedSchedule(schedules,today);
 const people=useMemo(()=>publishedTeamToday(current,today,clock,presence,staff).map(p=>{
  const shift=({manha:'Manhã',noite:'Noite',intermediario:'Intermediário',variavel:'Variável'})[p.shift]||'Turno não informado';
  return {...p,key:p.uid,shift,area:({cozinha:'Cozinha',frente:'Frente',caixa:'Caixa',apoio:'Apoio',gestao:'Gestão'})[p.sector]||'Setor não informado',
   status:p.label,timeLabel:p.start&&p.end?'Jornada publicada: '+p.start+'–'+p.end:'Horário não registrado na publicação'};
 }),[current,today,staff,presence,clock]);
 return <section className="ti-team-today" aria-label="Equipe de hoje">
  <header><div><small>OPERAÇÃO · {today}</small><h2>Equipe de hoje</h2><p>Escala publicada e presença registrada são informações diferentes.</p></div><button type="button" onClick={()=>refresh()} disabled={busy}>{busy?'Atualizando…':'Atualizar'}</button></header>
  {error&&<p role="alert">{error}</p>}
  {!error&&!busy&&people.length===0&&<p>{current?'Não há colaboradores escalados para trabalhar hoje nesta publicação.':'Sem escala oficial publicada para este mês.'}</p>}
  {current&&!current.dailyProgramme&&<p role="status">Publicação anterior sem horários congelados. Revise e publique uma nova versão para completar.</p>}
  {['Manhã','Intermediário','Tarde','Noite','Variável','Turno não informado'].map(shift=>{
   const group=people.filter(p=>p.shift===shift);
   return group.length?<section key={shift} className="ti-team-shift-group" aria-label={'Equipe '+shift}>
    <h3>{shift} <small>{group.length} escalado{group.length!==1?'s':''}</small></h3>
    <div className="ti-team-today-grid">{group.map(p=><article key={p.key} className={p.source==='employee'?'ti-live-confirmed':''}><strong>{p.name}</strong><small>{p.area} · {p.timeLabel}</small><span>{p.status}</span></article>)}</div>
   </section>:null;
  })}
  {!!current?.coverageReinforcements?.some(r=>r.date===today)&&<section className="ti-team-shift-group" aria-label="Reforços adicionais previstos"><h3>Reforços adicionais previstos</h3><p>Jornada adicional planejada, sem duplicar o total de pessoas e sem confirmar presença.</p><div className="ti-team-today-grid">{current.coverageReinforcements.filter(r=>r.date===today).map(r=><article key={r.id}><strong>{r.name}</strong><small>{r.shift==='manha'?'Manhã':'Noite'} · {r.second.start}–{r.second.end}</small><span>Previsão publicada</span></article>)}</div></section>}
  <details className="ti-team-correction"><summary>Corrigir presença de um funcionário</summary><p>Ajustes são auditados. Use somente após conferir a ocorrência real; motivos pessoais permanecem restritos à gestão.</p>
   <form onSubmit={submitCorrection}><label>Funcionário<select required value={correction.targetUid} onChange={e=>setCorrection(p=>({...p,targetUid:e.target.value}))}><option value="">Selecione um colaborador</option>{staff.map(p=><option key={p.id} value={p.id}>{p.name}{p.accountUid?'':' · sem conta'}</option>)}</select></label>
   <label>Data da jornada<input required type="date" max={today} value={correction.workDay} onChange={e=>setCorrection(p=>({...p,workDay:e.target.value}))}/></label>
   <label>Situação corrigida<select value={correction.status} onChange={e=>setCorrection(p=>({...p,status:e.target.value}))}><option value="working">Em serviço</option><option value="on_break">Em intervalo</option><option value="finished">Turno encerrado</option><option value="absent">Ausência confirmada</option></select></label>
   <label>Justificativa gerencial<textarea required minLength={8} maxLength={240} value={correction.reason} onChange={e=>setCorrection(p=>({...p,reason:e.target.value}))}/></label>
   <button disabled={correctionBusy||!correction.targetUid} type="submit">{correctionBusy?"Registrando…":"Salvar correção auditada"}</button></form>
   {correctionNotice&&<p role="status">{correctionNotice}</p>}
  </details>
 </section>;
}
