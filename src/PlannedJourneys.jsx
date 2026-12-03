import React,{useState} from 'react';
import {monthDates} from '../server/schedules/rules.js';
import {proposedWeekdayHours,proposedSundayHours,validJourneyHours} from '../server/schedules/planned-journey.js';

const reset={uid:'',date:'',shift:'manha',start:'',breakStart:'',breakEnd:'',end:'',reviewed:false};
const times=[['start','Entrada'],['breakStart','Início da pausa'],['breakEnd','Fim da pausa'],['end','Saída']];
const shifts={manha:'Manhã',noite:'Noite'};

export default function PlannedJourneys({period,people,roster,entries,updateRoster,editable,operatingHours={}}){
 const [form,setForm]=useState(reset);
 const [message,setMessage]=useState('');
 const journeys=roster.journeys||[];
 const dates=monthDates(period);
 const patch=value=>{setForm(old=>({...old,...value,reviewed:false}));setMessage('');};
 const weekday=form.date&&new Date(form.date+'T12:00:00Z').getUTCDay();
 const preset=form.date&&(weekday===0?(operatingHours.sunday?.[form.shift]||proposedSundayHours[form.shift]):
  operatingHours.weekdays?.[form.shift]||proposedWeekdayHours[form.shift]);
 const selected=entries.find(entry=>entry.uid===form.uid&&entry.date===form.date);
 function save(event){
  event.preventDefault();
  if(!selected||selected.type!=='work'){setMessage('Escolha um colaborador escalado para trabalhar nessa data.');return;}
  if(!validJourneyHours(form)||!form.reviewed){setMessage('Confira a ordem dos horários, o intervalo e o descanso nas datas vizinhas.');return;}
  const next=journeys.filter(item=>item.uid!==form.uid||item.date!==form.date);
  const {recurringFor,...manual}=form;
  updateRoster({...roster,journeys:[...next,manual]});
  setForm(reset);
  setMessage('Jornada registrada no rascunho.');
 }
 return <section className="sw-journeys" aria-label="Jornadas planejadas">
  <div className="sw-journey-list">
  {journeys.length===0&&<p className="sw-journey-empty">Nenhuma jornada diferente do horário habitual.</p>}
  {journeys.map(item=><div className="ti-schedule-list-item" key={item.uid+'|'+item.date}>
   <button disabled={!editable} className="ti-planning-row" type="button" onClick={()=>{setForm({...reset,...item,reviewed:false});setMessage('');}}>
    <strong>{people.find(person=>person.uid===item.uid)?.name||'Colaborador'}</strong>
    <span>{item.date.split('-').reverse().join('/')} · {shifts[item.shift]} · {item.start}–{item.end}{item.recurringFor?' · Cobertura fixa':''}</span>
   </button>
   {editable&&<button type="button" className="ti-schedule-recycle-action" onClick={()=>{
    updateRoster({...roster,journeys:journeys.filter(value=>value!==item)});
   }}>Remover</button>}
  </div>)}
  </div>
  {editable&&<form className="sw-journey-form" onSubmit={save}>
   <div className="sw-journey-context">
   <label>Colaborador<select required value={form.uid} onChange={event=>patch({uid:event.target.value})}>
    <option value="">Selecione</option>{people.map(person=><option key={person.uid} value={person.uid}>{person.name}</option>)}
   </select></label>
   <label>Data<input type="date" required min={dates[0]} max={dates.at(-1)} value={form.date} onChange={event=>patch({date:event.target.value})}/></label>
   <label>Turno planejado<select value={form.shift} onChange={event=>patch({shift:event.target.value})}>
    {Object.entries(shifts).map(([shift,label])=><option key={shift} value={shift}>{label}</option>)}
   </select></label>
   {preset&&<button type="button" onClick={()=>patch(preset)}>Preencher horário do turno</button>}
   </div>
   <div className="sw-journey-times">{times.map(([key,label])=><label key={key}>{label}<input required type="time" value={form[key]} onChange={event=>patch({[key]:event.target.value})}/></label>)}</div>
   <div className="sw-journey-footer"><label className="sw-journey-confirm"><input required type="checkbox" checked={form.reviewed} onChange={event=>setForm(old=>({...old,reviewed:event.target.checked}))}/> Conferi o intervalo e os descansos com as jornadas vizinhas</label>
   <button type="submit">Aplicar ao rascunho</button></div>
  </form>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
