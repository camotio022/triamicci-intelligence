import test from 'node:test';
import assert from 'node:assert/strict';
import {validateManualStaff,staffIdentityConflict} from '../server/team/master-registry.js';
const input={name:'  Pessoa  Teste ',jobTitle:'Cozinheiro',sector:'cozinha',shift:'manha',fixedWeekday:2,sundayFixedWeekday:3};
test('ficha manual fica ativa e sem vínculo, ignorando atributos de acesso enviados',()=>{
 const staff=validateManualStaff({...input,accountUid:'abc',role:'admin'});
 assert.equal(staff.name,'Pessoa Teste');
 assert.equal(staff.normalizedName,'pessoa teste');
 assert.equal(staff.accountUid,null);
 assert.equal(staff.status,'active');
 assert.equal(staff.role,undefined);
 assert.equal(staff.sundayFixedWeekday,3);
});
test('rejeita campos inválidos e mantém folga mensal opcional',()=>{
 for(const patch of [{name:''},{jobTitle:''},{sector:'admin'},{shift:'invalid'},{fixedWeekday:0},{sundayFixedWeekday:7}])assert.equal(validateManualStaff({...input,...patch}),null);
 assert.equal(validateManualStaff({...input,sundayFixedWeekday:null}).sundayFixedWeekday,null);
});

test('permite inativar na criação e validar habilidades',()=>{
 const staff=validateManualStaff({...input,status:'inactive',skills:['chapa'],certifications:['chapa']});
 assert.equal(staff.status,'inactive');assert.deepEqual(staff.skills,['chapa']);
 assert.equal(validateManualStaff({...input,status:'pending'}),null);
 assert.equal(validateManualStaff({...input,skills:['caixa']}),null);
 assert.equal(validateManualStaff({...input,certifications:['chapa']}),null);
});

test('e-mail opcional, horário completo e duplicidade normalizada',()=>{
 const hours=[{day:'seg',start:'08:00',breakStart:'14:00',breakEnd:'15:00',end:'17:24'}];
 const staff=validateManualStaff({...input,email:' TESTE@EXAMPLE.COM ',availability:hours,notes:'Teste'});
 assert.equal(staff.email,'teste@example.com');assert.deepEqual(staff.availability,hours);
 assert.equal(validateManualStaff({...input,email:'invalid'}),null);
 assert.equal(validateManualStaff({...input,availability:[{...hours[0],end:'12:00'}]}),null);
 assert.equal(staffIdentityConflict([{name:'Outra Pessoa',email:'teste@example.com'}],staff),true);
 assert.equal(staffIdentityConflict([{name:'PESSOA TESTE'}],staff),true);
 assert.equal(staffIdentityConflict([{name:'Outro',email:''}],staff),false);
});
