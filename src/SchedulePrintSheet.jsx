import React,{useEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import {Printer, X} from 'lucide-react';
import {buildSchedulePrint,printDate,printWeekdays} from './schedule-print-model.js';
import './schedule-print-sheet.css';

const printPeriod=new Intl.DateTimeFormat('pt-BR',{year:'numeric',month:'long',timeZone:'UTC'});
const joinPeople=people=>people.map(p=>p.name).join(', ');
function People({list,columns=1}){
 return <ul className="tsp-people" style={{'--tsp-columns':columns}}>{list.map(p=><li key={p.uid}>{p.name}</li>)}</ul>;
}
export default function SchedulePrintSheet({plan,members,policy,unit,close}){
 const dialog=useRef(null);
 useEffect(()=>{const el=dialog.current;if(el&&!el.open)el.showModal();},[]);
 const model=buildSchedulePrint({plan,members,policy});
 const official=plan.status==='published'&&!plan.archivedAt;
 const historical=['withdrawn','superseded'].includes(plan.status)||plan.archivedAt;
 const condensed=model.size>30;
 const reportLabel=historical?'Histórico':official?'Publicada':'Rascunho';
 const headerNote=unit?unit+' · '+reportLabel:reportLabel;
 const varying=[...new Map([...model.variableHours,...model.omitted].map(p=>[p.uid,p])).values()];
 const compactNote=(people)=>people.length>12?joinPeople(people.slice(0,12))+' e mais '+(people.length-12):joinPeople(people);
 const sheet=<article className={'tsp-sheet'+(condensed?' tsp-dense':'')} aria-label="Escala em quadros">
   <header className="tsp-header">
    <div><div className="tsp-eyebrow">Triamicci / Mural da equipe</div><h1>Escala em quadros</h1></div>
    <div className="tsp-meta"><strong>{printPeriod.format(new Date(plan.period+'-01T12:00:00Z'))}</strong><span>{headerNote}{plan.revision?' · v'+plan.revision:''}</span></div>
   </header>
   <section aria-label="Quem folga em cada dia">
    <div className="tsp-section-title"><h2><span>01</span> Quem folga em cada dia</h2><small>Semana habitual</small></div>
    <div className="tsp-week">
     {printWeekdays.map((day,i)=><article className={'tsp-day'+(i===6?' tsp-day-sunday':'')} key={day}>
      <h3>{day}</h3>{i===6?<p>Folga por data.<br/>Veja os domingos abaixo.</p>:model.regular[i].length?<People list={model.regular[i]} columns={model.regular[i].length>8?2:1}/>:<p>Sem folgas fixas cadastradas.</p>}
     </article>)}
    </div>
   </section>
   <section aria-label="Quem entra em cada horário">
    <div className="tsp-section-title"><h2><span>02</span> Quem entra em cada horário</h2><small>Jornadas habituais · Segunda a sábado</small></div>
    {model.groups.length?<div className={'tsp-shifts tsp-shifts-'+model.groups.length}>
     {model.groups.map(group=><article className={'tsp-shift tsp-'+group.shift} key={group.key}>
      <header><h3>{group.label}</h3><div><small>Entrada</small><b>{group.start}</b></div>
       <div><small>Intervalo</small><b>{group.breakStart&&group.breakEnd?group.breakStart+' a '+group.breakEnd:'Não informado'}</b></div>
       <div><small>Saída</small><b>{group.end}</b></div></header>
      <People list={group.people} columns={model.groups.length>2?4:5}/>
     </article>)}
    </div>:<p className="tsp-plain">Nenhum horário habitual completo nesta versão.</p>}
   </section>
   <section aria-label="Domingos de folga">
    <div className="tsp-section-title"><h2><span>03</span> Domingos de folga</h2><small>O dia ao lado do nome é outra folga da semana</small></div>
    <div className="tsp-sundays" style={{'--tsp-sundays':model.sundays.length||1}}>
     {model.sundays.map(sun=><article className="tsp-sunday" key={sun.date}><h3>Domingo {printDate(sun.date)}</h3>
      {sun.people.length?<ul className="tsp-people" style={{'--tsp-columns':2}}>{sun.people.map(p=><li key={p.uid}><b>{p.name}</b>{p.extra.length?<span> · {p.extra.join(' / ')}</span>:p.additional?null:<span> · outra folga a conferir</span>}</li>)}</ul>:<p>Sem folgas cadastradas.</p>}
     </article>)}
    </div>
   </section>
   <aside className="tsp-note" aria-label="Exceções e observações">
    <p>{plan.roster?.sundayPolicy==='replacement'?'Na semana do seu domingo, valem o domingo e o dia indicado ao lado, no lugar das folgas fixas.':'Consulte a escala publicada para confirmar as folgas na semana do domingo.'}</p>
    {model.specials.length>0&&<p><b>Funcionamento especial:</b> {model.specials.join(' · ')}{model.moreSpecials?' · demais datas no app':''}.</p>}
    {model.variableRest.length>0&&<p><b>Folgas variáveis ou não informadas:</b> {compactNote(model.variableRest)}.</p>}
    {model.missingSunday.length>0&&<p><b>Domingos não informados:</b> {compactNote(model.missingSunday)}.</p>}
    {model.missingHours.length>0&&<p><b>Horário não informado:</b> {compactNote(model.missingHours)}.</p>}
    {varying.length>0&&<p><b>Horários diferentes por data:</b> {compactNote(varying)}. Confira a jornada do dia no app.</p>}
   </aside>
   <footer><strong>{reportLabel.toUpperCase()}{official?' · ESCALA DO MURAL':' · NÃO É A ESCALA OFICIAL'}</strong><span>A4 paisagem · {model.size} pessoas</span></footer>
  </article>;
 return createPortal(<>
 <div className="tsp-print-host">{sheet}</div>
<dialog className="tsp-preview" ref={dialog} aria-label="Prévia da escala para imprimir" onClose={close}>
  <div className="tsp-toolbar"><strong>Prévia de impressão</strong><span>A4 paisagem</span>
   <button type="button" onClick={()=>window.print()}><Printer size={16} aria-hidden="true"/> Imprimir / salvar PDF</button>
   <button type="button" aria-label="Fechar prévia" onClick={()=>dialog.current?.close()}><X size={19} aria-hidden="true"/></button>
  </div>
  <div className="tsp-viewport">{sheet}</div>
 </dialog>
 </>,document.body);
}
