export const scheduleTeam = [
 ['staff-one','Cozinheiro','cozinha','manha',1],
 ['staff-two','Cozinheiro','cozinha','manha',3],
 ['staff-three','Cozinheiro','cozinha','noite',1],
 ['staff-four','Cozinheiro','cozinha','noite',3],
 ['staff-manager','Gerente','gestao','manha',1],
 ['staff-deputy','Subgerente','gestao','noite',3],
].map(([uid,jobTitle,sector,shift,fixedWeekday]) => ({
 uid, name:uid, status:'active', jobTitle, sector, shift, fixedWeekday,
 availability:['seg','ter','qua','qui','sex','sab','dom'].map(day => ({
  day, ...(shift==='manha'
   ? {start:'08:00',end:'17:24',breakStart:'14:00',breakEnd:'15:00'}
   : {start:'12:56',end:'22:20',breakStart:'15:00',breakEnd:'16:00'}),
 })),
}));

export async function installScheduleTeam(unit) {
 await unit.collection('configuration').doc('staffRegistry').set({active:true});
 for(const person of scheduleTeam)await unit.collection('staffRegistry').doc(person.uid).set(person);
}
