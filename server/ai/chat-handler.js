import {authenticate,checkRequest,getDb,membership,send} from '../_lib.js';
import {sendQuotaError} from '../quota-error.js';
import {can} from '../permissions/v31-policy.js';
import {AI_ENABLED,requireAiAccess} from './permissions-v1.js';
import {readConversation,saveConversation} from './history-handler.js';
import {readLocalAssistant} from './local-assistant.js';

function frame(res,event){res.write('data: '+JSON.stringify(event)+'\n\n');}
export default async function chatHandler(req,res){
 if(!checkRequest(req,res))return;
 res.setHeader('Cache-Control','no-store');
 try{
  const actor=await authenticate(req),member=await membership(actor.uid);
  if(!member?.unitId||member.status!=='active'||!can(member.role,'stock.view')||req.terminalIdentity||
   AI_ENABLED()&&!requireAiAccess(member,'stock'))
   return send(res,403,'Acesso ao assistente não autorizado para esta sessão.');
  const {message,image,threadId}=req.body||{};
  if(typeof message!=='string'||message.trim().length<2||message.length>1800)
   return send(res,400,'Escreva uma pergunta válida de até 1800 caracteres.');
  if(image!==null&&image!==undefined)
   return send(res,400,'Por privacidade, o assistente não processa anexos nesta etapa. Envie a pergunta em texto.');
  const db=getDb();
  // There is deliberately no external provider path here. Neither raw text,
  // attachments, conversation history nor operational results leave this handler.
  const previousMessages=await readConversation(db,member,actor.uid,threadId);
  const result=await readLocalAssistant(db,member,message,{previousMessages});
  await db.collection('auditLogs').add({event:'ai.local.read',unitId:member.unitId,actorUid:actor.uid,kind:result.kind,at:new Date()});
  let historySaved=false;
  try{historySaved=await saveConversation(db,member.unitId,actor.uid,threadId,message.trim(),result.answer,false,result.card);}
  catch(error){console.error('Assistant history write:',error.name);}
  if(req.body?.stream===true){
   res.statusCode=200;
   res.setHeader('Content-Type','text/event-stream; charset=utf-8');
   res.setHeader('Cache-Control','no-cache, no-transform');
   res.setHeader('X-Accel-Buffering','no');res.flushHeaders?.();
   frame(res,{type:'delta',text:result.answer});
   frame(res,{type:'done',historySaved,...(result.card?{card:result.card}:{})});
   return res.end();
  }
  return send(res,200,'Consulta concluída.',{answer:result.answer,historySaved,...(result.card?{card:result.card}:{})});
 }catch(error){
  if(error.message==='UNAUTHENTICATED')return send(res,401,'Faça login novamente.');
  if(sendQuotaError(res,error))return;
  console.error('Assistant local query:',error.name);
  return send(res,503,'Não foi possível consultar a fonte agora. Nenhuma operação foi alterada.');
 }
}
