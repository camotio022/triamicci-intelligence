import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {restaurantDay} from '../shared/operation-day.js';

test('externo: cadastro isolado, turno completo, aceite independente, Mural, realização e pagamento',{timeout:80000},async()=>{
 const project='demo-triamicci-v31',unitId='external-'+randomUUID();
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 Object.assign(process.env,{APP_ENV:'staging',PUBLIC_APP_URL:'https://triamicci-e2e.test',FIREBASE_EXPECTED_PROJECT_ID:project,
  FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',
  FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:project,client_email:'external@'+project+'.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'}).toString()})});
 const [{getDb},{default:coverage},{default:members}]=await Promise.all([import('../server/_lib.js'),import('../api/coverage/manage.js'),import('../api/members/manage.js')]);
 const db=getDb(),unit=db.collection('units').doc(unitId);
 async function signup(role){
  const email=randomUUID()+'@external.test';
  const r=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=local',{method:'POST',
   headers:{'content-type':'application/json'},body:JSON.stringify({email,password:'local-test-password',returnSecureToken:true})});
  assert.equal(r.status,200);
  const data=await r.json();
  await db.doc('memberships/'+data.localId).set({unitId,role,status:'active',name:'Teste externo',email});
  return data.idToken;
 }
 const [manager,reviewer,worker]=await Promise.all([signup('manager'),signup('submanager'),signup('cook')]);
 const call=async(token,action,payload={},code=200,handler=coverage)=>{
  const res={code:200,setHeader(){},status(c){this.code=c;return this},json(body){this.body=body;return this}};
  await handler({method:'POST',headers:{origin:'https://triamicci-e2e.test','content-type':'application/json',authorization:'Bearer '+token},body:{action,...payload}},res);
  assert.equal(res.code,code,JSON.stringify({action,actual:res.code,body:res.body}));
  return res.body;
 };
 const now=restaurantDay(),date=new Date(Date.parse(now+'T12:00Z')+86400000).toISOString().slice(0,10),period=date.slice(0,7);
 const [day]=['dom','seg','ter','qua','qui','sex','sab'].slice(new Date(date+'T12:00:00Z').getUTCDay());
 const night={start:'14:00',breakStart:'15:00',breakEnd:'16:00',end:'22:20'};
 const professional={name:'Cozinheiro externo teste',jobTitle:'Cozinheiro',sector:'cozinha',status:'active',skills:['chapa'],certifications:['chapa'],
  availability:[{day,start:'14:00',end:'22:20'}]};
 await call(worker,'externalCreate',{professional},403);
 const external=await call(manager,'externalCreate',{professional},201);
 const staffId=external.professional.uid;
 assert.equal((await unit.collection('staffRegistry').doc(staffId).get()).exists,false);
 await unit.collection('staffRegistry').doc('absent').set({name:'Cozinheiro ausente',status:'active',jobTitle:'Cozinheiro',sector:'cozinha',shift:'noite',availability:[{day,...night}]});
 await unit.collection('configuration').doc('coverageRequirements').set({operationalPolicy:{operatingHours:{weekdays:{noite:night},sunday:{noite:night}}}});
 const planId='test-external-plan',entries=[{uid:'absent',date,type:'leave'}];
 await unit.collection('schedules').doc(planId).set({title:'Escala fictícia',period,status:'published',revision:1,entries});
 const shift={planId,date,sector:'cozinha',shift:'noite'};
 const assessment=await call(manager,'assessShift',shift);
 assert.deepEqual(assessment.externalOptions.find(c=>c.uid===staffId&&c.shift==='noite').second,night);
 const invite={...shift,staffId,absentId:'absent',reason:'Turno completo por ausência do cozinheiro'};
 const {id}=await call(manager,'inviteExternal',invite,201);
 await call(manager,'inviteExternal',invite,409);
 const ref=unit.collection('coverageProposals').doc(id);
 const initial=(await ref.get()).data();
 assert.equal(initial.status,'pending_approval');
 assert.deepEqual(initial.second,night);
 assert.equal(initial.practicePayment,100);
 const decision={id,decision:'approved',note:'Aprovação independente de teste',legalChecked:true,consentVerified:true,consentEvidence:'Aceite registrado fora do sistema no teste'};
 await call(manager,'decide',decision,403);
 await call(reviewer,'decide',{...decision,consentEvidence:''},409);
 await call(reviewer,'decide',decision);
 const mural=await call(worker,'list',{module:'schedules'},200,members);
 const official=mural.schedules.find(p=>p.id===planId);
 assert.deepEqual(official.entries.map(({uid,type})=>({uid,type})),[{uid:'absent',type:'leave'}]);
 const display=official.coverageAssignments.find(p=>p.staffId===staffId);
 assert.equal(display.status,'approved');
 assert.equal(display.consentEvidence,undefined);
 assert.equal(display.practicePayment,undefined);
 // Simulate the end of the contracted day only in this fixture.
 const yesterday=new Date(Date.parse(now+'T12:00Z')-86400000).toISOString().slice(0,10);
 await ref.update({date:yesterday});
 await call(manager,'payCoverage',{id,paidDate:now},409);
 await call(manager,'completeCoverage',{id,actualStart:'14:00',actualEnd:'22:20'});
 assert.equal((await ref.get()).data().fee.amount,100);
 await call(manager,'payCoverage',{id,paidDate:now});
 assert.equal((await ref.get()).data().status,'paid');
 assert.equal((await unit.collection('staffRegistry').doc(staffId).get()).exists,false);
});
