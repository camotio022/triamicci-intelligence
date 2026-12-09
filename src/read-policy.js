// Only these reads may outlive the short TTL while their unit's live stream is
// server-confirmed. Unknown endpoints keep the conservative short-lived policy.
export function readDomains(path,action){
 if(path==='/api/products/manage'&&action==='catalogReference')return ['catalog'];
 if(path==='/api/products/manage'&&action==='list')return ['stock','catalog'];
 if(path==='/api/production/manage'){
  if(action==='list')return ['stock','catalog','production','preparations'];
  if(action==='recipeSnapshot')return ['preparations','catalog'];
  if(['dayList','opsMural','opsList','productionHistory'].includes(action))return ['production'];
 }
 if(path==='/api/members/manage'&&action==='notifications')return ['notifications'];
 if(path==='/api/operations/stock'){
  if(['list','summary','lots','productActivity','v3Dashboard','v3Conference','storageList'].includes(action))return ['stock','catalog','production'];
  if(action==='shipmentsList')return ['receiving'];
  if(action==='v3Alerts')return ['kitchenAlerts'];
 }
 return null;
}

// Only scope writes whose complete set of affected domains is known. Unknown
// or older operations keep the fail-closed, full in-memory invalidation.
export function writeDomains(path,{action,module}={}){
 if(path==='/api/production/manage'){
  if(['saveRecipe','savePreparation','archiveRecipe'].includes(action))return ['production','preparations'];
  if(['opsPlan','opsTask','dayAdd','dayImport'].includes(action))return ['production'];
  if(['finish','opsRecord','opsReconcile','opsVoid','finishPortioning','reconcilePortioning'].includes(action))return ['production','stock'];
 }
 if(path==='/api/products/manage'&&['create','update','correctUnits','createPrepared'].includes(action))return ['catalog','stock','production'];
 if(path==='/api/operations/stock'){
  if(['receive','count','v3Count','v3Transfer','v3LossReport','v3LossApprove','v3LossReject'].includes(action))return ['stock'];
  if(['shipmentApprove','shipmentReject','shipmentInspect','v3InspectReceive','v3ApproveReceipt','v3RejectReceipt','v3Receive','v3OrderCreate','v3OrderStatus','v3Signal','v3ResolveSignal'].includes(action))return ['stock','receiving','kitchenAlerts'];
 }
 if(path==='/api/members/manage'&&['notificationRead','notificationOpen','notificationDelete','notificationRestore'].includes(action))return ['notifications'];
 if(path==='/api/members/manage'&&module==='labels'){
  if(action==='classifyProduct')return ['catalog'];
  if(['savePolicy','approvePolicy','issue','replace'].includes(action))return ['labels'];
 }
 return null;
}
