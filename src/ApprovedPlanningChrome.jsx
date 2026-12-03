import React from 'react';
import { ArrowLeft, CalendarDays, History, Layers3, MapPin, ShieldCheck, UsersRound } from 'lucide-react';
import './approved-planning-chrome.css';

export function PlanningBrand({onClick}) {
  return <button type="button" className="ap-brand" onClick={onClick} aria-label="Abrir Operação da cozinha">
    <span className="ap-brand-mark"><Layers3 aria-hidden="true" size={22}/></span>
    <span><strong>Triamicci</strong><small>Intelligence</small></span>
  </button>;
}

function PlanningLinks({page,navigate,canNavigate,historyActive,onHistory,mobile=false}) {
  const coverage=page==='coverage';
  const primary=[
    {page:'schedule-planning',text:'Escalas',Icon:CalendarDays},
    {page:'coverage',text:'Cobertura',Icon:ShieldCheck}
  ];
  if(coverage&&!mobile)primary.reverse();
  const links=primary.filter(item=>canNavigate(item.page));
  if(canNavigate('team-today'))links.push({page:'team-today',text:'Equipe do dia',short:'Equipe',Icon:UsersRound});
  if(coverage&&onHistory)links.push({page:'coverage-history',text:'Histórico',Icon:History,action:onHistory});
  return <nav className={mobile?'ap-top-shortcuts':undefined} aria-label={mobile?'Acesso rápido de planejamento':'Navegação de planejamento'}>
    {!mobile&&<small>{coverage?'Operação':'Planejamento'}</small>}
    {links.map(({page:target,text,short,Icon,action})=>{
     const current=historyActive?target==='coverage-history':target===page;
     return <button type="button" className="ap-route" key={target} aria-current={current?'page':undefined} onClick={action||(()=>navigate(target))}>
      <Icon aria-hidden="true" size={19}/><span>{mobile?(short||text):text}</span>
     </button>;
    })}
  </nav>;
}

export function PlanningTopShortcuts(props){return <PlanningLinks {...props} mobile/>;}

export default function ApprovedPlanningChrome({page,unitLabel,navigate,goBack,inert,...props}) {
  const coverage=page==='coverage';
  return <aside className="ap-rail" inert={inert||undefined} aria-label="Área de planejamento">
    <PlanningBrand onClick={()=>navigate('kitchen')}/>
    {coverage&&unitLabel&&<p className="ap-unit"><MapPin size={16} aria-hidden="true"/><strong>{unitLabel}</strong></p>}
    <PlanningLinks page={page} navigate={navigate} {...props}/>
    <div className="ap-rail-tail">
      {!coverage&&unitLabel&&<p><strong>{unitLabel}</strong></p>}
      <button type="button" className="ap-route" onClick={goBack}><ArrowLeft aria-hidden="true" size={16}/>Voltar</button>
    </div>
  </aside>;
}
