// Экран «С чего начать»: первое, что человек видит после входа, пока плана
// нет. Один главный шаг, остальные подписаны «сделано» или «потом».
const STEPS = [
  ['#check', 'Ответить на вопросы', 'Изменить ответы'],
  ['#programs', 'Открыть программы', 'Добавить ещё'],
  ['#plan', 'Открыть мой план', 'Открыть мой план'],
];

export function welcomeSteps({ hasAnswers, hasGoals }) {
  const done = [Boolean(hasAnswers), Boolean(hasGoals), false];
  const now = done.indexOf(false);
  return STEPS.map(([href, action, again], at) => ({
    href, action: done[at] ? again : action, state: done[at] ? 'done' : at === now ? 'now' : 'later',
  }));
}

const MARK = { done: 'сделано', now: 'сейчас', later: 'потом' };

export function paintWelcome(root, { user = null, ...owned }) {
  root.querySelector('[data-welcome="title"]').textContent = user ? 'Ты в аккаунте. С чего начать' : 'С чего начать';
  root.querySelector('[data-welcome="lead"]').textContent = user
    ? 'Ответы и план сохраняются в аккаунте. На этом устройстве сайт помнит вход полгода, каждый раз входить не нужно.'
    : 'Без аккаунта ответы остаются только на этом устройстве. Войти можно в любой момент.';
  const steps = welcomeSteps(owned);
  root.querySelectorAll('[data-welcome-step]').forEach((item, at) => {
    const { href, action, state } = steps[at];
    item.dataset.state = state;
    if (state === 'now') item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
    item.querySelector('[data-welcome-mark]').textContent = MARK[state];
    const link = item.querySelector('[data-welcome-go]');
    link.textContent = action;
    link.className = state === 'now' ? 'button' : 'link-button';
    link.setAttribute('href', href);
  });
}
