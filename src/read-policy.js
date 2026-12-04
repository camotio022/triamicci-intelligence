// Only these reads may outlive the short TTL while their unit's live stream is
// server-confirmed. Unknown endpoints keep the conservative short-lived policy.
export const isTodayCountsHead=(path,body)=>path==='/api/operations/stock'&&body?.action==='todayCounts'&&body.before===undefined;
export const isMuralCurrentMonth=(path,body)=>path==='/api/members/manage'&&body?.module==='schedules'&&body.action==='list'&&body.muralView==='month'&&body.id===undefined;
export function readDomains(path,action,body){
 if(isTodayCountsHead(path,body))return ['stock','catalog'];
 if(isMuralCurrentMonth(path,body))return ['team','schedules','coverage'];
 if(path==='/api/products/manage'&&action==='list')return ['stock','catalog'];
 if(path==='/api/production/manage'){
  if(action==='list')return ['stock','catalog','production'];
  if(action==='dayList')return ['production'];
 }
 if(path==='/api/members/manage'&&action==='notifications')return ['notifications'];
 if(path==='/api/operations/stock'){
  if(['list','summary','lots','productActivity','v3Dashboard','v3Conference','storageList'].includes(action))return ['stock','catalog','production'];
  if(action==='v3Alerts')return ['stock'];
 }
 return null;
}
