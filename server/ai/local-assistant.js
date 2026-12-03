import {can,isManagement} from '../permissions/v31-policy.js';
import {assistantCard} from '../../shared/assistant-card.js';
import {restaurantDay} from '../../shared/operation-day.js';
import {localStock} from './local-stock.js';
import {localTeam} from './local-team.js';

const normalize=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const hints='Posso consultar saldo por área, escala publicada, presença registrada e produção do dia. Por exemplo: “Quanto tem de arroz na Reserva e no Giro?”';
const concepts=[
 [/\b(giro|reserva)\b/, 'Giro é o estoque que fica à mão para o uso diário. Reserva é o estoque de apoio que repõe o Giro. A transferência muda o local, não a quantidade total.'],
 [/\b(escala|turno|folga)\b/, 'Comece pela equipe disponível, distribua turnos e folgas, confira a cobertura e revise antes de publicar. Só a escala publicada aparece para a equipe no Mural.'],
 [/\b(ponto|presenca)\b/, 'A escala é o planejamento. Entrada, intervalo e saída registrados são a referência para acompanhar presença no sistema.'],
 [/\b(producao|preparo|preparacao)\b/, 'A fila separa o que foi planejado do que está em andamento e do que foi concluído. Planejar não movimenta o estoque.'],
];
export function localIntent(message,previousMessages=[]){
 const s=normalize(message);
 if(/^(?:o que (?:e|significa)|qual (?:a )?diferenca|como (?:funciona|planejar))\b/.test(s)){
  const explanation=concepts.find(([pattern])=>pattern.test(s))?.[1];
  if(explanation)return {kind:'concept',explanation};
 }
 if(/(?:^(?:publique|registre|altere|exclua|apague|envie|notifique|movimente|salve|lance|cadastre|marque|cancele)\b|\b(?:publique|movimente|notifique|apague|exclua)\b(?!\s+nao))/.test(s)&&!/(?:sem |nao )(?:alter|public|registr|moviment|grav)/.test(s))
  return {kind:'unsupportedAction'};
 const attendance=/presen|ponto|trabalhando agora|em servico|bateu|quant[oa]s? (?:ja )?(?:entraram|sairam)|ausen/.test(s);
 const schedule=/escala|folga|turno|domingo|segunda|terca|quarta|quinta|sexta|sabado|quem (?:vai trabalhar|trabalha|esta escalad)|escalad/.test(s);
 const production=/produ[cç]|prepar|tarefas? do dia|fila do dia/.test(s);
 const stock=/estoque|saldo|quantidade|quanto tem|quanto temos|quanto resta|insumo|produto|inventario|reposic|\b(giro|reserva)\b/.test(s);
 if(attendance)return {kind:'attendance'};
 const kinds=[...(schedule?['schedule']:[]),...(production?['production']:[]),...(stock?['stock']:[])];
 if(kinds.length>1)return {kind:'ambiguous'};
 if(kinds.length)return {kind:kinds[0]};
 if(/^(?:e\b|quanto\b|qual\b|quanto desse\b)/.test(s)&&previousMessages.at(-1)?.card?.type==='stock')return {kind:'stock'};
 return {kind:'unknown'};
}

export async function readLocalAssistant(db,member,message,{previousMessages=[],now=new Date()}={}){
 const {kind,explanation}=localIntent(message,previousMessages);
 if(kind==='concept')return {kind,answer:explanation};
 if(kind==='ambiguous')return {kind,answer:'Encontrei mais de um assunto na pergunta. Consulte estoque, produção, escala ou presença separadamente pra eu mostrar a fonte certa.'};
 if(kind==='unsupportedAction')return {kind,answer:'O Assistente só consulta dados. Nenhuma operação foi alterada.'};
 if(kind==='unknown')return {kind,answer:hints};
 const capability={stock:'stock.view',schedule:'schedule.view',attendance:'attendance.correct',production:'production.record'}[kind];
 if(!member?.unitId||member.status!=='active'||!can(member.role,capability))return {kind:'unavailable',answer:'Seu perfil não tem permissão para essa consulta.'};
 if(kind==='production'){
  const date=restaurantDay(now);
  if(/\b(amanha|ontem|domingo|segunda|terca|quarta|quinta|sexta|sabado)\b|\b\d{1,2}\/\d{1,2}|\b\d{4}-\d{2}-\d{2}\b/.test(normalize(message)))
   return {kind,answer:'Aqui só consigo confirmar a fila de produção de hoje. Consulte o histórico de Produção para outras datas.'};
  const snap=await db.collection('units').doc(member.unitId).collection('productionDays').doc(date).collection('tasks').limit(201).get();
  if(snap.size>200)return {kind,answer:'A fila tem mais registros do que esta consulta consegue conferir. Abra Produção para ver a lista completa.'};
  const totals={planned:0,ongoing:0,completed:0,unknown:0};
  for(const doc of snap.docs){
   const status=doc.data().status;
   totals[status==='pending'?'planned':status==='partial'?'ongoing':['completed','done'].includes(status)?'completed':'unknown']++;
  }
  return {kind,answer:snap.size?'Resumo das tarefas registradas na fila de hoje.':'Não encontrei tarefas registradas na fila de hoje. Isso não diz se houve produção fora da fila.',
   card:assistantCard({type:'production',date,...totals})};
 }
 const result=kind==='stock'?await localStock(db,member,message,{previousMessages}):await localTeam(db,member,message,{kind,now});
 return {kind,answer:result.answer,card:assistantCard(result.card,{includePeople:isManagement(member.role)})};
}
