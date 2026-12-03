import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {restaurantDay} from '../shared/operation-day.js';
import {consumeAssistantSSE} from '../src/ai-stream.js';

test('Assistant: local stock, requested date, confirmed attendance, private history and roles', {timeout:90000}, async()=>{
 const project='demo-triamicci-v31',unitId='ai-'+randomUUID();
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 Object.assign(process.env,{APP_ENV:'staging',PUBLIC_APP_URL:'https://triamicci-e2e.test',FIREBASE_EXPECTED_PROJECT_ID:project,FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',GEMINI_API_KEY:'UNUSED-TEST-KEY',AI_PERMISSIONS_V1_ENABLED:'false',FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:project,client_email:'ai@'+project+'.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'}).toString()})});
 const origFetch=globalThis.fetch,external=[];
 globalThis.fetch=(input,...args)=>{
  const u=new URL(input?.url||String(input));
  if(u.hostname!=='127.0.0.1'&&u.hostname!=='localhost'){external.push(u.hostname);throw Error('External call not allowed in the Assistant test');}
  return origFetch(input,...args);
 };
 try{
  const [{getDb},{default:handler}]=await Promise.all([import('../server/_lib.js'),import('../api/production/manage.js')]);
  const db=getDb(),unit=db.collection('units').doc(unitId);
  const signup=async(role,tenant=unitId)=>{
   const response=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:randomUUID()+'@assistant.test',password:'test-only-password',returnSecureToken:true})});
   assert.equal(response.status,200);const data=await response.json();
   await db.doc('memberships/'+data.localId).set({unitId:tenant,role,status:'active'});
   return {uid:data.localId,token:data.idToken};
  };
  const [manager,operator,foreign]=await Promise.all([signup('manager'),signup('cook'),signup('manager',unitId+'-other')]);
  const call=async(person,action,args={})=>{
   const req={method:'POST',headers:{origin:'https://triamicci-e2e.test','content-type':'application/json',authorization:'Bearer '+person.token},body:{action,...args}};
   const res={code:200,payload:null,chunks:[],setHeader(){},status(code){this.code=code;return this},json(body){this.payload=body;return this},write(chunk){this.chunks.push(chunk)},end(){this.writableEnded=true}};
   await handler(req,res);return res;
  };
  const threadId=randomUUID();
  const ask=(person,message,extra={})=>call(person,'assistantChat',{threadId,message,...extra});
  const pid='a'.repeat(40),staffId='staff-001',staffName='Pessoa de Teste 01';
  const day=restaurantDay(new Date()),date=new Date(Date.parse(day+'T12:00:00Z')+3*86400000).toISOString().slice(0,10);
  await Promise.all([
   unit.collection('products').doc(pid).set({name:'Arroz',status:'active',unit:'kg',operationalCatalogVersion:'56-v1'}),
   unit.collection('physicalBalances').doc(pid).set({unit:'kg',reserve:30,rotation:10,total:40,quality:'PHYSICAL_COUNT'}),
   unit.collection('staffRegistry').doc(staffId).set({name:staffName,status:'active',accountUid:operator.uid}),
   unit.collection('attendanceV31').doc('point').set({day,uid:operator.uid,status:'working'}),
   unit.collection('productionDays').doc(day).collection('tasks').doc('task').set({status:'pending'})
  ]);
  for(const period of new Set([day.slice(0,7),date.slice(0,7)])){
   const days=[day,date].filter(d=>d.startsWith(period));
   await unit.collection('schedules').doc(period).set({status:'published',period,publishedAt:new Date(),
    entries:days.flatMap(d=>[{date:d,uid:staffId,type:'work'},{date:d,uid:'staff-002',type:'work'}]),
    dailyProgramme:days.map(d=>({date:d,uid:staffId,name:staffName,shift:'manha'}))});
  }
  const stock=await ask(manager,'Quanto tem de arroz na Reserva e no Giro?',{stream:true});
  const transfer=await consumeAssistantSSE(new Response(stock.chunks.join('')),()=>{});
  assert.equal(transfer.historySaved,true);assert.deepEqual([transfer.card.reserve,transfer.card.rotation,transfer.card.total],[30,10,40]);
  const followup=await ask(manager,'E desse mesmo produto, qual é só o saldo do Giro?',{history:[{role:'user',text:'Saldo do produto inexistente'}]});
  assert.equal(followup.payload.card.rotation,10,'follow-up uses stored conversation, not browser-provided transcript');
  const schedule=await ask(manager,'Quem vai trabalhar dia '+date+' pela escala publicada?');
  assert.equal(schedule.payload.card.date,date);assert.equal(schedule.payload.card.scheduled,2);
  assert.equal(schedule.payload.card.people[0].name,staffName);assert.ok(!schedule.payload.answer.includes(staffName));
  const anonymous=await ask(manager,'Quem trabalha '+date+' pela escala publicada? Sem nomes.');
  assert.equal(anonymous.payload.card.people,undefined);
  const presence=await ask(manager,'Quantos estão trabalhando agora com ponto, e quantos só previstos pela escala? Sem nomes.');
  assert.deepEqual([presence.payload.card.scheduled,presence.payload.card.working,presence.payload.card.predicted],[2,1,1]);
  assert.ok(!JSON.stringify(presence.payload).includes(staffName));
  const production=await ask(manager,'Como está a produção de hoje?');
  assert.equal(production.payload.card.planned,1);
  assert.equal((await ask(operator,'Quanto tem de arroz no Giro?')).payload.card.rotation,10);
  const operatorSchedule=await ask(operator,'Quem trabalha '+date+' na escala?');
  assert.equal(operatorSchedule.payload.card.people,undefined);
  assert.equal((await ask(operator,'Quem está com ponto registrado?')).payload.card,undefined);
  assert.equal((await call(foreign,'assistantHistoryGet',{threadId})).code,404);
  assert.equal((await ask(foreign,'Quanto tem de arroz no estoque?',{threadId:randomUUID()})).payload.card,undefined);
  assert.equal((await ask(manager,'Leia essa foto',{image:'synthetic'})).code,400);
  const history=await call(manager,'assistantHistoryGet',{threadId});
  assert.equal(history.code,200);assert.equal(history.payload.messages.find(m=>m.card?.type==='stock').card.reserve,30);
  assert.ok(!JSON.stringify(history.payload).includes(staffName));
  assert.equal((await call(foreign,'assistantHistoryGet',{threadId})).code,404);
  assert.deepEqual(external,[]);
  assert.equal((await unit.collection('physicalBalances').doc(pid).get()).data().total,40);
  process.env.AI_PERMISSIONS_V1_ENABLED='true';
  assert.equal((await ask(operator,'Quanto tem de arroz no Giro?')).code,403,'existing management-only rollout flag is not widened');
  assert.equal((await ask(manager,'Quanto tem de arroz no Giro?')).payload.card.rotation,10);
 }finally{globalThis.fetch=origFetch;}
});
