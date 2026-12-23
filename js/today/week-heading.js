import { daysBetween, formatDue, plural } from '../lib/format.js';
import { isSent, statusOf } from '../lib/goal-status.js';

export const daysText = n => `${n} ${plural(n,'день','дня','дней')}`;
export const shortName = name => String(name??'').split(' — ')[0];

export function weekHeading(goals, state, today) {
  const waiting = goals.filter(goal=>!isSent(statusOf(state,goal.id).status));
  const later = waiting.filter(goal=>goal.prepOnly);
  const past = waiting.filter(goal=>!goal.prepOnly && goal.deadline?.closes && (goal.deadline.state==='closed' || goal.deadline.closes<today));
  const nearest = waiting.filter(goal=>goal.deadline?.closes && !goal.prepOnly && !past.includes(goal))
    .sort((a,b)=>a.deadline.closes.localeCompare(b.deadline.closes))[0]??null;
  const date = nearest ? formatDue(nearest.deadline.closes,nearest.deadline.clock) : '';
  if (nearest) {
    const days=daysBetween(today,nearest.deadline.closes);
    return {nearest,date,waiting,past,title:days ? `До ближайшего срока ${nearest.deadline.confidence==='expected' ? 'примерно ' : ''}${daysText(days)}` : 'Ближайший срок сегодня',
      line:`${shortName(nearest.name)} · подать до ${date}${nearest.deadline.confidence==='confirmed' ? '' : ' (ожидаемо, дата ещё не подтверждена)'}`};
  }
  // Выпуск через год и позже: сроки в карточках относятся к более раннему набору.
  if (later.length && later.length===waiting.length) {
    return {nearest,date,waiting,past,title:`Готовишься к набору ${Math.min(...later.map(goal=>goal.prepOnly.year))} года`,
      line:'Срока для твоего выпуска пока нет: даты в карточках относятся к более раннему набору.'};
  }
  if (goals.length && !waiting.length) {
    // Ответ уже записан: «Заявки отправлены» звучало бы так, будто его ждут.
    const answered = goals.filter(goal=>statusOf(state,goal.id).status==='answered').length;
    return {nearest,date,waiting,past,title:answered===goals.length ? 'Ответы получены' : 'Заявки отправлены',
      line:answered===goals.length ? 'Они записаны в «Заявках». Там же условия вузов.' : 'Ответы вузов и их условия записывай в «Заявках».'};
  }
  return {nearest,date,waiting,past,title:'Мой план',
    line:waiting.length>past.length ? 'Срок программы пока не известен. Проверь на её сайте.' : ''};
}
