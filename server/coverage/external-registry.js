import {eligibleSkills,sectors} from '../team/profile-rules.js';
import {validDate} from '../schedules/rules.js';

export const EXTERNAL_COVERAGE_ACTIONS=new Set(['externalList','externalCreate','externalUpdate']);
export const externalProfessionals=unit=>unit.collection('coverageExternalProfessionals');
const days=['dom','seg','ter','qua','qui','sex','sab'];
const activeStates=['active','inactive'];
const validTime=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const validId=value=>typeof value==='string'&&/^[\w-]{1,128}$/.test(value);
const cleanString=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim().replace(/\s+/g,' '):null;

export function validateExternalProfessional(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const {sector,status='active',skills=[],certifications=[],availability=[],contact=''}=input;
 const name=cleanString(input.name,100),jobTitle=cleanString(input.jobTitle,80),contactValue=cleanString(contact,120);
 if(!name||name.length<2||!jobTitle||jobTitle.length<2||contactValue===null||!sectors.includes(sector)||!activeStates.includes(status))return null;
 if(!Array.isArray(skills)||!Array.isArray(certifications)||new Set(skills).size!==skills.length||
  new Set(certifications).size!==certifications.length||!skills.every(s=>eligibleSkills(sector).includes(s))||
  !certifications.every(s=>skills.includes(s)))return null;
 if(!Array.isArray(availability)||availability.length>7)return null;
 const slots=[];
 for(const slot of availability){
  if(!slot||!days.includes(slot.day)||slots.some(s=>s.day===slot.day)||!validTime(slot.start)||!validTime(slot.end)||slot.start>=slot.end)return null;
  const hasBreak=slot.breakStart!=null&&slot.breakStart!==''||slot.breakEnd!=null&&slot.breakEnd!=='';
  if(hasBreak&&(!validTime(slot.breakStart)||!validTime(slot.breakEnd)||slot.breakStart<=slot.start||slot.breakEnd>=slot.end||slot.breakStart>=slot.breakEnd))return null;
  slots.push({day:slot.day,start:slot.start,end:slot.end,breakStart:hasBreak?slot.breakStart:null,breakEnd:hasBreak?slot.breakEnd:null});
 }
 return {name,jobTitle,sector,status,contact:contactValue,skills:[...skills],certifications:[...certifications],
  availability:slots.sort((a,b)=>days.indexOf(a.day)-days.indexOf(b.day))};
}

export function externalAvailabilityFor(person,date){
 if(person?.status!=='active'||!validDate(date))return [];
 const day=days[new Date(date+'T12:00:00Z').getUTCDay()];
 return (person.availability||[]).filter(slot=>slot.day===day);
}

export function externalCanCover(person,date,slot){
 if(!slot||!validTime(slot.start)||!validTime(slot.end)||slot.start>=slot.end)return false;
 return externalAvailabilityFor(person,date).some(available=>{
  if(available.start>slot.start||available.end<slot.end)return false;
  if(!available.breakStart||available.breakEnd<=slot.start||available.breakStart>=slot.end)return true;
  return validTime(slot.breakStart)&&validTime(slot.breakEnd)&&slot.breakStart<=available.breakStart&&slot.breakEnd>=available.breakEnd;
 });
}

const output=(status,message,data={})=>({status,message,data});
const directoryFields=['name','jobTitle','sector','status','contact','skills','certifications','availability'];
const directoryRow=doc=>{const data=doc.data();return {uid:doc.id,...Object.fromEntries(directoryFields.filter(key=>data[key]!==undefined).map(key=>[key,data[key]]))};};

export async function handleExternalCoverageRegistry({action,body={},db,unit,actor,member,hasRole,signalChange}){
 if(!EXTERNAL_COVERAGE_ACTIONS.has(action))return output(400,'Ação externa inválida.');
 if(!actor?.uid||!member?.unitId||unit.id!==member.unitId)return output(403,'Apenas gerência.');
 const directory=externalProfessionals(unit), membership=db.doc('memberships/'+actor.uid);
 if(action==='externalList'){
  if(!hasRole(await membership.get(),member))return output(403,'Apenas gerência.');
  const snapshot=await directory.limit(201).get();
  if(snapshot.size>200)return output(409,'Cadastro externo acima do limite de consulta.');
  return output(200,'Profissionais externos carregados.',{professionals:snapshot.docs.map(directoryRow).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))});
 }
 const creating=action==='externalCreate';
 if(!creating&&!validId(body.id))return output(400,'Selecione um profissional externo.');
 const values=creating?validateExternalProfessional(body.professional):null;
 const changes=body.changes;
 if(creating&&!values||!creating&&(!changes||typeof changes!=='object'||Array.isArray(changes)||!Object.keys(changes).length||
  !Object.keys(changes).every(key=>directoryFields.includes(key))))return output(400,'Informe dados válidos para o profissional externo.');
 const ref=creating?directory.doc():directory.doc(body.id);
 return db.runTransaction(async tx=>{
  const [membershipDoc,prior,currentSize]=await Promise.all([tx.get(membership),tx.get(ref),creating?tx.get(directory.limit(200)):null]);
  if(!hasRole(membershipDoc,member))return output(403,'Apenas gerência.');
  if(creating&&currentSize.size>=200)return output(409,'Limite de 200 profissionais externos atingido.');
  if(!creating&&!prior.exists)return output(404,'Profissional externo não encontrado.');
  const previous=prior.data();
  const professional=creating?values:validateExternalProfessional({...previous,...changes});
  if(!professional)return output(400,'Informe dados válidos para o profissional externo.');
  const now=new Date(),meta={updatedAt:now,updatedBy:actor.uid};
  if(creating)tx.create(ref,{...professional,...meta,createdAt:now,createdBy:actor.uid});
  else tx.update(ref,{...professional,...meta});
  signalChange?.(tx);
  tx.create(db.collection('auditLogs').doc(),{event:creating?'coverage.external_created':'coverage.external_updated',unitId:member.unitId,actorUid:actor.uid,
   externalId:ref.id,previousStatus:previous?.status??null,status:professional.status,at:now});
  return output(creating?201:200,creating?'Profissional externo cadastrado.':'Cadastro externo atualizado.',{professional:{uid:ref.id,...professional}});
 });
}
