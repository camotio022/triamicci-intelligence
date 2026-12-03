import React from 'react';
import './published-roster.css';
const shiftName={manha:'Manhã',noite:'Noite'};
const sectorName={cozinha:'Cozinha',frente:'Frente',gestao:'Gestão',caixa:'Caixa',apoio:'Apoio'};
const dateLabel=d=>d.split('-').reverse().join('/');
export default function CoverageMiniatures({schedule,date,showDate=false}){
 const rows=(schedule?.coverageAssignments||schedule?.coverageReinforcements||[]).filter(r=>!date||r.date===date);
 const gaps=(schedule?.openCoverage||[]).filter(r=>!date||r.date===date);
 if(!rows.length&&!gaps.length)return null;
 return <div className="ti-cover-miniatures" aria-label="Coberturas da escala">
 {rows.map(r=><article className={"ti-cover-mini"+(r.status==='fixed_planned'?' ti-cover-pending':'')} key={r.id}><header><strong>{r.name}{r.external?' · Externo':''}</strong><small>{r.status==='fixed_planned'?(r.planningState==='confirmed'?'Planejamento confirmado · execução a validar':'Substituto previsto · execução a validar'):r.status==='remanejamento'?'Remanejamento':r.status==='completed'||r.status==='paid'?'Cobertura realizada':'Cobertura aprovada'}</small></header>
 <span>{r.absentName?(r.status==='fixed_planned'?'Previsto para cobrir ':'Cobrindo ')+r.absentName:r.absentId?'Cobrindo '+((schedule.entries||[]).find(e=>e.uid===r.absentId)?.name||'colaborador'):'Reforço de '+(sectorName[r.sector]||'equipe')}</span>
 <small>{showDate?dateLabel(r.date)+' · ':''}{shiftName[r.shift]||'Turno'} · {r.second.start}–{r.second.end}</small>
 {r.second.breakStart&&r.second.breakEnd&&<small>Intervalo {r.second.breakStart}–{r.second.breakEnd}</small>}
 </article>)}
 {gaps.map((r,i)=><article className="ti-cover-mini ti-cover-pending" key={r.date+'|'+r.shift+'|'+r.sector+'|'+i}><strong>Cobertura pendente</strong><small>{showDate?dateLabel(r.date)+' · ':''}{shiftName[r.shift]||'Turno'} · {sectorName[r.sector]||'Equipe'}</small><span>{r.reason}</span></article>)}
 </div>;
}
