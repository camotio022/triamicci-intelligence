import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import RosterBoard from '../../src/RosterBoard.jsx';
import {fiveTwoWeeks, reconcileFiveTwo, shiftScheduleDate} from '../../server/schedules/five-two.js';

const period = '2026-12';
const members = [
  {uid:'lia', name:'Lia', role:'cook', professional:{sector:'cozinha', shift:'manha'}},
  {uid:'rui', name:'Rui', role:'cook', professional:{sector:'cozinha', shift:'noite'}},
  {uid:'bia', name:'Bia', role:'manager', professional:{sector:'gestao', shift:'manha'}},
  {uid:'ivo', name:'Ivo', role:'submanager', professional:{sector:'gestao', shift:'noite'}},
].map(person => ({...person, status:'active'}));
const weeks = fiveTwoWeeks(period);
const dates = weeks.flatMap(week => Array.from({length:7}, (_,index) => shiftScheduleDate(week,index)));
const initial = {
  weekly:Object.fromEntries(weeks.map(week => [week,{lia:2,rui:1,bia:3,ivo:4}])),
  sundayPolicy:'replacement', sundayFixed:{lia:2,rui:1,bia:3,ivo:4},
  sundays:{lia:'2026-12-13',rui:'2026-12-06',bia:'2026-12-20',ivo:'2026-12-27'}
};
const reconcile = roster => reconcileFiveTwo({period,roster,members,plans:[],dates});
function Preview(){
  const [roster,updateRoster] = useState(initial);
  return <RosterBoard period={period} currentMonth={period} members={members} roster={roster}
    updateRoster={updateRoster} reconcile={reconcile} entries={reconcile(roster).entries}
    editable={true} requirements={[]} lockedWeeks={[]}/>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
