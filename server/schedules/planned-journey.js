import {minutes} from '../coverage/engine.js';
import {validDate} from './rules.js';

export const proposedWeekdayHours={
 manha:{start:'08:00',breakStart:'14:00',breakEnd:'15:00',end:'17:24'},
 noite:{start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'},
};

// Domingo mantém o funcionamento especial da unidade até revisão explícita.
export const proposedSundayHours={
 manha:{start:'08:00',breakStart:'10:30',breakEnd:'11:30',end:'16:20'},
 noite:{start:'12:00',breakStart:'14:00',breakEnd:'15:00',end:'20:20'},
};

export function validJourneyHours(value){
 if(!value)return false;
 const [start,breakStart,breakEnd,end]=['start','breakStart','breakEnd','end'].map(key=>minutes(value[key]));
 return [start,breakStart,breakEnd,end].every(time=>time!==null)&&start<breakStart&&breakStart<breakEnd&&breakEnd<end&&
  end-start-(breakEnd-breakStart)<=600;
}

export function validPlannedJourneys(journeys,period,members){
 if(!Array.isArray(journeys)||journeys.length>180)return false;
 const ids=new Set(members.map(person=>person.uid));
 const keys=new Set();
 for(const value of journeys){
  if(!value||!ids.has(value.uid)||!validDate(value.date)||!value.date.startsWith(period)||
   !['manha','noite'].includes(value.shift)||!validJourneyHours(value)||value.reviewed!==true||value.recurringFor!==undefined&&(!ids.has(value.recurringFor)||value.recurringFor===value.uid))return false;
  const key=value.uid+'|'+value.date;
  if(keys.has(key))return false;
  keys.add(key);
 }
 return true;
}

export function journeyOnDate(entry,day,person){
 const journey=entry?.type==='work'&&entry.journey;
 return journey&&validJourneyHours(journey)?journey:(person?.availability||[]).find(slot=>slot.day===day);
}

export function validOperatingHours(value){
 return value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.entries(value).every(([day,shifts])=>['weekdays','sunday'].includes(day)&&shifts&&
   typeof shifts==='object'&&!Array.isArray(shifts)&&
   Object.entries(shifts).every(([shift,hours])=>['manha','noite'].includes(shift)&&validJourneyHours(hours)));
}
