import test from 'node:test';
import assert from 'node:assert/strict';
import {recurringDraftImpact} from '../server/schedules/recurring-impact.js';
import {fiveTwoWeeks,fiveTwoEntries} from '../server/schedules/five-two.js';

const period='2099-03';
const morning={start:'08:00',breakStart:'14:00',breakEnd:'15:00',end:'17:24'},night={start:'12:56',breakStart:'15:00',breakEnd:'16:00',end:'22:20'};
const person=(uid,shift)=>({uid,name:uid,status:'active',sector:'cozinha',jobTitle:'Cozinheiro',shift,availability:['dom','seg','ter','qua','qui','sex','sab'].map(day=>({day,...(shift==='manha'?morning:night)}))});
const people=[person('absent','noite'),person('cover','manha'),person('other','manha')];
const roster={weekly:Object.fromEntries(fiveTwoWeeks(period).map(w=>[w,{absent:2,cover:4,other:0}])),sundays:{},sundayPolicy:'replacement'};
const plan={period,status:'draft',roster,entries:fiveTwoEntries({period,members:people,roster}),revision:1};
const policy={recurring:[{absentId:'absent',coverId:'cover',paid:true,planning:true,weekdays:[3,4]}],operatingHours:{weekdays:{manha:morning,noite:night}}};
const forecast=(options={})=>recurringDraftImpact({plan,people,policy,plans:[],today:period+'-01',rates:{cook:120},...options});

test('rascunho anterior à regra recebe previsão sem modificar a escala ou criar lançamentos',()=>{
 const original=JSON.stringify(plan);
 const first=forecast({policy:{...policy,recurring:[]}});
 assert.equal(first.counts.eligible,0);
 const next=forecast();
 assert.ok(next.counts.eligible>=2);assert.equal(next.canApply,true);
 assert.ok(next.essential.before>next.essential.after);
 assert.equal(JSON.stringify(plan),original);
 assert.ok(next.rows.some(r=>r.state==='ready'&&r.estimate===120));
});
test('mudança de folga e ausência aprovada são recalculadas no rascunho existente',()=>{
 const first=forecast();const date=first.rows.find(r=>r.state==='ready').date;
 const next=forecast({approvedLeaves:[{uid:'cover',date,status:'approved'}]});
 assert.equal(next.rows.find(r=>r.date===date).state,'blocked');
 assert.match(next.rows.find(r=>r.date===date).reason,/folga|afastado/);
});
test('regra sem ocorrência e ficha indisponível têm diagnóstico explícito',()=>{
 assert.match(forecast({policy:{...policy,recurring:[{...policy.recurring[0],weekdays:[1]}]}}).diagnostics.join(' '),/nenhuma folga/);
 assert.match(forecast({people:people.map(p=>p.uid==='cover'?{...p,status:'inactive'}:p)}).diagnostics.join(' '),/inativo/);
});
test('jornadas previamente salvas permanecem aplicadas após recalcular',()=>{
 const first=forecast();
 const journeys=first.rows.filter(r=>r.state==='ready').map(r=>r.journey);
 const second=forecast({plan:{...plan,roster:{...roster,journeys}}});
 assert.equal(second.counts.scheduled,journeys.length);
 assert.equal(second.counts.eligible,0);
 assert.deepEqual(second.issues,[]);
});
