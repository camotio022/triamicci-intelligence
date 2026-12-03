import {profileCan,normalizeOverrides} from './role-controls.js';

export const roleControlRef=unit=>unit.collection('configuration').doc('roleControls');
export const roleControlHistory=unit=>unit.collection('roleControlRevisions');
export const roleControlData=snap=>{
 const data=snap.data();
 return {revision:Number.isSafeInteger(data?.revision)&&data.revision>0?data.revision:0,overrides:normalizeOverrides(data?.overrides)};
};
export async function canUseAction(unit,member,action){
 return (await actionFlags(unit,member,{enabled:action})).enabled;
}
export async function actionFlags(unit,member,flags){
 const active=member?.status==='active'&&member.unitId===unit.id;
 const overrides=active&&member.role!=='admin'?(await roleControlRef(unit).get()).data()?.overrides:undefined;
 return Object.fromEntries(Object.entries(flags).map(([key,id])=>[key,active&&profileCan(member.role,id,overrides)]));
}
// The policy document participates in the same Firestore transaction as the write.
// An administrative change concurrent with an operational write triggers a retry.
export async function requireRoleAction(tx,unit,member,action){
 if(member?.status!=='active'||member.unitId!==unit.id||!profileCan(member.role,action))throw Error('FORBIDDEN');
 if(member.role==='admin')return;
 const policy=await tx.get(roleControlRef(unit));
 if(!profileCan(member.role,action,policy.data()?.overrides))throw Error('ROLE_ACTION_DISABLED');
}
