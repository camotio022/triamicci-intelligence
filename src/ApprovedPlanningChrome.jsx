import React from 'react';
import { ArrowLeft, CalendarDays, History, Layers3, MapPin, ShieldCheck, UsersRound } from 'lucide-react';
import './approved-planning-chrome.css';

export function PlanningBrand({onClick}) {
  return <button type="button" className="ap-brand" onClick={onClick} aria-label="Abrir Operação da cozinha">
    <span className="ap-brand-mark"><Layers3 aria-hidden="true" size={22}/></span>
    <span><strong>Triamicci</strong><small>Intelligence</small></span>
  </button>;
}
export default function ApprovedPlanningChrome({page, unitLabel, navigate, goBack, canNavigate, historyActive, onHistory}) {
  const coverage=page==='coverage';
  const primary=[
    {page:'schedule-planning',text:'Escalas',Icon:CalendarDays},
    {page:'coverage',text:'Cobertura',Icon:ShieldCheck}
  ];
  if(coverage) primary.reverse();
  const pages=primary.filter(item=>canNavigate(item.page));
  const people=canNavigate('team-today')&&{page:'team-today',text:'Equipe do dia',short:'Equipe',Icon:UsersRound};
  const history=coverage&&onHistory&&{page:'coverage-history',text:'Histórico',Icon:History,action:onHistory};
  function link({page:target,text,short,Icon,action},mobile=false) {
    const current=historyActive?target==='coverage-history':target===page;
    return <button type="button" className="ap-route" key={target} aria-current={current?'page':undefined}
      onClick={action||(()=>navigate(target))}>
      <Icon aria-hidden="true" size={19}/><span>{mobile?(short||text):text}</span>
    </button>;
  }
  return <>
    <aside className="ap-rail" aria-label="Área de planejamento">
      <PlanningBrand onClick={()=>navigate('kitchen')}/>
      {coverage&&unitLabel&&<p className="ap-unit"><MapPin size={16} aria-hidden="true"/><strong>{unitLabel}</strong></p>}
      <nav aria-label="Navegação de planejamento">
        <small>{coverage?'Operação':'Planejamento'}</small>
        {[...pages,people,history].filter(Boolean).map(item=>link(item))}
      </nav>
      <div className="ap-rail-tail">
        {!coverage&&unitLabel&&<p><strong>{unitLabel}</strong></p>}
        <button type="button" className="ap-route" onClick={goBack}><ArrowLeft aria-hidden="true" size={16}/>Voltar</button>
      </div>
    </aside>
    <nav className="ap-bottom" aria-label="Acesso rápido de planejamento">
      {[...pages,people,history].filter(Boolean).map(item=>link(item,true))}
    </nav>
  </>;
}
