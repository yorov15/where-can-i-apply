import { localDay } from './lib/dates.js';
import { programDeadlineInstant, withDeadlineTiming } from './lib/deadline.js';
import { saveOfflineWeek, clearOfflineWeek } from './today/offline-week-view.js';
import { weekTaskTitle } from './today/today-view.js';
import { loadProfile, saveProfile, emptyProfile, profileReady, STORAGE_KEY } from './profile/profile.js';
import { readForm, writeForm, onProfileChange, setupProfileBox } from './profile/form.js';
import { SITE_ORIGIN, SITE_HOST, showMoveNotice, loginHref } from './lib/site.js';
import { isEmptyLocal } from './account/sync-merge.js';
import { setupTabbar } from './shell/tabbar.js';
import { programOf, STEP_KEY } from './lib/nero-chat.js';
import { NERO_HASH } from './nero/week-view.js';
import { takeEarly, loadIndex, loadDetails, loadConditions, loadRuleNotes, loadRoute, loadTrack, loadDocument, loadEssaySpec, forgetConditions } from './shell/data.js';
import { countStep, countReturn, addCounter, COUNT_KEY, COUNT_SINCE_KEY } from './lib/count.js';
import { createBeacon } from './lib/beacon.js';
import { TIPS_KEY, readSeen, markSeen, tipFor, renderTip } from './shell/screen-tips.js';
import { MENTOR_KEY, MENTOR_PER_DAY, MENTOR_ERRORS, askMentor, mentorUsage, savedMentorPlan } from './nero/mentor.js';
import { PLAN_KEY, DONE_KEY, buildEventsIcs } from './catalog/plan.js';
import { loadRouteState, saveRouteState, setGoals, replaceGoal, acknowledgeGoalChange, goalChangeSummary, toggleStep, clearProgress, exportState, exportFile, profileFromFile, importState, ROUTE_STATE_KEY, reconcileProgress, MAX_GOALS, setExamPlan, setStudyHours, recordMock, toggleStudyTask, setGoalStatus, toggleDismissed, hideBalance, setPlanBudget, setSchoolWeek } from './route/route-state.js';
import { buildPersonalPlan, completePersonalPlan } from './route/route.js';
import { buildWeek, examForRouteStep } from './today/week-kernel.js';
import { prepareCurrentWeek,reviewWeeks,setTaskDay,studyCalendarEvents } from './today/weekly.js';
import { createAccount, SYNC_META_KEY } from './account/account.js';
import { renderAccount, loginNote } from './account/account-view.js';
import { ABOUT, LOGIN_BACK_KEY, LOGIN_FROM_KEY, isAuth, isLanding, afterLogin, paintAuth, paintLogin } from './account/login-entry.js';
import { EXPLAIN_URL, MENTOR_ON, MENTOR_STEP_ON, COUNTERSCALE_URL, COUNTERSCALE_SITE, DIAGNOSTIC_KEY } from './lib/config.js';
import { renderHome } from './today/home-view.js';
import { HOME_KEY } from './today/home.js';
import { saveExperience, removeExperience, saveTaskOutcome, removeTaskOutcome, finishWorkStep, startPortfolioWork, setPortfolioWorkPaused,
  togglePortfolioWorkStep, savePortfolioBrief, savePortfolioReview, updatePortfolioLearning } from './portfolio/portfolio.js';
import { saveMaterialVersion,markMaterialSubmitted,removeMaterialVersion,removeMaterial,saveDecision,toggleOfferCondition,removeDecision,applicationsOf,saveAfterSubmission,setAfterSubmissionDone } from './application/application.js';
import { saveReadinessCheck } from './route/filing-readiness.js';
import { clearPortfolioForm } from './portfolio/form-view.js';
import { clearEssayDrafts } from './application/essay.js';
import { saveSpotlight } from './portfolio/spotlight.js';
import { isStepDoneForGoal } from './lib/goal-status.js';
import { firstPathStep, routeHeading, toInternal } from './shell/routes.js';

// Аккаунт: без входа ничего не отправляется. store — тот же localStorage,
// но запись плана или анкеты после входа уходит и в аккаунт.
// Первый ответ «кто вошёл» уже запрошен в early.js.
const justLogged = new URLSearchParams(location.search).get('login') === 'ok';
const initialWeek = globalThis.__nerioWeekSeed;
delete globalThis.__nerioWeekSeed;
const guestEnabled = initialWeek?.matches() ? initialWeek.guestEnabled : undefined;
const account = createAccount({ storage: localStorage, apply: showAccountData, busy: typing, fresh: justLogged, guestEnabled,
  fetcher: async (url, init = {}) => (!init.method && await takeEarly(url)) || fetch(url, init) });
const store = account.storage;
let accountNote = loginNote(location.search);
// Вход начат с экрана аккаунта: если не вышло, возвращаем на него, там видно почему.
const session = {
  get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value); } catch { /* вернёмся в «Я» */ } },
};
// Раньше здесь входили: пока сервер не ответил, не предлагаем войти снова.
const signedBefore = () => { try { return JSON.parse(localStorage.getItem(SYNC_META_KEY) ?? 'null')?.on === true; } catch { return false; } };
const FIRST_PATH_KEY = 'nerio-first-goal';
let accountKnown = typeof guestEnabled === 'boolean';
let authNote = null;
// Вход начат с экрана аккаунта: пока план не приехал, человек ждёт на Главной.
let loginFrom = null;
if (new URLSearchParams(location.search).has('login')) {
  const rest = new URLSearchParams(location.search);
  const from = session.get(LOGIN_FROM_KEY);
  session.set(LOGIN_FROM_KEY, null);
  if (isAuth(from) && rest.get('login') !== 'ok') authNote = accountNote;
  rest.delete('login');
  history.replaceState(null, '', location.pathname + (rest.size ? `?${rest}` : '') + (isAuth(from) ? (justLogged ? '' : from) : location.hash));
  if (isAuth(from) && justLogged) loginFrom = from;
}
const form = document.getElementById('profile');
let calendarInstant = Date.now();
let today = localDay(calendarInstant);
let calendarZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
let deadlineTimer;

// Два экрана в одном файле: сайт статичный, второй HTML тянул бы за собой
// вторую шапку и второй разбор анкеты. Адрес всё равно настоящий — назад
// в браузере работает.
const answerScreen = document.getElementById('answer');
const programScreen = document.getElementById('program');
const programBody = document.getElementById('program-body');
const routeScreen = document.getElementById('route');
const routeBody = document.getElementById('route-body');
const todayScreen = document.getElementById('today');
const todayBody = document.getElementById('today-body');
const landingScreen = document.getElementById('landing');
const authScreen = document.getElementById('auth');
const firstPath = document.getElementById('first-path');
const firstWeekLink = document.getElementById('first-week-link');
const firstPathGoal = document.getElementById('first-path-goal');

function paintFirstPath(name, changed) {
  const { hasAnswers, hasGoals, hasWorks } = owned();
  if (name === 'profile' && !hasAnswers && !hasGoals && !hasWorks) session.set(FIRST_PATH_KEY, '1');
  const step = firstPathStep(name, location.hash, { guiding: session.get(FIRST_PATH_KEY) === '1', hasGoals });
  firstPath.hidden = !step;
  firstWeekLink.hidden = step !== 3;
  firstPathGoal.hidden = step !== 3;
  if (step === 3 && firstPathGoal.textContent === '') firstPathGoal.textContent = 'Цель добавлена в план.';
  for (const [index, item] of [...firstPath.querySelectorAll('li')].entries()) {
    if (index === step - 1) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  }
  if (changed && step === 3) firstWeekLink.focus({ preventScroll: true });
  if (step === 4) session.set(FIRST_PATH_KEY, null);
}

function updateTip(){
  const tip=document.getElementById('screen-tip');
  if(tip)renderTip(tip,tipFor(document.body.dataset.screen,{hasPlan:routeState.goals.length>0,seen:readSeen(),hash:location.hash}),owned().hasAnswers,(key)=>markSeen(key));
  placeTip();
}
// Держим подсказку внутри Плана даже до его загрузки: при переносе
// под этапы шапка и весь экран не должны прыгать.
function parkTip() {
  const tip = document.getElementById('screen-tip');
  if (!tip) return;
  if (routeScreen.hidden) {
    if (routeScreen.contains(tip)) authScreen.after(tip);
  } else if (tip.parentElement !== routeScreen) routeScreen.append(tip);
}
function placeTip() {
  const tip = document.getElementById('screen-tip');
  const slot = routeScreen.hidden ? null : routeBody.querySelector('.route-phases');
  if (tip && slot) slot.after(tip);
  else parkTip();
}
// Маршрут и Главная питаются одним состоянием; фокус после перерисовки
// возвращаем на том экране, который сейчас открыт.
const activeBody = () => (todayScreen.hidden ? routeBody : todayBody);

// Заголовок вкладки называет открытый экран; у лендинга остаётся тот, что в index.html.
const HOME_TITLE = document.title;
function setTitle(name) {
  const label = { answer: 'Программы', today: 'Неделя', profile: 'Анкета', auth: 'Вход', program: 'Программы',
    route: routeHeading(location.hash)[1] }[name];
  document.title = label ? `${label} — Nerio` : HOME_TITLE;
}

function showScreen(name) {
  setTitle(name);
  const previous=document.body.dataset.screen;
  if (name !== 'today' && bootWeek) loadCatalogue();
  if (name !== 'profile') document.getElementById('profile-load-status').hidden = true;
  document.body.dataset.screen = name;
  landingScreen.hidden = name !== 'landing';
  authScreen.hidden = name !== 'auth';
  if (name === 'landing') renderLanding();
  if (name === 'auth') renderAuth(previous !== 'auth');
  // Уходя на экран программы, запоминаем место в списке: назад человек
  // возвращается к тому же вузу, а не в начало трёхсот строк.
  if (name === 'program' && !answerScreen.hidden) answerScroll = window.scrollY;
  const back = name === 'answer' && answerScreen.hidden;
  answerScreen.hidden = name !== 'answer';
  programScreen.hidden = name !== 'program';
  routeScreen.hidden = name !== 'route';
  todayScreen.hidden = name !== 'today';
  updateTip();
  document.getElementById('profile-box').hidden = name !== 'profile';
  document.getElementById('profile-intro').hidden = name !== 'profile';
  if (name === 'profile') {
    openProfileUI();
    const fromMe = location.hash === '#me/profile';
    document.getElementById('profile-kicker').textContent = fromMe ? 'Я' : 'Программы';
    document.getElementById('profile-back').hidden = !fromMe;
    document.getElementById('profile-box').open = true;
    if (wizard && !wizard.active) wizard.start();
    requestAnimationFrame(updatePreview);
  }
  if (name === 'answer') buildCards();
  if (name === 'program') {
    programScreen.setAttribute('aria-label', location.hash.startsWith(PROGRAM_PREFIX) ? 'Программа' : 'Страны');
    renderProgramView();
  }
  if (back && answerScroll) requestAnimationFrame(() => window.scrollTo({ top: answerScroll, behavior: 'instant' }));
  if (name === 'route') {
    if (agendaStale) refreshCatalog(readForm(form));
    const [kicker, title, intro] = routeHeading(location.hash);
    document.getElementById('route-kicker').textContent = kicker;
    document.getElementById('route-title').textContent = title;
    document.getElementById('route-intro').textContent = intro;
  }
  if (name === 'route' || name === 'today') {
    if ((bootWeek && name === 'today') || indexLoading || indexFailed) renderRouteView();
    else openRoute();
  }
  tabbar.show(name !== 'landing' && name !== 'auth');
  tabbar.sync();
  paintFirstPath(name, previous !== name);
  if (name !== 'today') globalThis.__nerioWeekPreview?.discard();
  if (name !== 'today' && previous === 'today' && !indexLoading && !indexFailed) startInitialDetails();
  if (name === 'today' && previous !== name) requestAnimationFrame(() => { if (!todayScreen.hidden) window.scrollTo({ top: 0, behavior: 'instant' }); });
}

let answerScroll = 0;
const PROGRAM_PREFIX = '#program/';

// Экран по прямому адресу нужен сразу; остальные модули грузим по переходу.
// Вложенная страница не задерживает каталог и Неделю.
let fullPlanView, detailView, countryView, catalogView, landingView;
let planViewRequest, detailViewRequest, countryViewRequest, catalogViewRequest, landingViewRequest;
function clearDrafts() {
  if (fullPlanView) fullPlanView.clearPortfolioDrafts();
  else clearPortfolioForm();
  fullPlanView?.clearApplicationDrafts();
}
function screenStatus(root, text) {
  const note = document.createElement('p');
  note.setAttribute('role', 'status');
  note.textContent = text;
  root.replaceChildren(note);
}


function screenFromHash() {
  if (isAuth(location.hash)) return 'auth';
  if (isLanding(location.hash, { ...owned(), signedIn: awaiting() || Boolean(account.state().user) })) return 'landing';
  if (location.hash === '#route' || location.hash.startsWith('#route/')) return 'route';
  if (location.hash === '#profile' || location.hash === '#me/profile') return 'profile';
  if (location.hash === '#today' || location.hash.startsWith('#today/work/')) return 'today';
  // Страны живут на экране программы: это тоже страница каталога с кнопкой «назад» в браузере.
  if (location.hash.startsWith(PROGRAM_PREFIX) || location.hash === '#countries' || location.hash.startsWith('#country/')) return 'program';
  return location.hash ? 'answer' : 'today';
}

// Прежний адрес #programs и пустой адрес ведут на один и тот же экран.
const openProgram = (id) => { location.hash = PROGRAM_PREFIX.slice(1) + encodeURIComponent(id); };
const openAnswer = () => { location.hash = 'programs'; };

function programIdFromHash() {
  try { return decodeURIComponent(location.hash.slice(PROGRAM_PREFIX.length)); } catch { return ''; }
}

// Вошёл, а ответ сервера ещё не пришёл: показываем ожидание, а не чужой экран.
const awaiting = () => !accountKnown && (justLogged || signedBefore());

// Что уже есть в этом браузере.
function owned() {
  return { hasGoals: routeState.goals.length > 0, hasWorks: Boolean(routeState.portfolio?.experiences?.length), hasAnswers: profileReady(readForm(form)) };
}
function renderLanding() {
  if (!landingView) {
    landingViewRequest ??= import('./start/landing-view.js').then(view => {
      landingView = view;
      if (!landingScreen.hidden) renderLanding();
    }, () => { landingViewRequest = null; });
    return;
  }
  const { hasAnswers, hasGoals, hasWorks } = owned();
  landingView.paintLanding(landingScreen, { programs, today, done: hasAnswers, planned: hasGoals || hasWorks });
}
function renderAuth(opened = false) {
  const state = account.state();
  paintAuth(authScreen, location.hash, { note: authNote, waiting: Boolean(state.user) || (!accountKnown && signedBefore()), off: accountKnown && !state.enabled });
  if (opened) window.scrollTo({ top: 0, behavior: 'instant' });
}
// Вошедшему лендинг и экран входа не нужны: ведём на Главную или туда, откуда вошли.
function leaveAuth(state) {
  // «О Nerio» человек открыл сам: с него не уводим.
  if (location.hash === ABOUT) return;
  const screen = document.body.dataset.screen;
  // Пока ждали ответ, человек ушёл в другой раздел: не дёргаем его оттуда.
  if (loginFrom && location.hash !== '') loginFrom = null;
  if (!loginFrom && screen !== 'landing' && screen !== 'auth') return;
  const to = afterLogin(state, { back: session.get(LOGIN_BACK_KEY) });
  if (!to) {
    // Google впустил, а сервер входа не увидел: возвращаем туда, откуда начали.
    if (!loginFrom || !accountKnown || state.user) return;
    authNote = 'Войти не получилось. Попробуй ещё раз.';
    history.replaceState(null, '', loginFrom);
    loginFrom = null;
    syncScreen();
    return;
  }
  loginFrom = null;
  session.set(LOGIN_BACK_KEY, null);
  history.replaceState(null, '', toInternal(to));
  syncScreen();
}

// Новые адреса (#plan, #nero, #me, #check) подменяются нынешними внутренними до выбора экрана.
// replaceState не кладёт запись в историю, поэтому «Назад» ведёт на прошлый экран.
function applyAlias() {
  const internal = toInternal(location.hash);
  if (internal !== location.hash) history.replaceState(null, '', internal);
}
applyAlias();
// Раньше всех прочих слушателей hashchange: остальные видят уже внутренний адрес.
addEventListener('hashchange', applyAlias);

let leftFirstPage = false;
addEventListener('hashchange', () => { leftFirstPage = true; });

// Экран программы живёт по адресу: перерисовываем его, когда меняется анкета,
// план или приезжают подробности.
function renderProgramView() {
  const loading = details.status === 'loading' && !programs.length;
  const country = location.hash === '#countries' || location.hash.startsWith('#country/');
  if (country && !countryView) {
    const loadingLabel = 'Загружаю страны.';
    if (programBody.textContent !== loadingLabel) screenStatus(programBody, loadingLabel);
    countryViewRequest ??= import('./catalog/country-view.js').then(view => {
      countryView = view;
      if (!programScreen.hidden && !location.hash.startsWith(PROGRAM_PREFIX)) renderProgramView();
    }, () => {
      countryViewRequest = null;
      if (!programScreen.hidden && !location.hash.startsWith(PROGRAM_PREFIX)) screenStatus(programBody, 'Экран не загрузился. Обнови страницу.');
    });
    return;
  }
  if (location.hash === '#countries') {
    countryView.renderCountries(programBody, { programs, loading });
    document.title = 'Страны — Nerio';
    return;
  }
  if (location.hash.startsWith('#country/')) {
    let code = '';
    try { code = decodeURIComponent(location.hash.slice('#country/'.length)); } catch { /* битая ссылка — пустая страна */ }
    const profile = readForm(form);
    countryView.renderCountry(programBody, { code, programs, profile, guest: !profileReady(profile), today, loading });
    const label = programBody.querySelector('h2')?.textContent;
    if (label) document.title = `${label} — Nerio`;
    return;
  }
  if (!detailView) {
    const loadingLabel = 'Загружаю программу.';
    if (programBody.textContent !== loadingLabel) screenStatus(programBody, loadingLabel);
    if (!detailViewRequest) {
      detailViewRequest = Promise.all([
        import('./catalog/program-view.js'),
        import('./guide/glossary-view.js'),
      ]).then(([program, glossary]) => {
        detailView = { ...program, annotateTerms: glossary.annotateTerms };
        if (!programScreen.hidden && location.hash.startsWith(PROGRAM_PREFIX)) renderProgramView();
      }, () => {
        detailViewRequest = null;
        if (!programScreen.hidden && location.hash.startsWith(PROGRAM_PREFIX)) screenStatus(programBody, 'Экран не загрузился. Обнови страницу.');
      });
    }
    return;
  }
  const { renderProgram, programRow, annotateTerms } = detailView;
  const id = programIdFromHash();
  const program = programs.find((item) => item.id === id);
  if (program?.name?.ru) document.title = `${program.name.ru.split(' — ')[0]} — Nerio`;
  renderProgram(programBody, {
    countryTotal: program ? programs.filter((item) => item.hostCountry === program.hostCountry).length : 0,
    row: program ? programRow(program, readForm(form), today) : null,
    loading: details.status === 'loading' && !programs.length,
    details, plan, route, routeState, today, guest: !profileReady(readForm(form)),
    handlers: {
      // Зашёл по прямой ссылке — назад в истории ведёт с сайта, поэтому на список.
      onBack: () => (leftFirstPage ? history.back() : openAnswer()),
      onOpenToday: () => { location.hash = 'today'; },
      onProfile: () => { location.hash = 'profile'; },
    },
  });
  // Английские термины в условиях и цитатах — с кнопкой-объяснением (js/guide/glossary-view.js).
  annotateTerms(programBody);
  // Условия едут отдельным файлом: попросили — и после их прихода рисуем
  // заново. Повтора не будет: после ensure условия уже не «ожидаются».
  if (program && details.programs[id] && details.conditions[id] === undefined) {
    details.ensure(id).then(() => { if (programIdFromHash() === id && !programScreen.hidden) renderProgramView(); });
  }
}

let catalogFilter;

// «Неделя» остаётся на прежнем #today, а #week работает как короткий адрес.
const tabbar = setupTabbar({
  bar: document.getElementById('tabbar'),
  me: document.querySelector('.me-link'),
  hash: () => location.hash,
  watch: document.getElementById('catalog-tools'),
  // Пустой адрес у вернувшегося открывает Неделю; на лендинге вкладка не горит.
  home: () => (document.body.dataset.screen === 'today' ? 'home' : null),
  go(name) {
    // Сразу внутренний адрес: повторное нажатие на ту же вкладку не кладёт запись в историю.
    if (name === 'home') location.hash = location.hash === '' && !todayScreen.hidden ? '' : 'today';
    else if (name === 'programs') location.hash = 'programs';
    else location.hash = toInternal(`#${name}`).slice(1);
    window.scrollTo({ top: 0 });
  },
});

// Nero открыли со страницы программы — помним какой, чтобы вопрос был про неё.
let neroProgram = '';
addEventListener('hashchange', (event) => { neroProgram = location.hash === NERO_HASH ? programOf(event.oldURL) : ''; });

// План живёт отдельно от анкеты: анкету можно поправить, не потеряв отмеченное.
let routeState = loadRouteState(localStorage);
let weeklySnapshot=null;
let currentStudy = null;
// Наставник: идёт ли вопрос и чем кончился последний. Сам ответ лежит в localStorage.
let mentorAsk={busy:false,error:''};
// Наставник у шага маршрута: какой шаг сейчас спрашивают и ошибка по шагу.
let stepAsk={busyId:null,errors:{}};
let routeEssays={};
function goalChangeSource() {
  const fresh = route?.id === routeState.goals.join(',');
  return { today: localDay(), ...(fresh ? { steps: route.steps, tasks: weeklySnapshot?.week.tasks } : {}) };
}
const plan = {
  ids: [...routeState.goals],
  limit: MAX_GOALS,
  toggle(id) {
    const adding=!plan.ids.includes(id);
    const firstGoal = adding && plan.ids.length === 0 && session.get(FIRST_PATH_KEY) === '1'
      && (location.hash === '#programs' || location.hash.startsWith(PROGRAM_PREFIX));
    routeState = setGoals(routeState, plan.ids.includes(id)
      ? plan.ids.filter(goal => goal !== id) : [...plan.ids, id], goalChangeSource());
    // Выбранная цель не может оставаться в «Отложено».
    if (adding && routeState.goals.includes(id) && routeState.dismissed?.includes(id)) routeState = toggleDismissed(routeState, id);
    if (adding) countStep('plan-added');
    persistRoute();
    refresh();
    // План показывает дела и плату за подачу — и то и другое берётся из
    // условий. Только что отмеченную программу надо дочитать: иначе её
    // строка в плане была бы пустой до раскрытия карточки.
    if (plan.ids.includes(id)) details.ensure(id).then(() => refresh());
    if (!routeScreen.hidden || !todayScreen.hidden) openRoute();
    if (firstGoal && plan.ids.includes(id)) {
      location.hash = 'plan';
      window.scrollTo({ top: 0 });
    }
  },
  // «Не моё» в каталоге: хранится в том же состоянии и уходит в экспорт маршрута.
  get setAside(){return routeState.dismissed ?? [];},
  toggleSetAside(id) {
    routeState = toggleDismissed(routeState, id);
    persistRoute();
    refresh();
  },
};

const nodes = {
  plan,
  summaryNode: document.getElementById('summary'),
  agendaNode: document.getElementById('agenda'),
  resultsNode: document.getElementById('results'),
  onOpenProgram: openProgram,
  onOpenRoute: () => { location.hash = 'route/preparation'; },
  // Список не на экране — карточки не пересобираем (см. renderResults).
  skipCards: () => answerScreen.hidden && !forceCards,
};

// Карточки списка отстали от анкеты, пока его не было на экране.
let cardsStale = true;
let agendaStale = true;
let forceCards = false;
function buildCards() {
  if (!cardsStale) return;
  if (!catalogView) {
    const label = 'Загружаю программы.';
    if (nodes.resultsNode.textContent !== label) screenStatus(nodes.resultsNode, label);
  }
  forceCards = true;
  try { refresh(); } finally { forceCards = false; }
}

const bootNote = document.getElementById('app-boot');
function syncScreen() {
  showScreen(screenFromHash());
  // Если модули не доехали или первый экран не нарисовался, подсказка
  // остаётся рабочей ссылкой, а кнопки приложения ещё недоступны.
  document.getElementById('main').inert = false;
  document.querySelector('.data-cleanup').inert = false;
  bootNote.hidden = true;
}
// Не меняем hash для ссылки пропуска: #main не является маршрутом приложения.
const appMain = document.getElementById('main');
document.querySelector('.skip-link').addEventListener('click', (event) => {
  if (appMain.inert) return;
  event.preventDefault();
  appMain.focus();
});

function focusScreen(previousHash) {
  const name = document.body.dataset.screen;
  if (name === 'landing' || name === 'auth' || document.activeElement === firstWeekLink) return;
  if (location.hash.startsWith('#today/work/') || stepFocus || applicationFocus || portfolioFocus) return;
  // У программы/страны список заменяется после прихода данных. Сам раздел
  // стабилен и держит фокус, даже если его заголовок ещё не загрузился.
  const section = document.getElementById(name === 'profile' ? 'profile-intro' : name);
  const heading = name === 'program' || name === 'today' ? section : section?.querySelector('h2');
  if (!heading || !heading.getClientRects().length) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  if (!(name === 'answer' && previousHash.startsWith(PROGRAM_PREFIX))) window.scrollTo({ top: 0, behavior: 'instant' });
}

addEventListener('hashchange', (event) => {
  syncScreen();
  focusScreen(new URL(event.oldURL).hash);
});

document.getElementById('show-results').addEventListener('click', () => {
  if (location.hash === '#programs') openAnswer();
});

let programs = [];
let sourcePrograms = [];
let indexLoading = true;
let catalogueRequest;
let priorityCountsReady = false;
let indexFailed = false;

// programs — лёгкие детали по всем программам; conditions — условия тех,
// которые уже раскрывали. Значение null значит «файл не приехал»: это не то
// же самое, что «условий нет», и карточка их различает (js/catalog/card-model.js).
let detailsStarted = false;
const details = {
  status: 'loading',
  programs: {},
  conditions: {},
  ruleNotes: {},
  retry: fetchDetails,
  // Возвращает промис, по которому карточка перерисовывает себя: файл
  // условий едет по требованию, а не вместе со всеми деталями.
  ensure(id) {
    if (details.conditions[id] !== undefined && details.ruleNotes[id] === undefined) {
      return loadRuleNotes(id).then(notes=>{ details.ruleNotes[id]=notes; });
    }
    if (details.conditions[id] !== undefined) return Promise.resolve();
    return Promise.all([loadConditions(id), loadRuleNotes(id)]).then(([list, notes]) => {
      details.conditions[id] = list ?? null;
      details.ruleNotes[id] = notes;
    });
  },
};

// ——— Маршрут до оффера ———
// Цель и галочки живут рядом с планом, в localStorage; ничего не уходит
// наружу. Полный маршрут есть только у программ из data/route.json: у
// остальных показываем срок, требования и что уточнить у вуза.
let routeData = null;
let routeDataLoading = null;
let routeTracks = {};
let routeDocuments = {};
let routeCtx = null;
let route = null;
let routeStatus = '';
let applicationFocus = null;
let portfolioFocus = null;
let stepFocus = null;
let routeLoading = false;
// Для каких целей план уже пробовали собрать: до этого пустой план значит
// «грузится», а не «сломалось».
let routeTried = null;
const routeKey = () => routeState.goals.join(',');
let routeRequest = 0;

// Цели, которые есть в данных: снятую программу ждать незачем.
const knownGoals = () => routeState.goals.filter((id) => programs.some((program) => program.id === id));
const programById = (id) => programs.find((program) => program.id === id);

function loadRouteData() {
  if (!routeDataLoading) {
    routeDataLoading = loadRoute()
      .then((data) => { routeData = data; })
      .catch(() => { routeData = null; });
  }
  return routeDataLoading;
}

// Один файл для «Скачать маршрут» и объявления о переезде.
function downloadRoute() {
  try {
    const blob = new Blob([exportFile(routeState, loadProfile(localStorage))], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const node = document.createElement('a');
    node.href = url;
    node.download = 'nerio-route.json';
    document.body.append(node);
    node.click();
    node.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'Маршрут, портфолио, заявки и анкета сохранены в файл.';
  } catch {
    return 'Браузер не дал сохранить файл.';
  }
}

function persistRoute() {
  plan.ids = [...routeState.goals];
  saveRouteState(routeState, store);
}

// Данные пришли из аккаунта или из соседней вкладки и уже лежат в хранилище.
// План заменён целиком — проще и надёжнее открыть страницу заново.
async function showAccountData({ reset }) {
  if (reset) {
    clearOfflineWeek(localStorage);
    clearDrafts();
    clearEssayDrafts();
    fullPlanView?.clearNotesDrafts();
    // Следы прежнего плана: старые ключи маршрута и ответы наставника по нему.
    if (reset !== 'merge') for (const key of [PLAN_KEY, DONE_KEY, MENTOR_KEY, STEP_KEY, HOME_KEY, DIAGNOSTIC_KEY]) localStorage.removeItem(key);
    if (reset !== 'first') {
      location.reload();
      return 'reload';
    }
  }
  routeState = loadRouteState(localStorage);
  plan.ids = [...routeState.goals];
  const profile = loadProfile(localStorage);
  writeForm(form, profile);
  priority?.set(profile);
  form.elements.hoursPerWeek.value = routeState.hoursPerWeek;
  if (onPlanScreen()) await openRoute(); else await refreshRoute();
  refresh();
}

// Человек печатает или набрал текст, который ещё не сохранил: экран под рукой
// не перерисовываем.
const drafted = new Set();
document.addEventListener('input', ({ target }) => {
  if (target.matches?.('input:not([type=checkbox]):not([type=radio]), textarea') && target.closest('#route-body, #today-body, #program-body')) drafted.add(target);
}, true);
function typing() {
  for (const field of drafted) if (!field.isConnected || !field.value) drafted.delete(field);
  return drafted.size > 0 || Boolean(document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=file]), textarea, select, [contenteditable="true"]'));
}

function persistPortfolio(next, message) {
  if (!next) return {ok:false,message:'Не удалось сохранить. Проверь ссылку, длину полей и число записей (до 40 опытов и 100 результатов).'};
  if (new TextEncoder().encode(exportState(next)).length > 500_000) return {ok:false,message:'Маршрут слишком большой. Сохрани резервную копию и сократи записи.'};
  if (!saveRouteState(next, store)) return {ok:false,message:'Браузер не сохранил записи. Освободи место или разреши локальное хранение и попробуй снова.'};
  routeState = next;
  return {ok:true,message};
}

function persistWork(next,message) {
  const response=persistPortfolio(next,message);
  if(response.ok)rebuildRoute();
  return response;
}

function persistApplication(next,message) {
  if(!next)return {ok:false,message:'Не удалось сохранить. Проверь текст, ссылки и даты. Можно хранить до 12 материалов, 8 версий каждого и 8 условий ответа; общий объём тоже ограничен.'};
  return persistPortfolio(next,message);
}

function preparedEntry(id) {
  return routeData?.prepared?.find((entry) => entry.id === id) ?? null;
}

// Новичку цель выбирать не из чего: берём первую программу из плана, у
// которой маршрут сверен. План пуст — оставляем выбор человеку.
async function openRoute() {
  // Возврат на вкладку не должен показывать «Собираю маршрут…» на готовом
  // маршруте: скелетон только когда для этой цели ничего не собрано.
  const stale = !route || route.id !== routeState.goals.join(',') || !routeCtx;
  routeLoading = stale;
  if (stale) renderRouteView();
  try {
    if (!routeData) await loadRouteData();
    await refreshRoute();
  } catch {
    route = null;
    routeCtx = null;
    routeStatus = 'Не удалось загрузить маршрут. Попробуй ещё раз.';
  } finally {
    routeLoading = false;
    routeTried = programs.length ? routeKey() : null;
    renderRouteView();
    // Дело с Главной найдено и в последней перерисовке: дальше не возвращаем к нему.
    if (location.hash === '#route/preparation') stepFocus = null;
  }
}

async function refreshRoute() {
  if (!routeData) {
    route = null;
    routeCtx = null;
    rebuildRoute();
    return;
  }
  const ticket = ++routeRequest;
  const ids = [...routeState.goals];
  const selected = ids.map(programById).filter(Boolean);
  if (!selected.length) {
    route = null;
    routeCtx = null;
    rebuildRoute();
    return;
  }
  const codes = [...new Set(selected.flatMap(program => preparedEntry(program.id)?.tests ?? []))];
  const tracksLoading = Promise.all(codes.map((code) => loadTrack(code)));
  const essayIds=selected.filter(program=>preparedEntry(program.id)?.hasEssays || routeData?.essayPrograms?.includes(program.id)).map(program=>program.id);
  const essaysLoading=Promise.all(essayIds.map(loadEssaySpec));
  await Promise.all(selected.map(program => details.ensure(program.id)));
  const docCodes = [...new Set(selected.flatMap(program => (details.conditions[program.id] ?? [])
    .flatMap(condition => [condition.doc, ...(condition.docExtras ?? []).map(extra => extra.code)]).filter(Boolean)))];
  const [loaded, documents, essaySpecs] = await Promise.all([
    tracksLoading, Promise.all(docCodes.map(loadDocument)), essaysLoading,
  ]);
  if (ticket !== routeRequest || ids.join(',') !== routeState.goals.join(',')) return;
  codes.forEach((code, index) => { if (loaded[index]) routeTracks[code] = loaded[index]; });
  docCodes.forEach((code, index) => { if (documents[index]) routeDocuments[code] = documents[index]; });
  routeEssays=Object.fromEntries(essayIds.map((id,index)=>[id,essaySpecs[index]]));
  routeCtx = selected.map(program => ({ program, conditions: details.conditions[program.id] ?? null, prepared: preparedEntry(program.id) }));
  rebuildRoute();
  const marked = routeState.done;
  routeState = reconcileProgress(routeState, route.steps);
  const migrated = Object.keys(marked).length !== Object.keys(routeState.done).length
    || Object.keys(marked).some(id => !Object.hasOwn(routeState.done, id) || marked[id] !== routeState.done[id]);
  if (routeState.migrationNotice) {
    const remaining = Object.keys(routeState.done).filter(id => !route.steps.some(step => step.id === id));
    routeStatus = remaining.length
      ? 'Часть старых отметок пока не сопоставлена. Они сохранены в файле маршрута; проверь прогресс.'
      : 'Старые отметки перенесены. Даты старых выполнений неизвестны.';
    delete routeState.migrationNotice;
  }
  persistRoute();
  if (migrated) rebuildRoute();
}

function rebuildRoute() {
  if (!routeCtx) {
    route = null;
    currentStudy = null;
    weeklySnapshot=prepareCurrentWeek(routeState,{steps:[],week:[]},null,today);
    // Цели есть, а маршрут ещё грузится: пустая неделя — только на экран. Запись
    // стёрла бы задачи и назначенные им дни.
    if(!routeState.goals.length&&exportState(routeState)!==exportState(weeklySnapshot.state)){routeState=weeklySnapshot.state;persistRoute();}
    return;
  }
  if (!routeState.studyStarted) { routeState = { ...routeState, studyStarted: today }; persistRoute(); }
  const profile = readForm(form);
  ({route,currentStudy,weeklySnapshot}=buildWeek({
    contexts:routeCtx.map(context=>({...context,page:details.programs[context.program.id]??null})),
    profile,today,tracks:routeTracks,documents:routeDocuments,state:routeState,programs,
    pages:details.programs,conditions:details.conditions,essaySpecs:routeEssays,planner:buildPersonalPlan,
    cataloguePending:Boolean(bootWeek),
  }));
  if(exportState(routeState)!==exportState(weeklySnapshot.state)){routeState=weeklySnapshot.state;persistRoute();}
}

const showRouteStatus = (message) => {
  routeStatus = message ?? '';
  renderRouteView();
};

function examForStep(step) {
  return examForRouteStep(step,route,routeTracks,routeState,readForm(form),today);
}

// Для наставника у шага: имя программы, её источник и условия — то, что сайт уже показал.
function stepProgramsOf(step) {
  return (step.programIds ?? []).map(id => ({ name: programs.find(program => program.id === id)?.name?.ru ?? '',
    sourceUrl: details.programs[id]?.source?.url, conditions: details.conditions[id] ?? [] }));
}

// Короткий снимок только гостю. Не показываем прежний текст после точного
// официального срока, даже если локальный календарный день не поменялся.
function rememberHome(view) {
  const preview = globalThis.__nerioWeekPreview;
  if (!preview) return;
  if (justLogged || account.state().user || signedBefore()) { preview.clear(); return; }
  if (!view) {
    if (['start', 'choose'].includes(todayBody.dataset.stage)) preview.clear();
    return;
  }
  const until = Math.min(...routeState.goals
    .map(id => programDeadlineInstant(programById(id)?.deadline))
    .filter(stamp => stamp !== null && stamp > Date.now()));
  preview.remember(view.preview, until);
}

// Снимок с отдельного входа не пересчитываем при подключении общего кода.
const deadlineInstants = program => [programDeadlineInstant(program.deadline), programDeadlineInstant(program.deadline?.supporting)]
  .filter(point => point !== null);
let bootWeek = initialWeek?.matches() && initialWeek.today === today && initialWeek.timeZone === calendarZone
  && !initialWeek.programs.flatMap(deadlineInstants).some(point => initialWeek.now < point && calendarInstant >= point)
  ? initialWeek : null;
if (bootWeek) {
  route = bootWeek.route;
  routeCtx = bootWeek.contexts;
  currentStudy = bootWeek.currentStudy;
  weeklySnapshot = { ...bootWeek.weeklySnapshot,
    personalPlan: completePersonalPlan(bootWeek.weeklySnapshot.personalPlan) };
  routeState = weeklySnapshot.state;
  routeData = bootWeek.packets.route;
  routeTracks = bootWeek.packets.tracks;
  routeDocuments = bootWeek.packets.documents;
  routeEssays = bootWeek.packets.essays;
  programs = bootWeek.programs;
  sourcePrograms = bootWeek.packets.programs;
  details.programs = bootWeek.packets.details;
  Object.assign(details.conditions, bootWeek.packets.conditions);
}

function renderRouteView() {
  if (todayScreen.hidden && !fullPlanView) {
    if (!routeScreen.hidden && !planViewRequest) {
      screenStatus(routeBody, 'Загружаю план.');
      planViewRequest = Promise.all([
        import('./route/route-view.js'),
        import('./guide/glossary-view.js'),
        import('./application/interview-view.js'),
        import('./application/application-notes-view.js'),
        import('./portfolio/portfolio-view.js'),
        import('./portfolio/portfolio-learning-view.js'),
        import('./application/application-view.js'),
        import('./nero/mentor-step.js'),
        import('./catalog/agenda.js'),
      ]).then(([planModule, glossary, interview, notes, portfolio, learning, application, stepMentorView, agenda]) => {
        fullPlanView = {
          render: planModule.renderRoute,
          stepMentor: stepMentorView,
          routeCalendarEvents: agenda.routeCalendarEvents,
          annotateTerms: glossary.annotateTerms,
          interviewLive: interview.interviewLive,
          clearNotesDrafts: notes.clearApplicationNotesDrafts,
          clearPortfolioDrafts: portfolio.clearPortfolioDrafts,
          forgetLearningDrafts: learning.forgetLearningDrafts,
          clearApplicationDrafts: application.clearApplicationDrafts,
        };
        if (!routeScreen.hidden) renderRouteView();
      }, () => {
        planViewRequest = null;
        if (!routeScreen.hidden) screenStatus(routeBody, 'Экран не загрузился. Обнови страницу.');
      });
    }
    return;
  }
  // Условия программы догружаются в фоне. Они не должны заменять открытую
  // форму новой работы между вводом и нажатием кнопки сохранения.
  if (!routeScreen.hidden && location.hash==='#route/new' && !portfolioFocus
    && routeBody.querySelector('[data-work-picker][open] form')) return;
  // Идёт репетиция собеседования: фоновая перерисовка сбила бы фокус в поле ответа.
  if (!routeScreen.hidden && location.hash.startsWith('#route/interview') && fullPlanView.interviewLive()) return;
  let todayFocus=null;
  if(location.hash.startsWith('#today/work/')){try{todayFocus=decodeURIComponent(location.hash.slice('#today/work/'.length))||null;}catch{ /* повреждённая ссылка возвращает общий план */ }}
  // Вопрос к Nero на вкладке Nero: фоновая перерисовка не должна выбивать курсор из поля.
  const typing=document.activeElement?.matches?.('#route-body [data-nero-chat] textarea')?[document.activeElement.selectionStart,document.activeElement.selectionEnd]:null;
  parkTip();
  const profile = readForm(form);
  const stepMentor = fullPlanView?.stepMentor;
  const homeView = (todayScreen.hidden ? fullPlanView.render : renderHome)(todayScreen.hidden ? routeBody : todayBody, {
    // Первая работа — короткая форма с примером, дальше полная.
    guidedStart: !routeState.portfolio?.experiences?.length,
    focusExperience: portfolioFocus,
    todayFocus,
    neroProgram: programs.find((item) => item.id === neroProgram) ? { id: neroProgram, name: programs.find((item) => item.id === neroProgram).name?.ru ?? neroProgram } : null,
    account: account.state(),
    profileDone: profileReady(profile),
    profile,
    study: route ? currentStudy : null,
    routeState, today,
    weekly:weeklySnapshot,
    goalChange: !routeLoading && (!routeState.goals.length || route?.id === routeState.goals.join(','))
      ? goalChangeSummary(routeState, route, weeklySnapshot) : null,
    mentor:MENTOR_ON&&EXPLAIN_URL&&weeklySnapshot?{...mentorAsk,plan:savedMentorPlan(localStorage,weeklySnapshot.week),left:MENTOR_PER_DAY-mentorUsage(localStorage,today)}:null,
    essays:routeEssays,
    programs,
    details,
    goal: routeState.goals[0] ?? null,
    route,
    prepared: routeData?.prepared ?? [],
    planIds: plan.ids,
    tracks: routeTracks,
    status: routeStatus,
    loading: routeLoading || (!bootWeek || todayScreen.hidden) && indexLoading || (Boolean(knownGoals().length) && !route && routeTried !== routeKey()),
    waiting: awaiting() || (Boolean(account.state().user) && !account.state().ready && !account.state().error && !account.state().ask),
    failed: (!bootWeek || todayScreen.hidden) && indexFailed || (Boolean(knownGoals().length) && !route && !routeLoading && routeTried === routeKey()),
    hasGoals: indexLoading || indexFailed ? routeState.goals.length > 0 : knownGoals().length > 0,
    handlers: {
      getRouteState: () => routeState,
      onSaveApplicationNotes(next,message) {
        if(!next)return {ok:false,message:'Не сохранено. Проверь длину полей, дату выпуска и числа. Можно хранить до 20 историй.'};
        return persistPortfolio(next,message);
      },
      onHideBalance(id) {
        // Фокус — на следующее «Понятно, скрыть» или на «Выбрать ещё программы».
        routeState = hideBalance(routeState, id); persistRoute(); renderRouteView();
        (routeBody.querySelector('[data-balance-hide]') ?? routeBody.querySelector('.route-head > .link-button:last-of-type'))?.focus();
      },
      onSaveInterview(next,message) {
        if (!next) return {ok:false,message:'Не сохранено: проверь текст. Своих вопросов — до 30.'};
        if (new TextEncoder().encode(exportState(next)).length > 500_000) return {ok:false,message:'Записей слишком много. Удали старые ответы в «Мои ответы».'};
        if (!saveRouteState(next, store)) return {ok:false,message:'Браузер не сохранил ответ. Освободи место или разреши локальное хранение.'};
        const changedTrack = routeState.interview?.icuTrack !== next.interview?.icuTrack;
        routeState = next;
        if (changedTrack) rebuildRoute();
        return {ok:true,message};
      },
      onSaveMaterialVersion(input) { return {...persistApplication(saveMaterialVersion(routeState,input,today),'Новая версия сохранена. Прежние версии остались.'),id:input.id}; },
      onMarkMaterialSubmitted(id,versionId) { return persistApplication(markMaterialSubmitted(routeState,id,versionId,today),versionId?'Отправленная версия отмечена.':'Отметка отправки снята.'); },
      onRemoveMaterialVersion(id,versionId) { return persistApplication(removeMaterialVersion(routeState,id,versionId),'Версия удалена.'); },
      onRemoveMaterial(id) { return persistApplication(removeMaterial(routeState,id),'Материал и версии удалены.'); },
      onSaveDecision(input) { const response=persistApplication(saveDecision(routeState,input,today),'Ответ и условия сохранены.');if(response.ok)rebuildRoute();return response; },
      onSaveAfterSubmission(input) { const response=persistApplication(saveAfterSubmission(routeState,input,today),'Приглашение сохранено.');if(response.ok)rebuildRoute();return response; },
      onDecisionSaved(goalId,message) { routeStatus=message;applicationFocus=goalId;renderRouteView(); },
      onOfferCondition(goalId,id) { return persistApplication(toggleOfferCondition(routeState,goalId,id,today),'Отметка условия обновлена.'); },
      onSaveRecommenders(next,message) { return persistWork(next,message); },
      onRemoveDecision(goalId) { return persistApplication(removeDecision(routeState,goalId),'Запись об ответе удалена.'); },
      onOpenApplication(goalId) { applicationFocus=goalId;if(location.hash==='#route/applications')renderRouteView();else location.hash='route/applications'; },
      onSaveEssayVersion(goalId,item,text) {
        const old=applicationsOf(routeState).materials.find(material=>material.goalId===goalId&&material.sourceKey===item.id);
        return persistApplication(saveMaterialVersion(routeState,{id:old?.id??crypto.randomUUID(),versionId:crypto.randomUUID(),sourceKey:item.id,goalId,
          title:item.title,kind:'essay',prompt:item.prompt??'',sourceUrl:item.source?.url??'',text,url:'',note:'Сохранено из раздела эссе',experienceIds:old?.versions.at(-1).references.map(ref=>ref.experienceId)??[]},today),'Версия сохранена в «Материалах и ответах».');
      },
      onEssayVersionSaved(goalId,fieldId) {
        renderRouteView();const program=routeBody.querySelector(`[data-essay-program="${CSS.escape(goalId)}"]`),field=program?.querySelector(`[data-essay-field="${CSS.escape(fieldId)}"]`);
        if(program)program.open=true;if(field){field.open=true;field.querySelector('textarea')?.focus();}
      },
      onSaveSpotlight(goalId, input) { return persistPortfolio(saveSpotlight(routeState, goalId, input, today), 'Подборка сохранена.'); },
      onSavePortfolio(next,message) { return persistPortfolio(next,message); },
      onSaveExperience(input) { return persistPortfolio(saveExperience(routeState,input,today),'Опыт сохранён.'); },
      onRemoveExperience(id) { const entry=routeState.portfolio?.experiences.find(item=>item.id===id),response=persistPortfolio(removeExperience(routeState,id),'Опыт удалён. Результаты заданий сохранены.');if(response.ok&&entry)fullPlanView?.forgetLearningDrafts(entry);return response; },
      onSaveTaskOutcome(input) { return persistPortfolio(saveTaskOutcome(routeState,input,today),'Результат сохранён в «Моём плане».'); },
      onRemoveTaskOutcome(week,taskId) { return persistPortfolio(removeTaskOutcome(routeState,week,taskId),'Результат удалён. Галочка задания не изменилась.'); },
      onStartPortfolioWork(input) {
        const response=persistWork(startPortfolioWork(routeState,input,today),'Работа добавлена. Следующий шаг — на Главной, если есть место в плане.');
        return {...response,id:input.id};
      },
      onPausePortfolioWork(id,paused) { return persistWork(setPortfolioWorkPaused(routeState,id,paused,today),paused?'Работа на паузе. Записанные результаты сохранены.':'Работа продолжена. Проверь дела недели.'); },
      onPortfolioWorkStep(id,stepId) {
        const next=togglePortfolioWorkStep(routeState,id,stepId,today);
        if(!next)return {ok:false,message:'Сначала закончи или отложи учебную пробу и сохрани результат этого шага. Предыдущие шаги должны быть закончены, работа — снята с паузы.'};
        return persistWork(next,'Отметки шагов обновлены. Результаты сохранены.');
      },
      onFinishPortfolioWorkStep(id,stepId,input) {
        const next=finishWorkStep(routeState,id,stepId,input,today);
        if(!next)return {ok:false,message:'Не удалось сохранить. Запиши, что получилось, и проверь ссылку. Учебную пробу сначала закончи или отложи.'};
        return persistWork(next,'Результат сохранён, шаг закончен.');
      },
      onSavePortfolioBrief(id,input) { return persistWork(savePortfolioBrief(routeState,id,input,today),'Задача и время обновлены.'); },
      onSavePortfolioReview(id,input) { return persistWork(savePortfolioReview(routeState,id,input,today),'Самопроверка сохранена.'); },
      onPortfolioLearning(id,action,input) {
        const next=updatePortfolioLearning(routeState,id,action,input,today);
        if(!next)return {ok:false,message:'Не удалось сохранить. Заполни поля и выбери результат. Для доработки нужен изменённый текст или ссылка; иначе выбери сохранение решения. Хранятся до трёх проб и четырёх отзывов на работу.'};
        return persistWork(next,'Учебная запись сохранена.');
      },
      onOpenPortfolio(id) { portfolioFocus=id;if(location.hash==='#route')renderRouteView();else location.hash='route'; },
      // Главная после закрытия шага работы: показать следующее дело.
      onRedraw() {
        // Перерисовка заменяет узлы: человек остаётся на том же деле.
        const step = document.activeElement?.dataset?.step;
        renderRouteView();
        if (step) activeBody().querySelector(`[data-step="${CSS.escape(step)}"]`)?.focus();
      },
      getExamPlan: examForStep,
      stepMentor:stepMentor&&MENTOR_STEP_ON&&EXPLAIN_URL?{
        busyId:stepAsk.busyId,errors:stepAsk.errors,left:stepMentor.STEP_PER_DAY-stepMentor.stepUsage(localStorage,today),
        answerFor:step=>stepMentor.savedStepAnswer(localStorage,step.id,stepMentor.stepRequest({step,programs:stepProgramsOf(step),profile:readForm(form),deviceId:''})),
        async onAsk(step){
          if(stepAsk.busyId)return;
          stepAsk={busyId:step.id,errors:{}};renderRouteView();
          try{
            await stepMentor.askStepMentor({step,programs:stepProgramsOf(step),profile:readForm(form),today},{url:EXPLAIN_URL});
            stepAsk={busyId:null,errors:{}};countStep('mentor-step');
          }catch(error){stepAsk={busyId:null,errors:{[step.id]:stepMentor.STEP_ERRORS[error.kind]??stepMentor.STEP_ERRORS.model}};}
          renderRouteView();
          const box=activeBody().querySelector(`[data-step-mentor="${CSS.escape(step.id)}"]`);
          (box?.querySelector('button')??box?.querySelector('[tabindex="-1"]'))?.focus();
        },
      }:null,
      onStudyToggle(week, taskId) {
        routeState=toggleStudyTask(routeState,week,taskId,localDay());persistRoute();rebuildRoute();renderRouteView();
        const section=activeBody().querySelector(`[data-study-week="${CSS.escape(week)}"]`);
        if (section) section.open=true;
        activeBody().querySelector(`[data-study-task="${CSS.escape(taskId)}"] input`)?.focus();
      },
      onWeeklyToggle(week,taskId) {
        const task=routeState.weekPlan[week]?.find(item=>item.taskId===taskId);
        if(!task||task.archived)return;
        if (task.afterAction) {
          const next=setAfterSubmissionDone(routeState,task.programIds?.[0],task.afterAction,task.afterScope,!task.done);
          if (!next) { renderRouteView();return; }
          routeState=next;
        }
        if(task.kind==='portfolio'){
          const next=togglePortfolioWorkStep(routeState,task.experienceId,task.workStepId,today);
          if(!next){
            renderRouteView();
            const learning=activeBody().querySelector(`[data-learning-task="${CSS.escape(taskId)}"]`);
            if(learning){learning.querySelector('button')?.focus();return;}
            const box=activeBody().querySelector(`[data-task-outcome="${CSS.escape(taskId)}"]`);
            if(box){box.open=true;box.querySelector('[role="status"]').textContent='Сначала запиши и сохрани результат этого шага.';box.querySelector('textarea')?.focus();}
            return;
          }
          const response=persistPortfolio(next,'Шаг обновлён.');
          if(!response.ok){
            const box=activeBody().querySelector(`[data-task-outcome="${CSS.escape(taskId)}"]`);
            if(box){box.open=true;box.querySelector('[role="status"]').textContent=response.message;}
            return;
          }
        }
        routeState=toggleStudyTask(routeState,week,taskId,localDay());
        const wanted=routeState.weekPlan[week].find(item=>item.taskId===taskId).done;
        if(wanted)routeState.carryTasks=routeState.carryTasks.filter(item=>item.taskId!==taskId);
        if (task.routeId) {
          const step = route?.steps.find(item => item.id === task.routeId);
          const scoped = task.programIds?.length ? task.programIds : null;
          const done = scoped ? scoped.every(id => step && isStepDoneForGoal(step, id)) : step?.done;
          if (step && done !== wanted) routeState = toggleStep(routeState, step.id, localDay(), step.legacyIds,
            scoped ? { ...step, taskProgramIds: scoped } : step);
        }
        persistRoute();rebuildRoute();renderRouteView();
        activeBody().querySelector(`[data-week-task="${CSS.escape(taskId)}"] input`)?.focus();
      },
      async onMentorAsk(week,dates) {
        if(mentorAsk.busy)return;
        mentorAsk={busy:true,error:''};renderRouteView();
        try{
          // Одинаковые шаги для разных вузов («уточнить про 11-летнюю школу»)
          // наставнику без названия вуза не различить: добавляем короткие имена.
          const programsOf=task=>{const exam=task.code&&routeTracks?.[task.code]?.name;
            if(exam)return String(task.title).includes(exam)?'':exam;
            const step=task.routeId&&route?.steps.find(item=>item.id===task.routeId);
            const names=[...new Set((step?.members??[]).map(member=>String(member.name??'').split(' — ')[0].split(' (')[0]).filter(Boolean))];
            return names.length&&names.length<=3?names.join(', '):'';};
          await askMentor({week,dates,today,hoursPerWeek:routeState.hoursPerWeek,programsOf},{url:EXPLAIN_URL});
          mentorAsk={busy:false,error:''};countStep('mentor-asked');
        }catch(error){mentorAsk={busy:false,error:MENTOR_ERRORS[error.kind]??MENTOR_ERRORS.model};}
        renderRouteView();
        activeBody().querySelector('[data-mentor] button')?.focus();
      },
      onMentorApply(week,days) {
        for(const item of days)routeState=setTaskDay(routeState,week,item.taskId,item.day,today);
        persistRoute();rebuildRoute();renderRouteView();
        activeBody().querySelector('[data-mentor] [role="status"]')?.focus?.();
      },
      onTaskDay(week,taskId,day) {
        routeState=setTaskDay(routeState,week,taskId,day,today);persistRoute();rebuildRoute();renderRouteView();
        activeBody().querySelector(`[data-week-task="${CSS.escape(taskId)}"] select`)?.focus();
      },
      onSaveReadiness(audit,input) {
        const day = localDay();
        const active = weeklySnapshot?.personalPlan?.readiness?.find(item => item.goalId === audit.goalId
          && item.stage === audit.stage && item.sourceDay === audit.sourceDay && item.on === day);
        const next = saveReadinessCheck(routeState,active,input,day);
        return next ? persistPortfolio(next,'Отметки сохранены.')
          : {ok:false,message:'Не сохранилось. Обнови план и проверь поля.'};
      },
      onReview(taskIds) {routeState=reviewWeeks(routeState,today,taskIds);persistRoute();rebuildRoute();renderRouteView();},
      onWeekHours(hours) {
        const next = setStudyHours(routeState, hours);
        if (next.hoursPerWeek !== routeState.hoursPerWeek) {
          routeState = next;
          form.elements.hoursPerWeek.value = routeState.hoursPerWeek;
          persistRoute(); rebuildRoute(); renderRouteView();
        }
        activeBody().querySelector('[data-week-hours] select')?.focus();
      },
      onSchoolWeek(value) {
        routeState=setSchoolWeek(routeState,value);persistRoute();rebuildRoute();renderRouteView();
        const box=activeBody().querySelector('[data-school-week]');
        if(box){box.open=true;box.querySelector('button')?.focus();}
      },
      onPlanBudget(value) {
        routeState=setPlanBudget(routeState,value);persistRoute();rebuildRoute();renderRouteView();
        const box=activeBody().querySelector('[data-plan-budget]');
        if(box){box.open=true;box.querySelector('button')?.focus();}
      },
      onMock(code, score) {
        const next=recordMock(routeState,code,score,today);
        if (!next) return 'Проверь дату и шкалу балла.';
        routeState=next;persistRoute();rebuildRoute();renderRouteView();
        activeBody().querySelector(`[data-advice="${CSS.escape(code)}"]`)?.scrollIntoView({block:'nearest'});
        return 'Пробник сохранён.';
      },
      onExamPlan(code, patch, field) {
        routeState = setExamPlan(routeState, code, patch);
        persistRoute();
        rebuildRoute();
        renderRouteView();
        activeBody().querySelector(`[data-exam="${CSS.escape(code)}"] [data-field="${field}"]`)?.focus();
      },
      onChooseGoals() { openAnswer(); },
      onRemoveGoal(id) { plan.toggle(id); },
      onReplaceGoal(from, to) {
        if (!programById(to)) return false;
        const next = replaceGoal(routeState, from, to, goalChangeSource());
        if (!next.goals.includes(to) || routeState.goals.includes(to)) return false;
        routeState = next;
        persistRoute();
        location.hash = 'today';
        return true;
      },
      onAcknowledgeGoalChange() {
        routeState = acknowledgeGoalChange(routeState);
        persistRoute();
        renderRouteView();
        const title = activeBody().querySelector('h2');
        if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
      },
      onGoalStatus(id, status) {
        routeState = setGoalStatus(routeState, id, status, today);
        persistRoute();
        rebuildRoute();
        renderRouteView();
        activeBody().querySelector(`[data-goal="${CSS.escape(id)}"] select`)?.focus();
      },
      onToggle(stepId) {
        const step = route?.steps.find(step => step.id === stepId);
        routeState = toggleStep(routeState, stepId, localDay(), step?.legacyIds, step);
        persistRoute();
        rebuildRoute();
        renderRouteView();
        // Перерисовка заменяет узлы: возвращаем фокус на тот же шаг, иначе
        // с клавиатуры после каждой галочки человек оказывается в начале.
        activeBody().querySelector(`[data-step="${CSS.escape(stepId)}"]`)?.focus();
      },
      onPrint() {
        window.print();
      },
      async onParentReport(container) {
        const { mountParentReport } = await import('./today/parent-report-view.js');
        if (!container.isConnected || !route || !routeCtx) return;
        mountParentReport(container, {
          route, state: routeState, plan: weeklySnapshot.personalPlan, today,
          pages: details.programs, conditions: details.conditions,
          programs: Object.fromEntries(routeCtx.map(({ program }) => [program.id, program])),
        });
      },
      onCalendar() {
        if (!routeCtx) return 'Срок некуда добавить.';
        const urls = Object.fromEntries(routeCtx.map(context => [context.program.id, details.programs?.[context.program.id]?.applyUrl]));
        const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
        const plans=Object.fromEntries(route.steps.filter(step=>routeTracks[step.track]).map(step=>[step.id,examForStep(step)]));
        const { text, events } = buildEventsIcs([...fullPlanView.routeCalendarEvents(route,plans,routeTracks,urls,today),...studyCalendarEvents(routeState,today)], today, stamp);
        if (!events) return 'Подтверждённых или запланированных дат пока нет.';
        try {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
          link.download = 'nerio-marshrut.ics';
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          return `Календарь скачан: ${events} событий с напоминаниями за 7 и за 1 день. После изменений импортируй новый файл; проверь, не сохранил ли календарь старые события.`;
        } catch {
          return 'Браузер не дал скачать файл календаря.';
        }
      },
      onNeroOther() { neroProgram = ''; renderRouteView(); routeBody.querySelector('[data-nero-chat] textarea')?.focus(); },
      renderAccount() { const card = renderAccount(account, accountNote); accountNote = null; return card; },
      onExport: downloadRoute,
      async onImport(picked) {
        try {
          if (picked.size > 500_000) return 'Файл слишком большой для маршрута Nerio.';
          const text = await picked.text();
          const imported = importState(text);
          if (!imported) return 'Это не файл маршрута Nerio.';
          // Анкета есть только в новых файлах. Пустой не затираем заполненную.
          const answers = profileFromFile(text);
          const withAnswers = answers !== null && !isEmptyLocal({ profile: answers, route: null });
          if (!window.confirm(`Заменить текущие данные файлом? Цели, подготовка, портфолио, истории, сведения о школе, материалы заявки и ответы${withAnswers ? ', включая анкету,' : ''} будут заменены. Для резервной копии сначала скачай маршрут.`)) return 'Загрузка отменена. Текущие записи сохранены.';
          if (!saveRouteState(imported, store)) return 'Браузер не сохранил файл. Текущий маршрут не заменён.';
          clearDrafts();
          clearEssayDrafts();
          fullPlanView?.clearNotesDrafts();delete routeBody.dataset.notesView;
          applicationFocus=null;
          portfolioFocus=null;
          routeState = imported;
          if (withAnswers) {
            writeForm(form, answers);
            priority?.set(answers);
            if (profileReady(answers)) wizard?.end();
          }
          form.elements.hoursPerWeek.value=routeState.hoursPerWeek;
          persistRoute();
          await refreshRoute();
          refresh();
          return withAnswers ? 'Маршрут, портфолио, заявки и анкета загружены.' : 'Маршрут, портфолио и заявки загружены.';
        } catch {
          return 'Не получилось прочитать файл.';
        }
      },
      onClear() {
        routeState = clearProgress(routeState);
        persistRoute();
        rebuildRoute();
        renderRouteView();
        return 'Учебные отметки сброшены. Опыт, материалы заявки и ответы сохранены.';
      },
      onOpen(programId) {
        openProgram(programId);
      },
      onOpenRoute() {
        location.hash = plan.ids.length ? 'route/preparation' : 'route';
      },
      onStartWork() { location.hash = 'route/new'; },
      onStartProfile() { location.hash = 'profile'; },
      onOpenStep(id) { stepFocus = id; location.hash = 'route/preparation'; },
      onRetryHome() { if (indexFailed) location.reload(); else openRoute(); },
      onOpenToday() {
        location.hash = 'today';
      },
      async onRetry() {
        if (!routeData) {
          routeDataLoading = null;
          await loadRouteData();
        }
        for (const goalId of routeState.goals) {
          details.conditions[goalId] = undefined;
          forgetConditions(goalId);
        }
        await refreshRoute();
        routeStatus = routeData ? 'Попробовал ещё раз.' : 'Файл маршрута не загрузился: проверь интернет.';
        renderRouteView();
      },
      onStatus: showRouteStatus,
    },
  });
  if (!todayScreen.hidden) {
    rememberHome(homeView);
    if (justLogged || account.state().user || signedBefore()) {
      clearOfflineWeek(localStorage);
      if (homeView) {
        const note = document.createElement('p');
        note.className = 'route-detail';
        note.textContent = 'Неделя из аккаунта доступна только с интернетом.';
        todayBody.append(note);
      }
    }
    else if (homeView) saveOfflineWeek(localStorage, weeklySnapshot?.week,
      task => weekTaskTitle(task, { route, routeState }));
    else if (['start', 'choose'].includes(todayBody.dataset.stage)) clearOfflineWeek(localStorage);
  }
  if(typing){const input=routeBody.querySelector('[data-nero-chat] textarea');if(input){input.focus({preventScroll:true});input.setSelectionRange(...typing);}}
  // В «Моём пути» — только строки из данных маршрута, не тексты самого ученика.
  placeTip();
  if (todayScreen.hidden) fullPlanView.annotateTerms(routeBody, '.route-step, .route-detail, .route-warn');
  if(applicationFocus&&!routeLoading&&!routeScreen.hidden){
    const goal=routeBody.querySelector(`[data-application-goal="${CSS.escape(applicationFocus)}"]`);
    if(goal){goal.open=true;goal.scrollIntoView({block:'start'});goal.querySelector('summary')?.focus();applicationFocus=null;}
  }
  if (stepFocus && !routeLoading && !routeScreen.hidden) {
    const check = routeBody.querySelector(`[data-step="${CSS.escape(stepFocus)}"]`);
    for (let box = check?.closest('details'); box; box = box.parentElement.closest('details')) box.open = true;
    check?.scrollIntoView({ block: 'center', behavior: 'instant' });
    check?.focus({ preventScroll: true });
  }
  if(portfolioFocus&&!routeLoading&&!routeScreen.hidden){
    const entry=routeBody.querySelector(`[data-experience="${CSS.escape(portfolioFocus)}"]`);
    if(entry){entry.open=true;const training=entry.querySelector('[data-training]');if(training)training.open=true;(training??entry).scrollIntoView({block:'start'});(training??entry).querySelector('summary')?.focus();portfolioFocus=null;}
  }
}

// Перед печатью раскрываем подробности шагов: на бумаге закрытое
// раскрытие — это пропавший текст условия.
addEventListener('beforeprint', () => {
  if(document.body.classList.contains('is-parent-print')) return;
  for (const node of routeBody.querySelectorAll('details:not([data-parent-report])')) node.open = true;
});

const saved = loadProfile(localStorage);
writeForm(form, saved);
form.elements.hoursPerWeek.value=routeState.hoursPerWeek;

// Экран анкеты поднимается по переходу, а не за счёт Недели.
const box = document.getElementById('profile-box');
const finishButton = document.getElementById('show-results');
let priority, profileBox, wizard, previewModel, profileUiRequest;
function openProfileUI() {
  if (wizard) { showPriorityCounts(); return; }
  const status = document.getElementById('profile-load-status');
  status.hidden = false;
  if (profileUiRequest) return;
  box.inert = true;
  status.textContent = 'Загружаю анкету.';
  profileUiRequest = Promise.all([
    import('./catalog/priority.js'), import('./profile/steps.js'), import('./catalog/summary.js'),
  ]).then(([{setupPriority}, {setupWizard}, preview]) => {
    const profile = readForm(form);
    priority = setupPriority({ form, countriesNode: document.getElementById('priority-countries'),
      majorsNode: document.getElementById('priority-majors'), countries: [], onPick: () => refresh() });
    priority.set(profile);
    profileBox = setupProfileBox({ box, summary: document.getElementById('profile-summary-text'),
      button: finishButton, target: nodes.summaryNode }, profile);
    wizard = setupWizard({ box, form, progress: document.getElementById('wizard-progress'),
      progressLabel: document.getElementById('wizard-progress-label'), back: document.getElementById('wizard-back'),
      next: document.getElementById('wizard-next'), finish: finishButton, error: document.getElementById('wizard-error') });
    previewModel = preview;
    wizard.start();
    if (document.body.dataset.screen === 'profile') box.open = true;
    box.inert = false;
    status.hidden = true;
    status.textContent = '';
    showPriorityCounts();
    updatePreview();
  }, () => {
    profileUiRequest = null;
    status.textContent = 'Анкета не загрузилась. Открой вкладку ещё раз или обнови страницу.';
  });
}

if (bootWeek) persistRoute();
syncScreen();
document.documentElement.removeAttribute('data-known');
document.documentElement.removeAttribute('data-home');
document.documentElement.removeAttribute('data-signed');

// Слушатель на захвате, потому что обработчик из setupProfileBox сворачивает
// анкету безусловно, а при пропущенном обязательном она должна остаться.
finishButton.addEventListener('click', (event) => {
  if (!wizard || wizard.active && !wizard.canFinish()) {
    event.stopImmediatePropagation();
    return;
  }
  wizard.end();
  countStep('check-done', { today });
  location.hash = 'programs';
  syncScreen();
}, true);

function refreshCatalog(profile) {
  if (!catalogView) {
    catalogViewRequest ??= Promise.all([import('./catalog/render.js'), import('./catalog/filter-view.js')]).then(([view, filter]) => {
      catalogFilter = filter.setupCatalogFilter({ root: document.getElementById('catalog-tools'), resultsNode: nodes.resultsNode });
      catalogView = view;
      if (!answerScreen.hidden || !routeScreen.hidden) refreshCatalog(readForm(form));
    }, () => {
      catalogViewRequest = null;
      if (!answerScreen.hidden) screenStatus(nodes.resultsNode, 'Экран не загрузился. Обнови страницу.');
    });
    return;
  }
  if (indexLoading) return;
  cardsStale = Boolean(catalogView.renderResults(nodes, profile, programs, today, details)?.skippedCards);
  agendaStale = false;
}

function refresh(profile = readForm(form)) {
  const hours=Number(form.elements.hoursPerWeek.value);
  if (hours!==routeState.hoursPerWeek) { routeState=setStudyHours(routeState,hours);persistRoute(); }
  saveProfile(profile, store);
  profileBox?.update(profile);
  // Краткая сводка каталога тоже проверяет все программы. На Неделе она
  // невидима; пересчитаем, когда откроют каталог или встроенные сроки Плана.
  if (!answerScreen.hidden || !routeScreen.hidden) refreshCatalog(profile);
  else cardsStale = agendaStale = true;
  if (!programScreen.hidden) renderProgramView();
  // Маршрут строится из анкеты: поправил балл — маршрут и неделя другие.
  if (!routeScreen.hidden || !todayScreen.hidden) {
    rebuildRoute();
    renderRouteView();
  }
}

function startInitialDetails() {
  if (detailsStarted) return;
  detailsStarted = true;
  fetchDetails();
}

function fetchDetails() {
  const retrying = details.status === 'failed';
  details.status = 'loading';
  // Первый запрос не меняет состояние: повторно рисуем экран только при retry.
  if (retrying) refresh();
  return loadDetails()
    .then((data) => {
      details.programs = data.programs ?? {};
      details.status = 'ready';
    })
    .catch(() => {
      details.status = 'failed';
    })
    .then(() => {
      // «Мой план» показывает дела и плату за подачу — и то и другое берётся
      // из условий. Для отмеченных программ их надо попросить сразу, иначе
      // план был бы пустым до тех пор, пока карточку не раскроют. Обычно
      // отмеченных программ единицы.
      return Promise.all(plan.ids.filter((id) => details.programs[id]).map((id) => details.ensure(id)));
    })
    .then(() => refresh());
}

onProfileChange(form, (profile) => refresh(profile));

// Предварительное число под кнопками мастера. Считается с паузой после
// ввода: на телефоне 323 проверки на каждое нажатие клавиши заметны.
// «Посмотреть сейчас» видна, когда заполнено обязательное (profileReady):
// без него ответ показывает каталог без проверки, а не результат.
// Функции, а не константы: showScreen зовёт updatePreview раньше этих строк.
function updatePreview() {
  const preview = document.getElementById('wizard-preview');
  const profile = readForm(form);
  const show = document.body.dataset.screen === 'profile' && wizard?.active && programs.length > 0 && previewModel.hasAnswers(profile);
  preview.hidden = !show;
  if (!show) return;
  document.getElementById('wizard-preview-text').textContent = previewModel.previewLine(previewModel.previewCount(profile, programs, today), programs.length);
  document.getElementById('wizard-preview-open').hidden = wizard.last || !profileReady(profile);
}
let previewTimer = 0;
const schedulePreview = () => { clearTimeout(previewTimer); previewTimer = setTimeout(updatePreview, 200); };
form.addEventListener('input', schedulePreview);
form.addEventListener('change', schedulePreview);
for (const id of ['wizard-next', 'wizard-back', 'show-results']) document.getElementById(id).addEventListener('click', updatePreview);
// Тот же путь, что у главной кнопки: проверка полей, конец мастера, ответ.
document.getElementById('wizard-preview-open').addEventListener('click', () => finishButton.click());

// refresh() пишет профиль в хранилище, поэтому ключ снимается после него:
// иначе пустая анкета осталась бы лежать под тем же ключом.
document.getElementById('clear-profile').addEventListener('click', () => {
  // Стираем этот браузер, а не аккаунт: сначала выходим, чтобы пустая анкета не ушла в копию.
  clearOfflineWeek(localStorage);
  account.logout({ forget: true });
  session.set(FIRST_PATH_KEY, null);
  clearDrafts();
  clearEssayDrafts();
  fullPlanView?.clearNotesDrafts();delete routeBody.dataset.notesView;
  applicationFocus=null;
  portfolioFocus=null;
  const empty = emptyProfile();
  writeForm(form, empty);
  plan.ids = [];
  catalogFilter?.reset();
  refresh(empty);
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(PLAN_KEY);
    localStorage.removeItem(DONE_KEY);
    localStorage.removeItem(ROUTE_STATE_KEY);
    localStorage.removeItem(COUNT_KEY);
    localStorage.removeItem(COUNT_SINCE_KEY);
    localStorage.removeItem(TIPS_KEY);
    localStorage.removeItem(MENTOR_KEY);
    localStorage.removeItem(STEP_KEY);
    localStorage.removeItem(HOME_KEY);
    localStorage.removeItem(DIAGNOSTIC_KEY);
  } catch { /* приватный режим: стирать нечего */ }
  routeState = loadRouteState(localStorage);
  weeklySnapshot=null;
  routeBody.replaceChildren();todayBody.replaceChildren();programBody.replaceChildren();
  form.elements.hoursPerWeek.value=routeState.hoursPerWeek;
  route = null;
  routeCtx = null;
  currentStudy = null;
  routeTracks = {};
  routeDocuments = {};
  routeStatus = '';
  box.open = true;
  location.hash = 'today';
  wizard?.start();
  updatePreview();
  syncScreen();
  document.getElementById('clear-status').textContent = 'Анкета стёрта с этого устройства.';
});

// Список программ не приехал: без него ответа нет. Человек видит, что
// случилось и что делать, а не сырой текст исключения. Блок стоит вне
// узлов, которые перерисовывает refresh(), поэтому его не сотрёт ввод в анкете.
function showLoadError() {
  const box = document.createElement('div');
  box.className = 'state-error';
  box.setAttribute('role', 'alert');
  const text = document.createElement('p');
  text.textContent = 'Не удалось загрузить список программ. Проверь интернет и попробуй ещё раз.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'button button-small';
  retry.textContent = 'Попробовать ещё раз';
  retry.addEventListener('click', () => location.reload());
  box.append(text, retry);
  document.querySelector('main').prepend(box);
}

// Без сети сайт открывается из копии, сохранённой при прошлом заходе. Сроки
// в ней могли устареть, поэтому об этом сказано прямо.
const offlineNote = document.getElementById('offline');
const showOffline = () => { offlineNote.hidden = navigator.onLine; };
window.addEventListener('online', showOffline);
window.addEventListener('offline', showOffline);
showOffline();

// Переезд: пока старый адрес не перенаправляет, зовём забрать файл. Записи
// этого браузера на новый адрес сами не попадут.
if (showMoveNotice({ host: location.host, empty: isEmptyLocal({ profile: loadProfile(localStorage), route: loadRouteState(localStorage) }) })) {
  const note = document.getElementById('moved');
  const link = document.createElement('a');
  link.href = `${SITE_ORIGIN}/#me`;
  link.textContent = SITE_HOST;
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'button button-small';
  save.textContent = 'Скачать мой план';
  const done = document.createElement('span');
  save.addEventListener('click', () => { done.textContent = ` ${downloadRoute()}`; });
  const text = document.createElement('p');
  text.append('Nerio переехал на ', link, '. Записи из этого браузера сами туда не перейдут: скачай файл и загрузи его там в «Я» → «Загрузить маршрут».');
  note.append(text, save, done);
  note.hidden = false;
}
// На старом адресе кнопка Google ведёт на новый: иначе вход не завершится.
for (const link of document.querySelectorAll('a[data-google]')) link.setAttribute('href', loginHref(location.host));
let essayAccount = null;
function onAccount() {
  const state = account.state();
  if (bootWeek && state.user) {
    // Учётная запись появилась после проверки гостя в отдельном входе.
    bootWeek = null;
    route = routeCtx = currentStudy = weeklySnapshot = routeData = null;
    loadCatalogue();
  }
  const nextEssayAccount = state.user?.id ?? null;
  if (essayAccount !== nextEssayAccount) {
    clearEssayDrafts();
    globalThis.__nerioWeekPreview?.clear();
  }
  essayAccount = nextEssayAccount;
  if (justLogged || state.user || signedBefore()) {
    clearOfflineWeek(localStorage);
    globalThis.__nerioWeekPreview?.clear();
  }
  tabbar.setUser(state.user);
  paintLogin(document, state, { known: accountKnown, hint: justLogged || signedBefore() });
  if (!authScreen.hidden) renderAuth();
  leaveAuth(state);
  // Ответ сервера меняет и Главную: что ждать, кого звать войти.
  const unchangedGuest = bootWeek && !state.user && state.enabled === guestEnabled;
  if (location.hash === '' && !unchangedGuest) syncScreen();
  if (!todayScreen.hidden && !unchangedGuest && !typing()) renderRouteView();
}
account.subscribe(onAccount);
document.addEventListener('click', ({ target }) => {
  // «Войти» в шапке раздела: после входа вернём туда же.
  if (target.closest?.('[data-login-open]')) session.set(LOGIN_BACK_KEY, ['landing', 'auth'].includes(document.body.dataset.screen) ? null : location.hash);
  if (target.closest?.('[data-google]')) session.set(LOGIN_FROM_KEY, location.hash);
  if (target.closest?.('[data-guest]')) authNote = null;
});
onAccount();
account.start().then(() => {
  accountKnown = true;
  onAccount();
});
// Вернулся на вкладку — свериться с другим устройством; уходит — сразу
// отправить сделанное, не дожидаясь паузы.
let checkedAt = Date.now();
const checkAccount = () => {
  if (document.hidden || Date.now() - checkedAt < 3000) return;
  checkedAt = Date.now();
  account.start();
};
document.addEventListener('visibilitychange', () => { if (document.hidden) account.sync(); else checkAccount(); });
window.addEventListener('focus', checkAccount);
window.addEventListener('pageshow', (event) => { if (event.persisted) checkAccount(); });
window.addEventListener('online', () => account.start());
window.addEventListener('storage', ({ key, storageArea }) => { if (storageArea === localStorage) account.changed(key); });
if ('serviceWorker' in navigator) {
  const install = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
  if(document.readyState === 'complete') install();
  else window.addEventListener('load', install, {once:true});
}

function showPriorityCounts() {
  if (!priority || indexLoading || indexFailed || priorityCountsReady) return;
  priorityCountsReady = true;
  priority.setCountries(
    [...new Set(programs.map((program) => program.hostCountry).filter(Boolean))].sort(),
    programs,
  );
  priority.setMajorCounts(programs);
  // Выбранная раньше страна могла пропасть из данных — например, программу
  // сняли. Об этом надо сказать: молча потерять выбор человека нельзя.
  const lost = priority.lost();
  const lostNote = document.getElementById('priority-lost');
  if (lost.length) {
    lostNote.textContent = `Из выбранного больше нет в данных: ${lost.join(', ')}. Убери его из приоритетов или выбери заново.`;
    lostNote.hidden = false;
  }
}

const onPlanScreen = () => !routeScreen.hidden || !todayScreen.hidden;
// Пакетов хватает для полной Недели с её формами. Каталог и его общий
// файл деталей не занимают сеть до кадра со всеми делами.
function loadCatalogue() {
  if (catalogueRequest) return catalogueRequest;
  const fromPacket = Boolean(bootWeek);
  if (!fromPacket) globalThis.__nerioFastWeek?.legacyData();
  catalogueRequest = loadIndex().then((index) => {
    indexLoading = false;
    sourcePrograms = index.programs ?? [];
    programs = withDeadlineTiming(sourcePrograms, { now: calendarInstant, timeZone: calendarZone });
    if (bootWeek) {
      bootWeek = null;
      routeData = null;
      for (const id of routeState.goals) delete details.conditions[id];
    }
    refreshCalendar();
    updatePreview();
    if (!landingScreen.hidden) renderLanding();
    if (document.body.dataset.screen === 'profile') showPriorityCounts();
    const firstWeek = !todayScreen.hidden;
    if (!firstWeek || document.hidden || fromPacket) startInitialDetails();
    const detailsFallback = firstWeek && !detailsStarted ? setTimeout(startInitialDetails, 1600) : null;
    return loadRouteData().then(() => {
      if (firstWeek && !fromPacket) {
        const startDetails = () => {
          if (document.hidden) return;
          requestAnimationFrame(() => {
            if (detailsFallback !== null) clearTimeout(detailsFallback);
            setTimeout(startInitialDetails, 0);
          });
        };
        if (onPlanScreen()) return openRoute().finally(startDetails);
        startDetails();
      } else if (onPlanScreen()) openRoute();
    });
  }).catch(() => {
    indexLoading = false;
    indexFailed = true;
    if (bootWeek && !todayScreen.hidden) {
      const backup = weeklySnapshot?.personalPlan?.backup;
      if (backup?.status === 'pending') {
        weeklySnapshot.personalPlan.backup = { status:'unavailable', reason:'Каталог не открылся. Сверь запасные программы, когда появится связь.' };
        if (!typing()) renderRouteView();
      }
    } else {
      showLoadError();
      if (onPlanScreen()) renderRouteView();
    }
  });
  return catalogueRequest;
}

if (bootWeek && !document.hidden) {
  const soon = setTimeout(loadCatalogue, 300);
  requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(soon); loadCatalogue(); }));
} else loadCatalogue();

// Открытая вкладка пересчитывает неделю и статус срока после смены дня,
// возвращения с фона или наступления точного объявленного момента.
function refreshCalendar() {
  const now = Date.now(), next = localDay(now), zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const moments = sourcePrograms.flatMap(deadlineInstants);
  const crossed = moments.some(stamp => (calendarInstant >= stamp) !== (now >= stamp));
  const future = Math.min(...moments.filter(stamp => stamp > now));
  clearTimeout(deadlineTimer);
  if (Number.isFinite(future) && future - now <= 2147483647) deadlineTimer = setTimeout(refreshCalendar, future - now);
  calendarInstant = now;
  if (next === today && zone === calendarZone && !crossed) return;
  today = next;
  calendarZone = zone;
  programs = withDeadlineTiming(sourcePrograms, { now, timeZone: zone });
  if (routeCtx) routeCtx = routeCtx.map(context => ({ ...context, program: programById(context.program.id) ?? context.program }));
  rebuildRoute();
  cardsStale = true;
  if (!todayScreen.hidden || !routeScreen.hidden) renderRouteView();
  else if (!answerScreen.hidden) buildCards();
  else if (!programScreen.hidden) renderProgramView();
  else if (!landingScreen.hidden) renderLanding();
  updatePreview();
}
for (const name of ['focus', 'pageshow']) window.addEventListener(name, refreshCalendar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshCalendar(); });
setInterval(refreshCalendar, 15000);

// Счёт «вернулся через неделю»: скрипт статистики Vercel грузится после этого
// модуля, поэтому ждём загрузки страницы.
const beacon = createBeacon({ base: COUNTERSCALE_URL, site: COUNTERSCALE_SITE, location: window.location, request: (url, options) => window.fetch(url, options) });
if (beacon) {
  addCounter(beacon.step);
  beacon.visit(document.referrer);
}
if(document.readyState === 'complete') countReturn({ today });
else window.addEventListener('load', () => countReturn({ today }), { once: true });
