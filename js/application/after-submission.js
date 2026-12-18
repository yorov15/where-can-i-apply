// Только следующие действия по состоянию, которое сохранил ученик. Частные
// сроки передаются планировщику отдельно от его оценок времени на подготовку.
import { applicationsOf } from './application-plan.js';
import { isSent, statusOf } from '../lib/goal-status.js';
import { safeHttpUrl } from '../lib/url.js';

const country = value => typeof value === 'string' && /^[A-Z]{2}$/i.test(value) ? value.toUpperCase() : null;
const positive = kind => kind === 'offer' || kind === 'conditional';
const last = '9999-12-31';

// Непрозрачный ключ нужен, чтобы изменение даты, условий или гражданства
// не переносило старую галочку. В id дела не кладём текст письма и дату.
function signature(...fields) {
  let n = 2166136261;
  for (const char of JSON.stringify(fields)) n = Math.imul(n ^ char.codePointAt(0), 16777619);
  return (n >>> 0).toString(36);
}

export function afterSubmissionActions({ state, goals, profile, today, visaGuide = () => null }) {
  const { decisions, followups = [] } = applicationsOf(state);
  const actions = [];
  for (const goal of goals) {
    const status = statusOf(state, goal.id);
    if (!state?.goals?.includes(goal.id) || !isSent(status.status)) continue;
    const response = decisions.find(row => row.goalId === goal.id
      && (status.status !== 'submitted' || !status.since || status.since <= row.receivedOn));
    const followup = followups.find(row => row.goalId === goal.id);
    const add = (action, title, hint, fields, { dueOn, url, minutes = 15, buffer = 2 } = {}) => {
      const scope = signature(action, ...fields);
      if (followup?.completed[action] === scope) return;
      actions.push({ action, title, hint, scope, goalId: goal.id, dueOn: dueOn ?? null, url, minutes, buffer });
    };
    if (!response) {
      if (status.status === 'submitted' && followup?.interviewInvited && (!followup.interviewFor || followup.interviewFor === status.since)) add('interview', 'Подготовься к собеседованию из приглашения',
        'Открой приглашение, сверь формат и время; подготовь примеры из своей заявки.',
        [followup.interviewOn, status.since], { dueOn: followup.interviewOn, minutes: 25, buffer: 1 });
      continue;
    }
    if (!positive(response.kind) || response.choice === 'declined') continue;
    // Просроченный ответ ещё можно уточнить. Не считаем, что предложение
    // автоматически действует, пока ученик не подтвердил это с вузом.
    if (response.choice === 'undecided' && response.responseBy && response.responseBy < today) continue;
    const offer = [response.kind, response.receivedOn];
    if (response.depositRequired) add('deposit', 'Сверь депозит из оффера',
      'Проверь сумму, реквизиты и возврат по письму и кабинету. Не плати до решения по офферу и проверки условий.',
      [...offer, response.depositBy, response.financeNote], { dueOn: response.depositBy });
    const from = country(profile?.citizenship), to = country(goal.program?.hostCountry ?? goal.country);
    const guide = from && to && from !== to ? visaGuide(from, to) : null;
    const official = safeHttpUrl(guide?.url);
    if (!from || !to || from !== to) add('visa', official ? 'Проверь порядок студенческой визы' : 'Найди официальный порядок по студенческой визе',
      official ? [guide.note, 'Сверь актуальный порядок у консульства или миграционной службы перед подачей.'].filter(Boolean).join(' ')
        : 'По этому сочетанию гражданства и страны у нас нет проверенной инструкции. Сверь, требуется ли виза, у консульства или миграционной службы.',
      [...offer, from, to, official], { url: official, minutes: 20 });
    add('documents', 'Собери перечень справок и документов',
      'Сверь оффер и правила зачисления: отметь, какие оригиналы или справки уже есть и что ещё надо запросить. Не заказывай лишнее.',
      [...offer, response.documentsBy, response.conditions.map(item => [item.id, item.text, item.dueOn])], { dueOn: response.documentsBy });
    add('housing', 'Сравни жильё без оплаты',
      'Сверь варианты и условия возврата. Не бронируй без подтверждённых условий зачисления и въезда.',
      offer);
    add('travel', 'Сравни варианты дороги без покупки',
      'Не покупай невозвратный билет, пока не подтверждены зачисление, правила въезда и даты поездки.',
      offer);
  }
  return actions.sort((a,b)=>(a.dueOn??last).localeCompare(b.dueOn??last));
}
