import assert from 'node:assert/strict';
import test from 'node:test';
import {readMuralSchedules} from '../server/workflows/schedules.js';

const period='2026-12',older='2026-11';
const day=period+'-05';
function fixture(){
 const rows=new Map(),reads=[];
 const put=(path,value)=>rows.set('units/demo/'+path,value);
 const date=text=>({toDate:()=>new Date(text)});
 const plan=(month,extras={})=>({period:month,status:'published',title:month,revision:2,publishedAt:date(month+'-07T12:00:00Z'),entries:[],roster:{weekly:{}},...extras});
 const doc=(path,data)=>({id:path.split('/').at(-1),exists:data!==undefined,data:()=>data});
 class Ref{
  constructor(path,{filters=[],max=Infinity,fields=null}={}){Object.assign(this,{path,filters,max,fields});}
  collection(name){return new Ref(this.path+'/'+name);}
  doc(id){return new Ref(this.path+'/'+id);}
  where(field,c,value){assert.equal(c,'==');return new Ref(this.path,{...this,filters:[...this.filters,[field,value]]});}
  limit(max){return new Ref(this.path,{...this,max});}
  select(...fields){return new Ref(this.path,{...this,fields});}
  project(data){return data&&this.fields?Object.fromEntries(this.fields.map(k=>[k,data[k]])):data;}
  async get(){
   const isDoc=this.path.split('/').length%2===0;
   if(isDoc){reads.push({path:this.path,docs:1});return doc(this.path,this.project(rows.get(this.path)));}
   const distinct=[...rows.entries()].filter(([k,v])=>k.startsWith(this.path+'/')&&k.slice(this.path.length+1).indexOf('/')<0&&this.filters.every(([field,val])=>v[field]===val)).slice(0,this.max);
   reads.push({path:this.path,filters:this.filters,docs:Math.max(1,distinct.length)});
   return {size:distinct.length,docs:distinct.map(([k,v])=>doc(k,this.project(v)))};
  }
 }
 put('schedulePublicationState/'+period,{activeId:'post'});
 put('schedules/post',plan(period));
 put('schedules/obsolete',plan(period,{revision:5,publishedAt:date(period+'-08T00:00:00Z')}));
 put('schedules/previous',plan(older));
 put('schedules/draft-with-roster',plan(period,{status:'draft'}));
 put('schedules/legacy-draft',plan(older,{status:'draft',roster:undefined}));
 put('schedules/archived',plan(older,{archivedAt:date('2026-12-01T00:00:00Z')}));
 put('coverageProposals/accepted',{planId:'post',id:'accepted',planRevision:2,operational:true,status:'approved',legalReviewConfirmed:true,consentVerified:true,staffId:'relief',name:'Cobertura aceita',date:day,shift:'manha',sector:'cozinha',second:{start:'08:00',end:'16:20'}});
 put('coverageProposals/old',{planId:'previous',planRevision:2,operational:true,status:'approved',legalReviewConfirmed:true,consentVerified:true,staffId:'old-relief',name:'Cobertura anterior',date:older+'-02',shift:'manha',sector:'cozinha',second:{start:'08:00',end:'16:20'}});
 put('coverageProposals/wrong-revision',{planId:'post',planRevision:1,operational:true,status:'approved',legalReviewConfirmed:true,consentVerified:true,staffId:'ignored',date:day,second:{start:'08:00',end:'16:20'}});
 put('coverageAlerts/active',{planId:'post',date:day,status:'open',reason:'Reforço'});
 for(let i=0;i<10;i++){const p='2025-'+String(i+1).padStart(2,'0');put('schedules/p'+i,plan(p));for(let x=0;x<5;x++)put('coverageAlerts/p'+i+'x'+x,{planId:'p'+i,date:p+'-01',status:'open'});}
 const db={collection:name=>new Ref(name),getAll:(...refs)=>Promise.all(refs.filter(ref=>ref instanceof Ref).map(r=>r.get()))};
 return {put,db,unit:db.collection('units').doc('demo'),reads,plan};
}
test('Mural de hoje usa ponteiro publicado, vincula só a cobertura do plano e não carrega o catálogo',async()=>{
 const {db,unit,reads}=fixture();
 const result=await readMuralSchedules(db,unit,{role:'cook',unitId:'demo'},{muralView:'month',period});
 assert.deepEqual(result.schedules.map(x=>x.id),['post']);
 assert.deepEqual(result.schedules[0].coverageAssignments.map(x=>x.name),['Cobertura aceita']);
 assert.equal(result.schedules[0].openCoverage.length,1);
 assert.equal(Object.hasOwn(result.schedules[0],'roster'),false);
 assert.equal(reads.some(r=>r.path.endsWith('/schedules')),false);
 assert.deepEqual(reads.filter(r=>r.path.match(/coverage(Proposals|Alerts)$/)).map(r=>r.filters),[[['planId','post']],[['planId','post']]]);
 assert.equal(reads.reduce((n,x)=>n+x.docs,0),6,'Inclui mínimo da consulta vazia ao diretório; nenhum dos documentos antigos foi lido');
});

test('histórico lazy mantém seleção por edição e rascunhos privados; retirar ou arquivar não devolve versão obsoleta',async()=>{
 const {db,unit,reads,put,plan}=fixture();
 const leader={role:'manager',unitId:'demo'},cook={role:'cook',unitId:'demo'};
 const menu=await readMuralSchedules(db,unit,leader,{muralView:'catalog'});
 assert.ok(menu.schedules.some(s=>s.period===older));
 assert.deepEqual(menu.drafts.map(s=>s.id),['draft-with-roster']);
 assert.equal(menu.schedules.length,12);
 assert.ok(menu.schedules.every(s=>!s.entries&&!s.roster&&!s.coverageAssignments));
 assert.equal(reads.some(r=>r.path.match(/coverage(Proposals|Alerts)$/)),false);
 assert.deepEqual((await readMuralSchedules(db,unit,cook,{muralView:'catalog'})).drafts,[]);
 const choose={muralView:'month',period:older,id:'previous'};
 assert.deepEqual((await readMuralSchedules(db,unit,cook,choose)).schedules[0].coverageAssignments.map(x=>x.name),['Cobertura anterior']);
 assert.deepEqual((await readMuralSchedules(db,unit,cook,{...choose,period})).schedules,[]);
 assert.deepEqual((await readMuralSchedules(db,unit,cook,{muralView:'month',period,id:'draft-with-roster'})).schedules,[]);
 put('schedules/previous',plan(older,{status:'withdrawn'}));
 assert.deepEqual((await readMuralSchedules(db,unit,cook,choose)).schedules,[]);
 assert.deepEqual((await readMuralSchedules(db,unit,leader,{...choose,id:'archived'})).schedules,[]);
});

test('ponteiro inválido recua só ao período solicitado e mantém a prioridade legada por publicação/revisão',async()=>{
 const {db,unit,reads,put}=fixture();
 const cook={role:'cook',unitId:'demo'};
 put('schedulePublicationState/'+period,{activeId:'previous'});
 const result=await readMuralSchedules(db,unit,cook,{muralView:'month',period});
 assert.deepEqual(result.schedules.map(x=>x.id),['obsolete']);
 assert.deepEqual(reads.find(r=>r.path.endsWith('/schedules')).filters,[['period',period]]);
 reads.length=0;
 put('schedulePublicationState/'+period,{activeId:'invalid/path'});
 assert.deepEqual((await readMuralSchedules(db,unit,cook,{muralView:'month',period})).schedules.map(x=>x.id),['obsolete']);
 assert.equal(reads.some(r=>r.path.includes('invalid/path')),false);
 assert.equal(await readMuralSchedules(db,unit,cook,{muralView:'month',period:'2026-99'}),null);
});
