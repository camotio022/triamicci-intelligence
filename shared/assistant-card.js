const count=v=>Number.isInteger(v)&&v>=0?v:null;
const amount=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
const text=(v,size)=>typeof v==='string'?v.trim().slice(0,size):'';
const safeDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;
const hour=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?v:null;
export function assistantCard(value,{includePeople=false}={}){
 if(!value||typeof value!=='object')return null;
 const {type}=value;
 if(type==='stock'){
  const title=text(value.title,90);
  if(!title)return null;
  return {type,title,unit:text(value.unit,14),total:amount(value.total),reserve:amount(value.reserve),rotation:amount(value.rotation),
   source:['Último saldo registrado','Saldo calculado por movimentos','Conferência parcial','Saldo não confirmado'].includes(value.source)?value.source:'Saldo não confirmado'};
 }
 if(!['schedule','attendance','production'].includes(type)||!safeDate(value.date))return null;
 const date=value.date;
 if(type==='schedule'){
  const card={type,title:'Escala publicada',date,scheduled:count(value.scheduled),unconfirmedHours:count(value.unconfirmedHours),source:'Mural da equipe'};
  if(includePeople&&Array.isArray(value.people))card.people=value.people.slice(0,60).flatMap(p=>{
   const name=text(p?.name,90);return name?[{name,shift:text(p.shift,32),start:hour(p.start),end:hour(p.end)}]:[];
  });
  return card;
 }
 if(type==='attendance')return {type,title:'Presença registrada',date,source:'Equipe de hoje',
  ...Object.fromEntries(['scheduled','working','onBreak','absent','predicted','pendingExit','finished','recordedOutsideSchedule'].map(k=>[k,count(value[k])]))};
 return {type,title:'Produção do dia',date,source:'Fila de produção',
  ...Object.fromEntries(['planned','ongoing','completed','unknown'].map(k=>[k,count(value[k])]))};
}
