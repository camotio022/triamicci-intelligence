import React from 'react';
import { CalendarDays, History, Layers3, ShieldCheck, UsersRound } from 'lucide-react';
import './approved-planning-chrome.css';

export function PlanningBrand({onClick}) {
  return <button type="button" className="ap-brand" onClick={onClick} aria-label="Abrir Operação da cozinha">
    <span className="ap-brand-mark"><Layers3 aria-hidden="true" size={22}/></span>
    <span><strong>Triamicci</strong><small>Intelligence</small></span>
  </button>;
}

export function PlanningTopShortcuts({page,navigate,canNavigate,historyActive,onHistory,desktop=false,onCoverage}) {
  const links=[
    {page:'schedule-planning',text:'Escalas',Icon:CalendarDays},
    {page:'coverage',text:'Cobertura',Icon:ShieldCheck,action:onCoverage},
    {page:'team-today',text:'Equipe do dia',short:'Equipe',Icon:UsersRound},
  ].filter(item=>canNavigate(item.page));
  if(page==='coverage'&&onHistory)links.push({page:'coverage-history',text:'Histórico',Icon:History,action:onHistory});
  return <nav className={desktop?'ap-desktop-shortcuts':'ap-top-shortcuts'} aria-label={desktop?'Atalhos de planejamento':'Acesso rápido de planejamento'}>
    {desktop&&<small>Planejamento</small>}
    {links.map(({page:target,text,short,Icon,action})=>{
     const current=historyActive?target==='coverage-history':target===page;
     return <button type="button" className="ap-route" key={target} aria-current={current?'page':undefined} onClick={action||(()=>navigate(target))}>
      <Icon aria-hidden="true" size={desktop?16:19}/><span>{desktop?text:(short||text)}</span>
     </button>;
    })}
  </nav>;
}
