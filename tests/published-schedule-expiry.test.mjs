import assert from 'node:assert/strict';
import test from 'node:test';
import {canManagePublishedSchedule,currentPublishedSchedule,publishedSchedulePhase,publishedTeamToday,restaurantDay} from '../server/schedules/restaurant-today.js';
import {inheritBoundaryPairs} from '../server/schedules/five-two.js';
import {publicationWindow} from '../server/schedules/temporal-policy.js';

const november={id:'november-official',status:'published',period:'2026-11',revision:4,withdrawalReason:null,title:'Escala de novembro',
 entries:[{uid:'previous',date:'2026-11-30',name:'Equipe de novembro',type:'work'}],
 dailyProgramme:[{uid:'previous',date:'2026-11-30',name:'Equipe de novembro',shift:'manha',sector:'cozinha',start:'08:00',end:'16:20'}],
 roster:{weekly:{'2026-11-30':{previous:2}},sundays:{}}};
const december={id:'december-official',status:'published',period:'2026-12',revision:1,
 entries:[{uid:'current',date:'2026-12-01',name:'Equipe de dezembro',type:'work'}],
 dailyProgramme:[{uid:'current',date:'2026-12-01',name:'Equipe de dezembro',shift:'manha',sector:'cozinha',start:'08:00',end:'16:20'}]};

test('the publication expires at the restaurant midnight, not at the UTC month boundary',()=>{
 const before=restaurantDay('2026-12-01T02:59:59.999Z');
 const after=restaurantDay('2026-12-01T03:00:00.000Z');
 assert.equal(before,'2026-11-30');
 assert.equal(after,'2026-12-01');
 assert.equal(publishedSchedulePhase(november,before),'current');
 assert.equal(publishedSchedulePhase(november,after),'ended');
 assert.equal(publishedSchedulePhase(december,before),'upcoming');
 assert.equal(publishedSchedulePhase(december,after),'current');
 assert.equal(currentPublishedSchedule([november,december],before),november);
 assert.equal(currentPublishedSchedule([november,december],after),december);
 assert.equal(currentPublishedSchedule([november],after),undefined);
 assert.equal(canManagePublishedSchedule(november,before),true);
 assert.equal(canManagePublishedSchedule(november,after),false);
 assert.equal(publicationWindow(november.period,after).open,false);
});

test('December to January rollover excludes closed schedules, archived records and drafts',()=>{
 const before=restaurantDay('2027-01-01T02:59:59.999Z');
 const after=restaurantDay('2027-01-01T03:00:00.000Z');
 const january={period:'2027-01',status:'published',id:'new-year'};
 assert.equal(before,'2026-12-31');
 assert.equal(after,'2027-01-01');
 assert.equal(publishedSchedulePhase(december,after),'ended');
 assert.equal(publishedSchedulePhase(january,before),'upcoming');
 assert.equal(currentPublishedSchedule([december,january],after),january);
 assert.equal(currentPublishedSchedule([november,{...january,archivedAt:'archived'},{...january,status:'draft'}],after),undefined);
 assert.equal(publishedSchedulePhase({...december,status:'withdrawn'},after),null);
});

test('the historical official version still answers only its own dates and holds the 5×2 boundary',()=>{
 const original=structuredClone(november);
 assert.deepEqual(publishedTeamToday(november,'2026-12-01','09:00'),[]);
 assert.equal(publishedTeamToday(november,'2026-11-30','09:00')[0].name,'Equipe de novembro');
 assert.equal(publishedTeamToday(december,'2026-12-01','09:00')[0].name,'Equipe de dezembro');
 const result=inheritBoundaryPairs({period:'2026-12',roster:{weekly:{'2026-11-30':{previous:0}}},plans:[november],members:[{uid:'previous'}]});
 assert.equal(result.roster.weekly['2026-11-30'].previous,2);
 assert.deepEqual(result.lockedWeeks,['2026-11-30']);
 assert.deepEqual(november,original);
});
