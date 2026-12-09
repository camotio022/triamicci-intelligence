import {restaurantDay} from '../../shared/operation-day.js';

export const productionWindowMs=48*60*60*1000;
export const timeValue=value=>value?.toMillis?.()??(value instanceof Date?value.getTime():typeof value==='string'?Date.parse(value):NaN);
export function productionDeadline(record){
 const explicit=timeValue(record?.dueAt),created=timeValue(record?.createdAt);
 return Number.isFinite(explicit)?explicit:Number.isFinite(created)?created+productionWindowMs:null;
}
export function productionTaskState(record,now=Date.now()){
 if(record?.status==='completed'||record?.status==='cancelled')return record.status;
 const deadline=productionDeadline(record);
 return deadline!==null&&deadline<=now?'overdue':record?.status==='partial'?'partial':'pending';
}
// The date buckets are only storage partitions, not the operational deadline.
export function productionCalendarDays(now=new Date(),count=3){
 return Array.from({length:count},(_,i)=>restaurantDay(new Date(now.getTime()-i*86400000)));
}
export function productionTaskDayLabel(task,now=new Date()){
 const created=timeValue(task?.createdAt);
 const plannedDay=task?.day||(Number.isFinite(created)?restaurantDay(new Date(created)):null);
 return plannedDay&&plannedDay===productionCalendarDays(now,2)[1]?'Planejada ontem':'';
}
export function retainRunForQueue(run,now=Date.now()){
 const at=timeValue(run?.at);
 return !run?.taskId&&run?.status!=='void'&&Number.isFinite(at)&&at<=now&&at>now-productionWindowMs;
}
