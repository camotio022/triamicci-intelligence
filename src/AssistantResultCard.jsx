import React from 'react';
import {ArrowRight,Box,CalendarDays,ClipboardList,Clock3,Users} from 'lucide-react';
import {assistantCard} from '../shared/assistant-card.js';

const config={
 stock:{label:'Estoque',page:'inventory',link:'Ver no estoque',Icon:Box},
 schedule:{label:'Escalas',page:'mural',link:'Ver no Mural',Icon:CalendarDays},
 attendance:{label:'Presença',page:'team-today',link:'Ver equipe',Icon:Users},
 production:{label:'Produção',page:'production',link:'Ver fila',Icon:ClipboardList}
};
const count=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});
const prettyDate=date=>date?.split('-').reverse().join('/');
function Value({n,unit=''}){
 return n===null?<span className="ti-ai-unconfirmed">Não confirmado</span>:<>{count.format(n)}{unit&&<small> {unit}</small>}</>;
}
export default function AssistantResultCard({value}){
 const card=assistantCard(value,{includePeople:true});if(!card)return null;
 const {label,page,link,Icon}=config[card.type];
 const fields=card.type==='stock'?[['Reserva',card.reserve],['Giro',card.rotation]]:
  card.type==='schedule'?[['Escalados',card.scheduled],['Horário a confirmar',card.unconfirmedHours]]:
  card.type==='attendance'?[['Escalados',card.scheduled],['Em serviço',card.working],['Em intervalo',card.onBreak],['Só previstos',card.predicted],
   ...[['Ausências registradas',card.absent],['Saída a confirmar',card.pendingExit],['Turno encerrado',card.finished],['Ponto fora da escala',card.recordedOutsideSchedule]].filter(([,n])=>n>0)]:
  [['Planejadas',card.planned],['Em andamento',card.ongoing],['Concluídas',card.completed],...(card.unknown>0?[['Estado não confirmado',card.unknown]]:[])];
 return <section className="ti-ai-result" aria-label={card.title}>
  <div className="ti-ai-result-content">
   <div className="ti-ai-result-kicker"><Icon size={14} aria-hidden="true"/>{label}{card.date&&<time dateTime={card.date}>{prettyDate(card.date)}</time>}</div>
   <div className="ti-ai-result-head"><h2>{card.title}</h2>{card.type==='stock'&&<div className="ti-ai-result-total"><b><Value n={card.total} unit={card.unit}/></b><span>Total registrado</span></div>}</div>
   <dl className="ti-ai-result-facts">{fields.map(([name,n])=><div key={name}><dt>{name}</dt><dd><Value n={n} unit={card.unit}/></dd></div>)}</dl>
   {!!card.people?.length&&<ul className="ti-ai-result-people">{card.people.map((p,i)=><li key={i}><b>{p.name}</b><span>{p.start&&p.end?p.start+' às '+p.end:'Horário a confirmar'}</span></li>)}</ul>}
  </div>
  <footer className="ti-ai-result-source"><span><Clock3 size={13} aria-hidden="true"/>{card.source}</span><a href={'?page='+page}>{link}<ArrowRight size={13} aria-hidden="true"/></a></footer>
 </section>;
}
