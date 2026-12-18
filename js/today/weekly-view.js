import { formatDate, formatDue } from '../lib/format.js';

const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
// Сверка прошлых недель: что сделано, что переносим. Нужна и на «Сегодня», и в маршруте.
export function renderWeekReview(review,handlers) {
  if(!review.weeks.length)return null;
  const reviewBox=el('div','route-warn');reviewBox.dataset.weekReview='';
  reviewBox.append(el('p',null,`Сверим прошлые недели: сделано ${review.done}, осталось ${review.unfinished.length}. Отметь, что переносим.`));
  for(const task of review.unfinished){const p=el('p'),label=el('label','row'),check=el('input');check.type='checkbox';check.checked=true;check.value=task.taskId;label.append(check,task.title);p.append(label);reviewBox.append(p);}
  const button=el('button','button button-quiet','Завершить сверку');button.type='button';button.addEventListener('click',()=>handlers.onReview([...reviewBox.querySelectorAll('input:checked')].map(input=>input.value)));reviewBox.append(button);
  return reviewBox;
}

const GOAL_OUTCOME = { continue: 'Оставить в плане', closed: 'Этот набор закрыт', drop: 'Не подавать сейчас',
  verify: 'Сначала проверить', sent: 'Уже отправлено' };
const TASK_OUTCOME = { 'today-week': 'В очереди этой недели', 'later-week': 'Перенесено', verify: 'Сначала проверить', drop: 'Убрано из очереди' };

const REVIEWED_OUTCOME = { completed: 'Отмечено сделанным', queued: 'В текущем плане',
  held: 'В списке переноса, без нового дня', outside: 'Нет в текущем плане' };

function savedWeekReview(recovery) {
  const box = el('section', 'route-week');
  box.dataset.weekRecovery = 'reviewed';
  const heading = el('h3', 'route-phase-title', 'План после паузы');
  heading.id = 'week-recovery-heading';
  box.setAttribute('aria-labelledby', heading.id);
  box.append(heading,
    el('p', 'route-detail', `Прошлые дела сверены ${formatDate(recovery.reviewedOn)}. Сверка не меняет сроки программ и не переносит прежние дни автоматически.`));
  if (!recovery.items.length) {
    box.append(el('p', 'route-detail', 'Подробностей о прежних делах в журнале нет. Ориентируйся на текущую очередь.'));
    return box;
  }
  const summary = Object.entries(REVIEWED_OUTCOME).flatMap(([outcome, label]) => {
    const count = recovery.items.filter(item => item.outcome === outcome).length;
    return count ? [`${label}: ${count}`] : [];
  });
  box.append(el('p', 'route-detail', summary.join(' · ')));
  const details = el('details', 'route-more');
  details.append(el('summary', null, 'Что видно в журнале и плане'));
  const list = el('ul', 'route-gaps');
  for (const item of recovery.items) {
    const row = el('li');
    row.dataset.recoveryTask = item.outcome;
    row.append(el('p', 'route-step-title', item.title), el('p', 'route-detail', REVIEWED_OUTCOME[item.outcome]));
    if (item.chosenDay) row.append(el('p', 'route-detail', `Прежний выбранный день: ${formatDate(item.chosenDay)}`));
    if (item.actionDue) row.append(el('p', 'route-detail', `Ранее записанный срок: ${formatDate(item.actionDue)}`));
    list.append(row);
  }
  details.append(list);
  box.append(details);
  return box;
}

export function renderWeekRecovery(recovery, handlers) {
  if (!recovery) return null;
  if (recovery.reviewedOn) return savedWeekReview(recovery);
  const box = el('section', 'route-week');
  box.dataset.weekRecovery = '';
  const heading = el('h3', 'route-phase-title', 'План после паузы');
  heading.id = 'week-recovery-heading';
  box.setAttribute('aria-labelledby', heading.id);
  box.append(heading, el('p', 'route-detail', 'План обновлён от сегодняшнего дня. Отметки сохранены; сроки программ не сдвинулись.'));
  const goals = el('ul', 'route-gaps');
  for (const goal of recovery.goals) {
    const row = el('li');
    row.dataset.recoveryGoal = goal.outcome;
    const target = el('a', null, goal.name);
    target.href = `#program/${encodeURIComponent(goal.id)}`;
    row.append(target, el('p', null, GOAL_OUTCOME[goal.outcome]));
    if (goal.closes) row.append(el('p', 'route-detail', `${goal.confidence === 'confirmed' ? 'Срок подачи' : 'Ожидаемая дата'}: ${formatDue(goal.closes, goal.clock)}`));
    else if (goal.outcome !== 'sent') row.append(el('p', 'route-detail', 'Дата подачи не подтверждена.'));
    for (const date of goal.formerDeadlines ?? []) row.append(el('p', 'route-detail',
      `Ранее был записан срок: ${formatDue(date.closes, date.clock)}. Сейчас на него не опирайся.`));
    row.append(el('p', 'route-detail', goal.reason));
    goals.append(row);
  }
  if (goals.children.length) box.append(goals);
  if (recovery.backup) {
    const row = el('p', 'route-detail', 'Запас: ');
    if (recovery.backup.id) {
      const link = el('a', null, recovery.backup.name);
      link.href = `#program/${encodeURIComponent(recovery.backup.id)}`;
      row.append(link, ' ');
    }
    row.append(recovery.backup.reason);
    box.append(row);
  }
  if (recovery.items.length) {
    const details = el('details', 'route-more');
    details.append(el('summary', null, `Как изменились дела (${recovery.items.length})`));
    details.open = true;
    const count = outcome => recovery.items.filter(item => item.outcome === outcome).length;
    const labels = [['today-week', 'На этой неделе'], ['later-week', 'Перенесено'],
      ['verify', 'Сначала проверить'], ['drop', 'Не в новом плане']];
    const counts = labels.map(([outcome, label]) => [count(outcome), label])
      .filter(([n]) => n).map(([n, label]) => `${label}: ${n}`);
    details.append(el('p', 'route-detail', counts.join(' · ')));
    const list = el('ul', 'route-gaps');
    for (const item of recovery.items) {
      const row = el('li');
      row.dataset.recoveryTask = item.outcome;
      row.append(el('p', 'route-step-title', item.title),
        el('p', 'route-detail', `${TASK_OUTCOME[item.outcome]}. ${item.reason}`));
      if (item.actionDue) row.append(el('p', 'route-detail', `Записанный срок: ${formatDate(item.actionDue)}`));
      if (item.chosenDay) row.append(el('p', 'route-detail', `Прежний выбранный день: ${formatDate(item.chosenDay)}`));
      if (item.outcome === 'later-week' && item.nextWeek) row.append(el('p', 'route-detail', `Неделя с ${formatDate(item.nextWeek)}`));
      list.append(row);
    }
    details.append(list); box.append(details);
  }
  const button = el('button', 'button button-quiet', 'Понятно');
  button.type = 'button';
  button.addEventListener('click', () => handlers.onReview([]));
  box.append(button);
  return box;
}

export function renderGoalChange(change, props) {
  if (!change) return null;
  const box = el('section', 'route-week');
  box.dataset.goalChange = '';
  box.setAttribute('aria-labelledby', 'goal-change-heading');
  const title = el('h3', 'route-phase-title', 'Цели изменились');
  title.id = 'goal-change-heading';
  const name = id => (props.programs.find(program => program.id === id)?.name?.ru ?? id).split(' — ')[0];
  box.append(title, el('p', 'route-detail', `Из плана убрано: ${change.removed.map(name).join(', ')}.`));
  if (change.added.length) box.append(el('p', 'route-detail', `Добавлено: ${change.added.map(name).join(', ')}.`));
  box.append(el('p', 'route-detail', 'Записанные баллы и даты экзаменов не сброшены. Сверь, какие результаты и форматы принимает новая программа.'));
  if (change.commonDocuments.length) box.append(el('p', 'route-detail', `Общие документы уже отмечены: ${change.commonDocuments.join('; ')}. Проверки перевода и заверения для нового вуза не зачтены автоматически.`));
  const archive = el('a', 'link-button', 'Открыть материалы и ответы в «Заявках»');
  archive.href = '#route/applications';
  if (change.essayDrafts) box.append(el('p', 'route-detail', `Эссе и короткие ответы в архиве: ${change.essayDrafts}. Возьми подходящие примеры, но проверь новый вопрос.`));
  box.append(el('p', 'route-detail', 'Старые сроки и отметки отправки не перенесены.'), archive);
  if (change.tasks.length) {
    const details = el('details', 'route-more');
    details.open = true;
    details.append(el('summary', null, 'Какие дела ушли из очереди'));
    const list = el('ul', 'route-gaps');
    for (const label of new Set(change.tasks.map(task => task.title))) list.append(el('li', null, label));
    details.append(list); box.append(details);
  } else box.append(el('p', 'route-detail', 'Отдельных дел прежней цели, которые нужно снять с очереди, не было.'));
  const button = el('button', 'button button-quiet', 'Понятно');
  button.type = 'button';
  button.addEventListener('click', props.handlers.onAcknowledgeGoalChange);
  box.append(button);
  return box;
}
