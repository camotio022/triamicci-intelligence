// Scheduled runs can be materialized before anyone opens the checklist.
// An actual manual run, on the other hand, exists only after a person starts it.
export function checklistCardState({run}){
 const p=run?.progress;
 if(p?.status==='completed')return {kind:'completed',label:'Concluído'};
 if(p?.status==='problem')return {kind:'problem',label:'Com pendências'};
 if((p?.answered??0)>0||run?.model?.frequency==='manual')return {kind:'pending',label:'Em andamento'};
 return {kind:'not-started',label:'Não iniciado'};
}

export function checklistDaySections(data,now=new Date()){
 const counts={notStarted:0,inProgress:0,completed:0};
 if(!data)return {counts,groups:[]};
 const materialized=new Set(data.runs.map(run=>run.templateId));
 const cards=[...data.templates.filter(t=>t.model.frequency==='manual'||!materialized.has(t.id)).map(template=>({template})),...data.runs.map(run=>({run}))];
 const groups=[
  {key:'attention',title:'Precisa de atenção',cards:[]},
  {key:'upcoming',title:'Mais tarde',cards:[]},
  {key:'completed',title:'Concluídos',cards:[]}
 ];
 for(const card of cards){
  const model=card.run?.model||card.template.model;
  const state=checklistCardState(card);
  const overdue=state.kind!=='completed' && new Date(data.day+'T'+model.dueTime+':00-03:00')<now;
  if(state.kind==='completed'){counts.completed++;groups[2].cards.push({...card,model,state,overdue});}
  else{
   if(state.kind==='not-started')counts.notStarted++;else counts.inProgress++;
   groups[overdue||state.kind!=='not-started'?0:1].cards.push({...card,model,state,overdue});
  }
 }
 for(const group of groups)group.cards.sort((a,b)=>Number(b.overdue)-Number(a.overdue)||a.model.dueTime.localeCompare(b.model.dueTime));
 return {counts,groups:groups.filter(g=>g.cards.length)};
}
