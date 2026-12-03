import {getDb,authenticate,membership,checkRequest,send} from '../_lib.js';
import {isManagement} from './v31-policy.js';
import {applyRoleChanges,normalizeOverrides,roleChanges} from './role-controls.js';
import {roleControlData,roleControlRef,roleControlHistory} from './role-control-store.js';
import {signalUnitChange} from '../live-signal.js';
import {sendQuotaError} from '../quota-error.js';

const iso=value=>value?.toDate?.()?.toISOString?.()??null;
const historyEntry=(data,admin)=>({
 revision:data.revision,at:iso(data.at),by:data.by,restoredFrom:data.restoredFrom??null,changes:data.changes,
 ...(admin?{overrides:data.overrides}:{}),
});
const deny='Somente administradores em sessão pessoal podem alterar permissões.';
export default async function roleControlHandler(req,res){
 if(!checkRequest(req,res))return;
 res.setHeader('Cache-Control','no-store');
 try{
  const actor=await authenticate(req),member=await membership(actor.uid);
  if(!member?.unitId||!isManagement(member.role))return send(res,403,'Somente a gestão da unidade pode consultar o quadro.');
  const db=getDb(),unit=db.collection('units').doc(member.unitId),ref=roleControlRef(unit),history=roleControlHistory(unit);
  const {action,baseRevision,changes,restoreRevision,confirm}=req.body||{};
  const editor=member.role==='admin'&&!actor.terminalSessionId;
  if(action==='list'){
   const [snapshot,revisions]=await Promise.all([ref.get(),history.orderBy('revision','desc').limit(25).get()]);
   return send(res,200,'Permissões consultadas.',{...roleControlData(snapshot),canEdit:editor,history:revisions.docs.map(d=>historyEntry(d.data(),editor))});
  }
  if(!['apply','restore'].includes(action))return send(res,400,'Ação inválida.');
  if(!editor)return send(res,403,deny);
  if(confirm!==true||!Number.isSafeInteger(baseRevision)||baseRevision<0||
   action==='restore'&&(!Number.isSafeInteger(restoreRevision)||restoreRevision<0||restoreRevision>=baseRevision))return send(res,400,'Revise e confirme as alterações.');
  const result=await db.runTransaction(async tx=>{
   const [m,snap]=await Promise.all([tx.get(db.doc('memberships/'+actor.uid)),tx.get(ref)]);
   if(m.data()?.status!=='active'||m.data().unitId!==member.unitId||m.data().role!=='admin')throw Error('FORBIDDEN');
   const current=roleControlData(snap);
   if(current.revision!==baseRevision)throw Error('STALE_REVISION');
   let overrides;
   if(action==='apply')overrides=applyRoleChanges(current.overrides,changes);
   else if(restoreRevision===0)overrides={};
   else {
    const saved=await tx.get(history.doc(String(restoreRevision)));
    if(!saved.exists)throw Error('REVISION_NOT_FOUND');
    overrides=normalizeOverrides(saved.data().overrides);
   }
   const delta=roleChanges(current.overrides,overrides);
   if(!delta.length)return {...current,changed:false};
   const revision=current.revision+1,at=new Date(),by=String(m.data().name||'Administrador').slice(0,120);
   const next={revision,overrides};
   const event={...next,by,actorUid:actor.uid,at,changes:delta,restoredFrom:action==='restore'?restoreRevision:null};
   tx.set(ref,next);
   tx.create(history.doc(String(revision)),event);
   signalUnitChange(tx,db,member.unitId,['stock','production','coverage']);
   tx.create(db.collection('auditLogs').doc(),{event:action==='restore'?'permissions.restored':'permissions.updated',
    unitId:member.unitId,actorUid:actor.uid,at,revision,changes:delta,restoredFrom:event.restoredFrom});
   return {...next,changed:true};
  });
  return send(res,200,result.changed?'Permissões aplicadas.':'Nenhuma alteração a aplicar.',result);
 }catch(e){
  const errors={UNAUTHENTICATED:[401,'Faça login.'],FORBIDDEN:[403,deny],BAD_CHANGES:[400,'Há uma ação protegida ou inválida.'],STALE_REVISION:[409,'Outra pessoa alterou as permissões. Recarregue o quadro antes de aplicar.'],REVISION_NOT_FOUND:[404,'Versão não encontrada.']};
  if(errors[e.message])return send(res,...errors[e.message]);
  if(sendQuotaError(res,e))return;
  console.error('Role control:',e.message);return send(res,500,'Não foi possível concluir. Recarregue para confirmar a revisão atual.');
 }
}
