// Read-only, synthetic diagnostics. Does not initialize or contact Firebase.
import {readdir,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {todayCountPage} from '../server/operations/today-count-page.js';
import {counted,todayCountCollection} from '../tests/helpers/today-count-fixture.mjs';
const names=(await readdir(new URL('../src/',import.meta.url))).filter(n=>/\.(jsx|js)$/.test(n));
const files=await Promise.all(names.map(async name=>({name,text:await readFile(new URL('../src/'+name,import.meta.url),'utf8')})));
const consumers=files.filter(f=>f.name!=='useUnitLive.js'&&/\buseUnitLive\(/.test(f.text)).map(f=>f.name).sort();
const metrics={sourceFiles:files.length,fetchSites:files.reduce((sum,f)=>sum+(f.text.match(/\bfetch\(/g)||[]).length,0),liveConsumers:consumers.length,consumers};
// Model documents returned by an indexed query; this is not production billing.
const start=new Date('2026-10-29T03:00:00Z'),end=new Date('2026-10-30T03:00:00Z');
const docs=Array.from({length:56},(_,i)=>counted(String(i).padStart(40,'0'),'2026-10-29T12:00:00Z'));
const older=Array.from({length:200},(_,i)=>counted('old-'+i,'2026-10-28T12:00:00Z'));
const counter={calls:0,documents:0,estimatedReads:0},empty={calls:0,documents:0,estimatedReads:0};
const page=await todayCountPage(todayCountCollection([...older,...docs],counter),{start,end});
const emptyPage=await todayCountPage(todayCountCollection(older,empty),{start,end});
assert.equal(page.selected.length,12);assert.equal(counter.documents,13);
assert.equal(emptyPage.selected.length,0);assert.equal(empty.estimatedReads,1);
const audit={metrics,syntheticTodayCounts:{storedBalances:256,returnedDocuments:counter.documents,visibleRows:page.selected.length,queryCalls:counter.calls,emptyWith200OldBalances:empty,note:'Actual helper with synthetic documents. Not production billing.'},limits:{productionReadAttribution:'unavailable',globalSavingsPercent:'not measured',productionRequests:0}};
console.log(JSON.stringify(audit,null,2));
