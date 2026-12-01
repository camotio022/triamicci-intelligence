import {monthDates,validDate} from './rules.js';

export const operatingShifts=['manha','noite'];

export function validOperatingExceptions(exceptions){
 if(!Array.isArray(exceptions)||exceptions.length>90)return false;
 const ranges=exceptions.filter(item=>item&&validDate(item.start)&&validDate(item.end)&&item.start<=item.end&&
  Array.isArray(item.shifts)&&item.shifts.every(shift=>operatingShifts.includes(shift))&&
  new Set(item.shifts).size===item.shifts.length);
 if(ranges.length!==exceptions.length)return false;
 const sorted=[...ranges].sort((a,b)=>a.start.localeCompare(b.start));
 return sorted.every((item,index)=>index===0||sorted[index-1].end<item.start);
}

export function shiftsOperatingOn(date,operatingExceptions=[]){
 return operatingExceptions.find(range=>range.start<=date&&date<=range.end)?.shifts??operatingShifts;
}

export function operatingExceptionsForMonth(period,exceptions=[]){
 const dates=monthDates(period);
 const start=dates[0], end=dates.at(-1);
 return exceptions.filter(range=>range.start<=end&&range.end>=start);
}

export function policyForSchedule(plan,policy={}){
 return {...policy,operatingExceptions:plan?.operatingExceptions||[]};
}
