import {eligibleSkills,validateProfessionalProfile} from './profile-rules.js';
export function defaultStaffAvailability(shift,fixedWeekday){
 const days=['dom','seg','ter','qua','qui','sex','sab'];
 if(!['manha','noite'].includes(shift))return [];
 const weekday=shift==='manha'?{start:'08:00',end:'16:20',breakStart:'14:00',breakEnd:'15:00'}:{start:'14:00',end:'22:20',breakStart:'15:00',breakEnd:'16:00'};
 const sunday=shift==='manha'?{start:'08:00',end:'16:20',breakStart:'10:30',breakEnd:'11:30'}:{start:'12:00',end:'20:20',breakStart:'14:00',breakEnd:'15:00'};
 return days.map((day,index)=>index===fixedWeekday?null:{day,...(index===0?sunday:weekday)}).filter(Boolean);
}
// Prévia determinística: nunca vincular contas somente pelo nome.
export const staffSeed=[
 ['Patrícia','Auxiliar de cozinha','cozinha','manha',1],
 ['Judson','Subgerente','gestao','noite',1],
 ['Suberlânio','Cozinheiro','cozinha','manha',1],
 ['Emilly','Atendente','frente','manha',1],
 ['Edileuza','Auxiliar de cozinha','cozinha','noite',1],
 ['Caroline','Atendente','frente','noite',2],
 ['Temotio','Cozinheiro','cozinha','manha',2],
 ['Ananda','Atendente','frente','manha',2],
 ['Rodolfo','Cozinheiro','cozinha','noite',3],
 ['Jucimara','Caixa','caixa','noite',3],
 ['Edielson','Gerente','gestao','manha',3],
 ['Francisco','Auxiliar de cozinha','cozinha','manha',4]
].map(([name,jobTitle,sector,shift,fixedWeekday])=>({name,jobTitle,sector,shift,fixedWeekday}));
export const normalizeStaffName=name=>String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('pt-BR').replace(/\s+/g,' ');
export function samePossiblePerson(a,b){const x=normalizeStaffName(a),y=normalizeStaffName(b);return !!x&&!!y&&(x===y||x.startsWith(y+' ')||y.startsWith(x+' '));}
export function reconcileStaff(seed,registry,accounts){
 return seed.map(person=>{
  const namedRegistry=registry.filter(x=>normalizeStaffName(x.name)===normalizeStaffName(person.name));
  const namedAccounts=accounts.filter(x=>samePossiblePerson(x.name,person.name));
  return {...person,registryId:namedRegistry.length===1?namedRegistry[0].id:null,
   matches:namedRegistry.length,accountMatches:namedAccounts.length,
   state:namedRegistry.length>1?'ambiguous':namedRegistry.length===1?'existing':namedAccounts.length?'needs_review':'new'};
 });
}

export function validateManualStaff(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const {name,jobTitle,sector,shift,fixedWeekday,sundayFixedWeekday=null,status='active',skills=[],certifications=[],email='',notes=''}=input;
 if(typeof name!=='string'||name.trim().length<2||name.trim().length>100||typeof jobTitle!=='string'||!jobTitle.trim()||jobTitle.trim().length>80||jobTitle.trim().length<2)return null;
 if(!['cozinha','frente','caixa','apoio','gestao'].includes(sector)||!['manha','noite','intermediario','variavel'].includes(shift))return null;
 if(!Number.isInteger(fixedWeekday)||fixedWeekday<1||fixedWeekday>6)return null;
 if(sundayFixedWeekday!==null&&(!Number.isInteger(sundayFixedWeekday)||sundayFixedWeekday<1||sundayFixedWeekday>6))return null;
 if(!['active','inactive'].includes(status))return null;
 const validSkills=eligibleSkills(sector);
 if(!Array.isArray(skills)||!Array.isArray(certifications)||new Set(skills).size!==skills.length||new Set(certifications).size!==certifications.length||!skills.every(s=>validSkills.includes(s))||!certifications.every(s=>skills.includes(s)))return null;
 const normalizedEmail=normalizeStaffEmail(email);
 if(normalizedEmail===null)return null;
 const professional=validateProfessionalProfile({sector,jobTitle,shift,skills,certifications,availability:input.availability??defaultStaffAvailability(shift,fixedWeekday),notes});
 if(!professional)return null;
 const {sectorExceptions,...profile}=professional;
 return {name:name.trim().replace(/\s+/g,' '),normalizedName:normalizeStaffName(name),...profile,fixedWeekday,sundayFixedWeekday,email:normalizedEmail,status,accountUid:null,source:'manual'};
}

export function normalizeStaffEmail(value){
 if(typeof value!=='string')return null;
 const email=value.trim().toLowerCase();
 return email.length<=254&&(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))?email:null;
}
export function staffIdentityConflict(people,staff){
 return people.some(p=>normalizeStaffName(p.name)===staff.normalizedName||Boolean(staff.email&&normalizeStaffEmail(p.email||'')===staff.email));
}
