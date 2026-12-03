import React,{useEffect,useState} from 'react';
import {CalendarDays,Clock3,Users,Repeat2,Wallet,ChevronDown,Plus,X,ArrowRight,Check,AlertCircle} from 'lucide-react';
import {validOperationalPolicy} from '../server/coverage/operational.js';
import {proposedWeekdayHours,proposedSundayHours,validOperatingHours} from '../server/schedules/planned-journey.js';
import {validOperatingExceptions,validTimeOffExceptions} from '../server/schedules/operating-days.js';
import './coverage.css';
import './coverage-workbench.css';

const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const shifts={manha:'Manhã',noite:'Noite'};
const dateLabel=date=>date?date.split('-').reverse().join('/'):'A definir';
const rangeLabel=range=>range.start&&range.end?dateLabel(range.start)+(range.start===range.end?'':' – '+dateLabel(range.end)):'Novo período';
const boolLabel=value=>value===null?'A definir':value?'Sim':'Não';
export const coverageSettingsSections=[
 {id:'calendar',title:'Calendário operacional',description:'Feriados, movimento e folgas especiais',Icon:CalendarDays},
 {id:'team',title:'Equipe mínima',description:'Pessoas, habilidades e horários',Icon:Users},
 {id:'recurring',title:'Coberturas fixas',description:'Quem substitui quem',Icon:Repeat2},
 {id:'hours',title:'Funcionamento',description:'Turnos, intervalos e exceções',Icon:Clock3},
 {id:'rates',title:'Taxas e pagamentos',description:'Valores e prazos',Icon:Wallet},
];
export function normalizeCoveragePolicy(initial={}){
 return {holidays:initial.holidays||[],strongPeaks:initial.strongPeaks||[],peakPeriods:initial.peakPeriods||[],countManagement:initial.countManagement??null,
 managementPaid:initial.managementPaid??null,frontWeekdayMinimum:initial.frontWeekdayMinimum??null,recurring:initial.recurring||[],
 operatingExceptions:initial.operatingExceptions||[],timeOffExceptions:initial.timeOffExceptions||[],operatingHours:initial.operatingHours||{}};
}
const sig=value=>JSON.stringify(value);
function Action({children,onClick,disabled=false,kind='secondary',...props}){
 return <button type="button" className={'ti-settings-action '+kind} onClick={onClick} disabled={disabled} {...props}>{children}</button>;
}
function Remove({label,onClick,disabled}){
 return <Action kind="remove" aria-label={label} title={label} onClick={onClick} disabled={disabled}><X size={16}/></Action>;
}
function DateList({title,description,values,onChange,disabled}){
 const [date,setDate]=useState('');
 const add=()=>{if(!date||values.includes(date)||values.length>=90)return;onChange([...values,date].sort());setDate('')};
 return <section className="ti-settings-block">
  <header><div><h4>{title}</h4><p>{description}</p></div><span className="ti-settings-count">{values.length}</span></header>
  <div className="ti-settings-date-add"><label><span className="ti-settings-sr">{title} — nova data</span><input type="date" value={date} onChange={e=>setDate(e.target.value)} disabled={disabled} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add()}}}/></label><Action onClick={add} disabled={disabled||!date||values.includes(date)||values.length>=90}><Plus size={16}/> Adicionar</Action></div>
  {values.length?<div className="ti-settings-chips">{values.map((value,i)=><span key={value+'-'+i}>{dateLabel(value)}<Remove label={'Remover '+title+' '+dateLabel(value)} disabled={disabled} onClick={()=>onChange(values.filter((_,index)=>index!==i))}/></span>)}</div>:<p className="ti-settings-empty">Nenhuma data cadastrada.</p>}
 </section>;
}
function RuleList({title,description,items,onChange,empty,create,addLabel,max=90,summary,render,disabled}){
 const [expanded,setExpanded]=useState(null);
 const update=(index,patch)=>onChange(items.map((item,i)=>i===index?{...item,...patch}:item));
 const remove=index=>{onChange(items.filter((_,i)=>i!==index));setExpanded(null)};
 return <section className="ti-settings-block">
  <header><div><h4>{title}</h4><p>{description}</p></div><span className="ti-settings-count">{items.length}</span></header>
  {!items.length&&<p className="ti-settings-empty">{empty}</p>}
  <div className="ti-settings-list">{items.map((item,i)=><article className="ti-settings-rule" key={i}>
   <div className="ti-settings-rule-head"><button type="button" className="ti-settings-rule-toggle" aria-expanded={expanded===i} onClick={()=>setExpanded(expanded===i?null:i)}>{summary(item)}<ChevronDown size={16}/></button><Remove label={'Remover '+title.toLowerCase()+' '+(i+1)} onClick={()=>remove(i)} disabled={disabled}/></div>
   {expanded===i&&<div className="ti-settings-rule-body">{render(item,patch=>update(i,patch))}</div>}
  </article>)}</div>
  <Action disabled={disabled||items.length>=max} onClick={()=>{onChange([...items,create()]);setExpanded(items.length)}}><Plus size={16}/> {addLabel}</Action>
 </section>;
}
function RangeFields({range,change}){
 return <div className="ti-cov-fields"><label>Início<input type="date" required value={range.start} onChange={e=>change({start:e.target.value})}/></label><label>Fim<input type="date" required min={range.start||undefined} value={range.end} onChange={e=>change({end:e.target.value})}/></label></div>;
}
function Choice({label,value,onChange}){
 return <label>{label}<select value={String(value)} onChange={e=>onChange(e.target.value==='null'?null:e.target.value==='true')}><option value="null">A definir</option><option value="true">Sim</option><option value="false">Não</option></select></label>;
}
function PeopleSelect({label,value,onChange,people,other}){
 return <label>{label}<select required value={value} onChange={e=>onChange(e.target.value)}><option value="">Selecione</option>{people.filter(p=>p.status==='active'||p.uid===value).map(p=><option key={p.uid} value={p.uid} disabled={p.uid===other}>{p.name}{p.status!=='active'?' (inativo)':''}</option>)}{value&&!people.some(p=>p.uid===value)&&<option value={value}>Colaborador não disponível</option>}</select></label>;
}
export function CoveragePolicyForm({initial,people=[],save,busy,section,onSectionChange}){
 const normalized=normalizeCoveragePolicy(initial);
 const [baseline,setBaseline]=useState(normalized),[value,setValue]=useState(normalized);
 const [localSection,setLocalSection]=useState('calendar'),[feedback,setFeedback]=useState('');
 const active=section||localSection;
 const navigate=id=>onSectionChange?onSectionChange(id):setLocalSection(id);
 const dirty=sig(value)!==sig(baseline),remote=sig(normalized)!==sig(baseline);
 useEffect(()=>{if(!dirty&&remote){setBaseline(normalized);setValue(normalized)}},[sig(normalized),dirty,remote]);
 const set=(key,entry)=>{setFeedback('');setValue(old=>({...old,[key]:entry}))};
 const name=id=>people.find(person=>person.uid===id)?.name||'A definir';
 const invalidSection=!validOperatingHours(value.operatingHours)||!validOperatingExceptions(value.operatingExceptions)?'hours':!validTimeOffExceptions(value.timeOffExceptions)||!validOperationalPolicy({...normalizeCoveragePolicy(),holidays:value.holidays,strongPeaks:value.strongPeaks,peakPeriods:value.peakPeriods})?'calendar':!validOperationalPolicy({...normalizeCoveragePolicy(),recurring:value.recurring})?'recurring':!validOperationalPolicy(value)?'team':null;
 const submit=async e=>{
  e.preventDefault();if(busy||!dirty||remote)return;
  if(invalidSection){setFeedback('Confira os dados em '+coverageSettingsSections.find(s=>s.id===invalidSection).title+'.');navigate(invalidSection);return;}
  const result=await save(value);
  if(result){setBaseline(value);setFeedback('Regras salvas.');}
 };
 return <form className="ti-cov-policy ti-settings-policy ti-cwb-policy" noValidate onSubmit={submit}>
  {!section&&<nav className="ti-settings-nav" aria-label="Configurações operacionais">{coverageSettingsSections.filter(s=>s.id!=='rates').map(({id,title,Icon})=><button type="button" key={id} aria-pressed={active===id} onClick={()=>navigate(id)}><Icon size={17}/>{title}</button>)}</nav>}
  {active==='calendar'&&<div className="ti-settings-columns">
   <DateList title="Feriados" description="Dias com necessidade de equipe reforçada." values={value.holidays} onChange={v=>set('holidays',v)} disabled={busy}/>
   <DateList title="Picos de montagem" description="Dias com maior necessidade de montagem." values={value.strongPeaks} onChange={v=>set('strongPeaks',v)} disabled={busy}/>
   <RuleList title="Movimento alto" description="Ex.: temporada de fim de ano." items={value.peakPeriods} onChange={v=>set('peakPeriods',v)} empty="Nenhum período cadastrado." create={()=>({start:'',end:''})} addLabel="Adicionar período" max={12} summary={r=><strong>{rangeLabel(r)}</strong>} render={(r,change)=><RangeFields range={r} change={change}/>} disabled={busy}/>
   <RuleList title="Folgas especiais" description="Período de folga para uma pessoa ou turno." items={value.timeOffExceptions} onChange={v=>set('timeOffExceptions',v)} empty="Nenhuma folga especial." create={()=>({start:'',end:'',target:'shift',value:'manha'})} addLabel="Adicionar folga especial" summary={r=><div><strong>{r.target==='shift'?'Equipe da '+(shifts[r.value]||'').toLowerCase():name(r.value)}</strong><small>{rangeLabel(r)}</small></div>} render={(r,change)=><><RangeFields range={r} change={change}/><label>Folga para<select value={r.target+':'+r.value} onChange={e=>{const [target,value]=e.target.value.split(':');change({target,value})}}><optgroup label="Turno"><option value="shift:manha">Equipe da manhã</option><option value="shift:noite">Equipe da noite</option></optgroup><optgroup label="Colaborador">{people.filter(p=>p.status==='active'||r.value===p.uid).map(p=><option key={p.uid} value={'person:'+p.uid}>{p.name}</option>)}{r.target==='person'&&!people.some(p=>p.uid===r.value)&&<option value={'person:'+r.value}>Colaborador não disponível</option>}</optgroup></select></label></>} disabled={busy}/>
  </div>}
  {active==='team'&&<section className="ti-settings-block"><header><div><h4>Regras da equipe</h4><p>Defina como a inteligência avalia a quantidade de pessoas.</p></div></header><div className="ti-cov-fields"><label>Mínimo da frente em dia comum<input type="number" min={1} max={30} placeholder="A definir" value={value.frontWeekdayMinimum??''} onChange={e=>set('frontWeekdayMinimum',e.target.value===''?null:Number(e.target.value))}/></label><Choice label="Gestão conta para o mínimo da frente?" value={value.countManagement} onChange={v=>set('countManagement',v)}/></div><p>Os demais mínimos por setor, habilidade e horário são configurados na lista de regras abaixo.</p></section>}
  {active==='recurring'&&<section className="ti-settings-recurring">
   <section className="ti-settings-block ti-settings-management"><div><h4>Substituição da gestão</h4><p>Defina se a substituição entre gerente e subgerente gera taxa.</p></div><Choice label="Gera taxa?" value={value.managementPaid} onChange={v=>set('managementPaid',v)}/></section>
   <RuleList title="Quem cobre quem" description="A inteligência verifica as folgas e a disponibilidade antes de sugerir a cobertura." items={value.recurring} onChange={v=>set('recurring',v)} empty="Nenhuma cobertura fixa." create={()=>({absentId:'',coverId:'',paid:false,planning:false,mode:'smart'})} addLabel="Adicionar cobertura fixa" max={60} disabled={busy}
    summary={r=><div className="ti-settings-cover-summary"><div className="ti-settings-cover-names"><strong>{name(r.absentId)}</strong><ArrowRight size={15}/><strong>{name(r.coverId)}</strong></div><small>{r.weekdays===undefined?'Qualquer dia':r.weekdays.map(d=>weekdays[d]).join(', ')||'Dias a definir'} · {r.paid===null?'Taxa a definir':r.paid?'Remunerada':'Sem taxa'}{r.planning?' · '+(r.mode==='smart'?'Inteligente':r.mode==='additional'?'Reforço adicional':'Remanejamento'):''}</small></div>}
    render={(r,change)=><><div className="ti-cov-fields"><PeopleSelect label="Na folga fixa de" value={r.absentId} other={r.coverId} people={people} onChange={v=>change({absentId:v})}/><PeopleSelect label="Pessoa que cobre" value={r.coverId} other={r.absentId} people={people} onChange={v=>change({coverId:v})}/></div><fieldset><legend>Dias em que a regra se aplica</legend><label className="ti-cov-check"><input type="checkbox" checked={r.weekdays===undefined} onChange={e=>change({weekdays:e.target.checked?undefined:[]})}/>Qualquer dia</label>{r.weekdays!==undefined&&<div className="ti-settings-days">{weekdays.map((label,day)=><label key={day}><input type="checkbox" checked={r.weekdays.includes(day)} onChange={e=>change({weekdays:e.target.checked?[...r.weekdays,day].sort((a,b)=>a-b):r.weekdays.filter(d=>d!==day)})}/><span>{label}</span></label>)}</div>}</fieldset><label className="ti-cov-check"><input type="checkbox" checked={r.planning===true} onChange={e=>change({planning:e.target.checked})}/>Prever cobertura recorrente</label>{r.planning&&<label>Modalidade<select value={r.mode||'move'} onChange={e=>change({mode:e.target.value})}><option value="smart">Inteligente · avaliar alternativas</option><option value="move">Remanejar entre turnos (cozinheiros)</option><option value="additional">Reforço adicional (dobra a revisar)</option></select><small>Inteligente tenta remanejar sem desfalcar o turno original e avalia reforço adicional. Nenhuma dobra é autorizada automaticamente.</small></label>}<label className="ti-cov-check"><input type="checkbox" checked={r.paid===true} onChange={e=>change({paid:e.target.checked})}/>Cobertura remunerada</label>{r.paid===null&&<small>Taxa ainda não definida.</small>}</>}/>
  </section>}
  {active==='hours'&&<div className="ti-settings-columns">
   <section className="ti-settings-block"><header><div><h4>Horários dos turnos</h4><p>Jornadas de referência usadas no planejamento.</p></div></header>
    {Object.entries({weekdays:'Segunda a sábado',sunday:'Domingo'}).map(([day,label])=><section key={day} className="ti-settings-hours-group"><h5>{label}</h5>{Object.entries(shifts).map(([shift,title])=>{
     const slot=value.operatingHours[day]?.[shift];
     const change=next=>{const group={...value.operatingHours[day]};if(next)group[shift]=next;else delete group[shift];set('operatingHours',{...value.operatingHours,[day]:group})};
     return <details key={shift} className="ti-settings-rule" open={undefined}><summary className="ti-settings-hour-summary"><strong>{title}</strong><small>{slot?slot.start+'–'+slot.end:'A definir'}</small></summary><div className="ti-settings-rule-body">{slot?<><div className="ti-cov-fields">{Object.entries({start:'Entrada',breakStart:'Início da pausa',breakEnd:'Fim da pausa',end:'Saída'}).map(([key,label])=><label key={key}>{label}<input type="time" value={slot[key]} required onChange={e=>change({...slot,[key]:e.target.value})}/></label>)}</div><Action kind="remove" onClick={()=>change(null)}>Remover horário</Action></>:<Action onClick={()=>change({...(day==='weekdays'?proposedWeekdayHours[shift]:proposedSundayHours[shift])})}><Plus size={16}/> Definir horário</Action>}</div></details>
    })}</section>)}
   </section>
   <RuleList title="Funcionamento especial" description="Escolha quais turnos abrem em uma data ou período." items={value.operatingExceptions} onChange={v=>set('operatingExceptions',v)} empty="Nenhuma exceção cadastrada." create={()=>({start:'',end:'',shifts:['manha','noite']})} addLabel="Adicionar período especial" summary={r=><div><strong>{rangeLabel(r)}</strong><small>{r.shifts.length?r.shifts.map(s=>shifts[s]).join(' e ')+' aberta(s)':'Loja fechada'}</small></div>} render={(r,change)=><><RangeFields range={r} change={change}/><div className="ti-settings-switches">{Object.entries(shifts).map(([shift,title])=><label className="ti-cov-check" key={shift}><input type="checkbox" checked={r.shifts.includes(shift)} onChange={e=>change({shifts:e.target.checked?[...r.shifts,shift]:r.shifts.filter(s=>s!==shift)})}/>{title} aberta</label>)}</div></>} disabled={busy}/>
  </div>}
  {remote&&dirty&&<p role="alert" className="ti-settings-conflict"><AlertCircle size={17}/> As regras mudaram em outra sessão. Recarregue a versão atual antes de salvar.</p>}
  {feedback&&<p role="status" className="ti-settings-feedback">{feedback}</p>}
  <footer className="ti-settings-save"><span>{dirty?'Alterações não salvas':'Regras atualizadas'}</span><div>{dirty&&<Action onClick={()=>{setBaseline(normalized);setValue(normalized);setFeedback('')}} disabled={busy}>Descartar alterações</Action>}<button type="submit" className="ti-settings-primary" disabled={busy||!dirty||remote}><Check size={16}/> Salvar regras operacionais</button></div></footer>
 </form>;
}
