import {TEAM_ROLES, isManagement} from './v31-policy.js';

export const PROFILE_NAMES = Object.freeze({
 admin:'Administrador', manager:'Gerente', submanager:'Subgerente', cook:'Cozinheiro', auxiliar:'Auxiliar',
});

export const ROLE_ACTIONS = Object.freeze([
 {id:'stock.signal',group:'Estoque',name:'Avisar falta ou disponibilidade',help:'Registra um aviso operacional, sem alterar o saldo.',editable:true},
 {id:'storage.count',group:'Estoque',name:'Conferir armazenamento',help:'Registra disponibilidade ou quantidade por local. A quantidade vai para revisão e não fecha a contagem oficial.',review:true,editable:true},
 {id:'stock.count.official',group:'Estoque',name:'Registrar contagem oficial',help:'Autoriza a contagem de saldo em Estoque. Continua restrito à gestão; não se confunde com a revisão por local.',management:true,editable:true},
 {id:'production.record',group:'Produção',name:'Registrar produção',help:'Registra a execução, transformação ou porcionamento. Não altera o direito de editar receitas.',editable:true},
 {id:'production.recipe.configure',group:'Produção',name:'Configurar receitas e substitutos',help:'Configura a ficha e os substitutos permitidos. É um acesso protegido da gestão.',management:true},
 {id:'schedule.view',group:'Escala e cobertura',name:'Consultar escala publicada',help:'A consulta operacional respeita o vínculo e o escopo do perfil. Esta regra não é editável pelo quadro.'},
 {id:'coverage.request',group:'Escala e cobertura',name:'Solicitar troca ou cobertura',help:'Envia um pedido para a gestão, sem alterar a escala publicada. O vínculo com a ficha continua obrigatório.',review:true,editable:true},
 {id:'coverage.approve',group:'Escala e cobertura',name:'Aprovar cobertura',help:'Decisão gerencial protegida. A aprovação continua sujeita às regras da escala e de separação entre solicitante e aprovador.',management:true},
 {id:'permissions.manage',group:'Administração',name:'Administrar permissões',help:'Reservado a administradores em sessão pessoal. Não pode ser delegado pelo quadro.',admin:true},
].map(Object.freeze));

const actions=new Map(ROLE_ACTIONS.map(row=>[row.id,row]));
export function profileCan(role,id,overrides={}){
 const row=actions.get(id);
 return Boolean(row&&TEAM_ROLES.includes(role)&&(!row.admin||role==='admin')&&
   (!row.management||isManagement(role))&&(!row.editable||role==='admin'||overrides?.[role]?.[id]!==false));
}
export function canCustomize(role,id){
 return role!=='admin'&&actions.get(id)?.editable===true&&profileCan(role,id);
}
export function normalizeOverrides(input){
 const result={};
 for(const role of TEAM_ROLES){
  const disabled=Object.fromEntries(ROLE_ACTIONS.filter(({id})=>input?.[role]?.[id]===false&&canCustomize(role,id)).map(({id})=>[id,false]));
  if(Object.keys(disabled).length)result[role]=disabled;
 }
 return result;
}
export function applyRoleChanges(previous,changes){
 if(!Array.isArray(changes)||!changes.length||changes.length>ROLE_ACTIONS.length*(TEAM_ROLES.length-1))throw Error('BAD_CHANGES');
 const next=normalizeOverrides(previous),seen=new Set();
 for(const item of changes){
  if(!item||typeof item.allowed!=='boolean'||!canCustomize(item.role,item.id)||seen.has(item.role+':'+item.id))throw Error('BAD_CHANGES');
  seen.add(item.role+':'+item.id);
  if(item.allowed)delete next[item.role]?.[item.id];
  else (next[item.role]??={})[item.id]=false;
 }
 return normalizeOverrides(next);
}
export function roleChanges(from,to){
 return TEAM_ROLES.flatMap(role=>ROLE_ACTIONS.flatMap(({id})=>{
  if(!canCustomize(role,id))return [];
  const before=profileCan(role,id,from),after=profileCan(role,id,to);
  return before===after?[]:[{role,id,before,after}];
 }));
}
