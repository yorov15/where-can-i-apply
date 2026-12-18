import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orderWeekTasks, queueRule, PLAN_RULE } from '../js/route/week-priority.js';
import { decisionSource, explainWeekTask, explainCheckpointTask } from '../js/today/week-why.js';
import { buildCase, cases } from './paired-learner-eval.mjs';

test('основания очереди повторяют использованные сроки и зависимости и не попадают в запись', () => {
  const tasks = orderWeekTasks([
    { taskId: 'routine', priorityDate: '2026-12-20' },
    { taskId: 'prepare' },
    { taskId: 'file', actionDue: '2026-12-22', dependsOn: ['prepare'] },
    { taskId: 'private', dueOn: '2026-12-19', privateAction: true },
    { taskId: 'background' },
  ]);
  assert.deepEqual(tasks.map(({ taskId }) => taskId), ['private', 'prepare', 'file', 'routine', 'background']);
  assert.deepEqual(tasks.map(task => queueRule(task, tasks)),
    ['fixed-date', 'helps-deadline', 'prerequisite', 'planned-date', 'week-order']);
  const why = explainWeekTask(tasks[0], {}, { tasks });
  assert.equal(why.ruleLink.href, PLAN_RULE);
  assert.doesNotMatch(JSON.stringify(why), /2026-12-19/);
  assert.deepEqual(JSON.parse(JSON.stringify(tasks)), tasks);
});

test('правило существует в справке, а решение с фактом ведёт к подписанным данным', () => {
  assert.match(readFileSync(new URL('../faq.html', import.meta.url), 'utf8'), /id="plan-order"/);
  const fact = { rule: 'verified-admission', field: 'eligibility' };
  assert.equal(decisionSource(fact, 'goal', { goal: { source: { approvedBy: 'assistant', lastVerified: '2026-12-19',
    url: 'https://www.kyoto-u.ac.jp/en' } } }).href, 'https://www.kyoto-u.ac.jp/en');
  assert.equal(decisionSource(fact, 'goal', { goal: { source: { approvedBy: 'assistant', lastVerified: '2026-12-19',
    url: 'javascript:evil' } } }).href, '#program/goal');
  assert.equal(decisionSource({ rule: 'saved-status' }, 'goal').href, PLAN_RULE);
});

test('реальные планы объясняют роль, отказ и очередность без новых требований', () => {
  let checked = 0;
  for (const sample of cases) {
    const built = buildCase(sample);
    if (!built.plan) continue;
    for (const goal of built.plan.goals) {
      assert.ok(goal.reason && goal.decision.rule, goal.id);
      const source=decisionSource(goal.decision,goal.id);
      if (goal.decision.rule==='saved-status') {
        assert.equal(source.href,'#route/applications');
        assert.equal(source.applicationId,goal.id);
      } else assert.match(source.href, /^(?:#program\/|faq\.html#)/);
      checked++;
    }
    if (built.plan.backup) assert.ok(built.plan.backup.decision.rule && built.plan.backup.reason);
  }
  assert.ok(checked > 30);
});

test('точный срок не называют ориентиром, а ссылка ведёт к источнику именно этой даты', () => {
  const current = { id:'gist', name:'GIST', deadline:{ closes:'2027-01-29', state:'open', confidence:'confirmed' } };
  const other = { id:'other', name:'Другой вуз', deadline:{} };
  const tasks = orderWeekTasks([{ taskId:'g:prep', checkpointKind:'documents', priorityDate:'2027-01-27', programIds:['gist','other'] }]);
  const week = { start:'2027-01-25', end:'2027-01-31', tasks };
  const props = { today:'2027-01-26', route:{ goals:[current,other] },
    pages:{ gist:{ source:{ approvedBy:'assistant',lastVerified:'2026-12-19',url:'https://example.edu/admissions' },
      deadlineSources:{ primary:{url:'https://example.edu/current-announcement'} } } } };
  const why = explainCheckpointTask(current,tasks[0],props,week);
  assert.match(why.text,/срок подачи.+29 января 2027/u);
  assert.match(why.queueText,/Официальный срок указан выше/u);
  assert.doesNotMatch(why.queueText,/не срок вуза/u);
  assert.equal(why.source.href,'https://example.edu/current-announcement');
  assert.equal(explainCheckpointTask(other,tasks[0],props,week),null);
});

test('частное действие из ответа ведёт к сохранённой заявке только для реально отмеченной цели', () => {
  const task = { taskId:'private-uid-do-not-share', dueOn:'2027-01-28', privateAction:true,
    afterAction:'interview', programIds:['submitted'], title:'не показывать личный текст' };
  const week = { tasks:[task] };
  const props = { routeState:{ statuses:{ submitted:{status:'answered',since:'2027-01-25'} } } };
  const trace = explainCheckpointTask({id:'submitted'},task,props,week);
  assert.equal(trace.code,'interview-invite');
  assert.equal(trace.source.href,'#route/applications');
  assert.equal(trace.source.applicationId,'submitted');
  assert.doesNotMatch(JSON.stringify(trace),/private-uid|личный текст|2027-01-28/u);
  assert.equal(explainCheckpointTask({id:'other'},task,props,week),null);
  assert.equal(explainWeekTask(task,{},week).source,null);
});
