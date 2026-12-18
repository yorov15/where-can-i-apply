import test from 'node:test';
import assert from 'node:assert/strict';
import { withDeadlineTiming } from '../js/lib/deadline.js';
import {
  ACTIVITY_PATH_KEY, activityConfigKey, activityDestination, competitionNotes, planActivity, readActivityPath, writeActivityPath,
} from '../js/portfolio/activity-path.js';

const config={destination:'both',track:'project',weeks:12,minutes:60,access:'alone'};
const today='2026-12-19';
const goal={ id:'kr-one', hostCountry:'KR', deadline:{closes:'2027-01-06',confidence:'confirmed'} };
const options={today,goals:[goal],hoursPerWeek:3,budgetUsd:0,currentWeek:{budget:180,minutes:180}};

test('12/24-week estimates stay within learner time, respect official deadlines and leave money untouched', () => {
  const plan=planActivity(config,options);
  assert.deepEqual(plan.schedule.map(({from,to})=>[from,to]),[[1,2],[3,6],[7,9],[10,12]]);
  assert.deepEqual(plan.focus,['commonApp','gks']);
  assert.equal(plan.available,60);
  assert.equal(plan.weekSpare,0);
  assert.match(plan.budget,/нулевой/);
  assert.deepEqual([plan.next.type,plan.next.day,plan.next.goal],['short','2027-01-06','kr-one']);
  assert.match(plan.next.text,/не поместится/);
  assert.match(plan.schedule[2].text,/работаешь один/);
  const slow=planActivity({...config,track:'school',weeks:24,minutes:120,access:'school'}, {...options,hoursPerWeek:1});
  assert.deepEqual(slow.schedule.map(({from,to})=>[from,to]),[[1,3],[4,10],[11,17],[18,24]]);
  assert.equal(slow.available,30);
  assert.equal(slow.reduced,true);
  assert.match(slow.schedule[2].text,/учитель и школа согласны/);
});

test('a known closing instant respects local date, expired or submitted goals and expected dates remain distinct', () => {
  const instant={...goal,deadline:{closes:'2026-12-18',closesAt:'2026-12-18T21:00:00+00:00',confidence:'confirmed'}};
  const live=withDeadlineTiming([instant],{now:Date.parse('2026-12-18T20:00:00Z'),timeZone:'Asia/Dushanbe'});
  assert.deepEqual([planActivity(config,{today,goals:live}).next.day,planActivity(config,{today,goals:live}).next.clock],['2026-12-19','02:00']);
  const expired=withDeadlineTiming([instant],{now:Date.parse('2026-12-18T21:00:00Z'),timeZone:'Asia/Dushanbe'});
  assert.equal(planActivity(config,{today,goals:expired}).next.type,'after');
  assert.equal(planActivity(config,{today,goals:[goal],routeState:{statuses:{'kr-one':{status:'submitted'}}}}).next,null);
  const expected={...goal, deadline:{...goal.deadline,confidence:'expected'}};
  assert.equal(planActivity(config,{today,goals:[expected]}).next.type,'unknown');
  assert.equal(planActivity(config,{today:'bad-date',goals:[goal]}).next,null);
});

test('real experience stays conditional and portfolio options never assume participation or invent dates', () => {
  const plan=planActivity({...config,track:'experience'});
  assert.match(plan.schedule[0].text,/только если уже/);
  assert.match(plan.schedule[2].text,/не называй.*должностью/);
  assert.equal(activityDestination([goal],{priorityCountries:['US']}),'KR');
  assert.equal(activityDestination([],{priorityCountries:['US','KR']}),'both');
  const old=competitionNotes({today:'2026-12-19',profile:{schoolCountry:'KZ',birthDate:'2001-06-01'}});
  assert.equal(old.length,2);
  assert.match(old[0].eligibility,/вне опубликованного диапазона/);
  assert.match(old[1].timing,/не открытый набор/);
  const month=competitionNotes({today:'2027-03-13',profile:{schoolCountry:'TJ'}});
  assert.equal(month.length,1);
  assert.match(month[0].timing,/закончилась/);
  assert.match(month[0].eligibility,/согласие родителя/);
});

test('activity storage only accepts enumerated choices and phase marks; unrelated private fields never persist', () => {
  const saved=new Map();
  const storage={getItem:(k)=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
  assert.equal(readActivityPath(storage),null);
  assert.equal(writeActivityPath(storage,{...config,privateNote:'secret',birthDate:'2011-01-01'},['choose','choose']),true);
  assert.deepEqual(readActivityPath(storage),{config,done:['choose']});
  assert.doesNotMatch(saved.get(ACTIVITY_PATH_KEY),/secret|birthDate/);
  assert.equal(writeActivityPath(storage,config,['bad']),false);
  assert.equal(activityConfigKey({...config,weeks:15}),null);
  assert.equal(writeActivityPath({setItem:()=>{throw new Error('quota');}},config,[]),false);
});
