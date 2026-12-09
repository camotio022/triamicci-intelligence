import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID,createHash} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {DocumentReference,Firestore,Query,Transaction} from '@google-cloud/firestore';

test('catalog reference: warm reads, delta, stock isolation, cross-unit and revocation',{timeout:60000},async()=>{
 const project='demo-triamicci-v31',{privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 Object.assign(process.env,{APP_ENV:'staging',PUBLIC_APP_URL:'https://triamicci-e2e.test',FIREBASE_EXPECTED_PROJECT_ID:project,FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:project,client_email:'fixture@'+project+'.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'}).toString()})});
 const [{getDb},{default:handler},{default:stockApi}]=await Promise.all([import('../server/_lib.js'),import('../api/products/manage.js'),import('../api/operations/stock.js')]);
 const db=getDb(),unitId='audit-'+randomUUID(),unit=db.collection('units').doc(unitId);
 const id=i=>createHash('sha1').update('fixture-'+i).digest('hex');
 async function login(role,tenant){
  const res=await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:randomUUID()+'@example.test',password:'local-only',returnSecureToken:true})});
  assert.equal(res.status,200);const auth=await res.json();await db.doc('memberships/'+auth.localId).set({unitId:tenant,role,status:'active',displayName:'Example QA'});return auth;
 }
 const actor=await login('manager',unitId),foreign=await login('cook','other-'+unitId);
 const batch=db.batch();
 for(let i=0;i<75;i++){
  const catalogId=i<56?'base-'+unitId+'-'+i:null;
  batch.set(unit.collection('products').doc(id(i)),{name:'Example '+i,unit:'kg',category:'Insumos',status:'active',quantity:21,operationalCatalogVersion:'56-v1',...(catalogId?{catalogId}:{})});
  if(i<62)batch.set(unit.collection('operationalProfiles').doc(id(i)),{controlMode:'quantitative',countUnit:'kg',updatedBy:'restricted',trackingNote:'private'});
  if(i<61)batch.set(unit.collection('physicalBalances').doc(id(i)),{unit:'kg',reserve:5,rotation:1,total:6});
  if(catalogId)batch.set(db.collection('productCatalog').doc(catalogId),{operationalUnit:'kg'});
 }
 await batch.commit();
 const scope=new AsyncLocalStorage(),undo=[];
 function patch(proto,method,count){
  const prev=proto[method];undo.push(()=>{proto[method]=prev});
  proto[method]=async function(...args){const state=scope.getStore();if(!state)return prev.apply(this,args);const result=await scope.run(null,()=>prev.apply(this,args));state.reads+=count(result);return result;}
 }
 patch(Query.prototype,'get',r=>Math.max(1,r.size));
 patch(Transaction.prototype,'get',r=>r.docs?Math.max(1,r.size):1);
 patch(Transaction.prototype,'getAll',r=>r.length);
 patch(Firestore.prototype,'getAll',r=>r.length);
 patch(DocumentReference.prototype,'get',()=>1);
 async function call(user,action,p={},route=handler){
  const state={reads:0},res={code:200,setHeader(){},status(n){this.code=n;return this},json(value){this.body=value;return this}};
  await scope.run(state,()=>route({method:'POST',headers:{origin:'https://triamicci-e2e.test','content-type':'application/json',authorization:'Bearer '+user.idToken},body:{action,...p}},res));
  return {code:res.code,...res.body,reads:state.reads};
 }
 try{
  const legacy=await call(actor,'list');assert.equal(legacy.code,200);assert.equal(legacy.products.length,75);assert.ok(legacy.products[0].physicalBalance);
  const initial=await call(actor,'catalogReference');assert.equal(initial.code,200);assert.equal(initial.products.length,75);
  assert.ok(initial.products.every(p=>!Object.hasOwn(p,'physicalBalance')&&!Object.hasOwn(p,'quantity')&&!p.profile?.updatedBy));
  const since={since:initial.cursor,centralSince:initial.centralCursor};
  const warm=await call(actor,'catalogReference',since);assert.equal(warm.unchanged,true);
  const count=await call(actor,'count',{requestId:randomUUID(),productId:id(0),reserve:5,rotation:1,notes:'QA'},stockApi);assert.equal(count.code,200);
  const afterStock=await call(actor,'catalogReference',since);assert.equal(afterStock.unchanged,true);
  for(const i of [0,1]){
   const update=await call(actor,'correctUnits',{productId:id(i),operationalUnit:'g',receivingUnit:'kg',reason:'Teste de alteração de unidade',confirm:'RECONTAR_UNIDADE'});
   assert.equal(update.code,200,JSON.stringify(update));
  }
  const afterChanges=await call(actor,'catalogReference',since);assert.equal(afterChanges.delta,true);
  assert.deepEqual(afterChanges.products.map(p=>[p.name,p.receivingUnitOverride]),[['Example 0','kg'],['Example 1','kg']]);
  const other=await call(foreign,'catalogReference',since);assert.equal(other.code,200);assert.ok(!other.products?.length);assert.equal(other.unitId,'other-'+unitId);
  await db.doc('memberships/'+actor.localId).update({status:'inactive'});
  assert.equal((await call(actor,'catalogReference',since)).code,403);
  console.log('READS '+JSON.stringify({legacy:legacy.reads,initial:initial.reads,warm:warm.reads,stockOnly:afterStock.reads,twoProducts:afterChanges.reads}));
 }finally{undo.reverse().forEach(f=>f());await db.terminate();}
});
