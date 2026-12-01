import { loadProfile, saveProfile, emptyProfile, profileReady, STORAGE_KEY } from './profile/profile.js';
import { readForm, writeForm, onProfileChange, setupProfileBox } from './profile/form.js';
import { setupWizard } from './profile/steps.js';
import { setupCatalogFilter } from './catalog/filter-view.js';
import { setupBarHide } from './shell/barscroll.js';
import { setupTabbar } from './shell/tabbar.js';
import { setupAiFab } from './nero/ai-fab.js';
import { setupPriority } from './catalog/priority.js';
import { loadIndex, loadDetails, loadConditions, loadRuleNotes, loadRoute, loadTrack, loadDocument, loadEssaySpec, forgetConditions } from './shell/data.js';
import { renderResults } from './catalog/render.js';
import { countStep, countReturn, COUNT_KEY, COUNT_SINCE_KEY } from './lib/count.js';
import { TIPS_KEY, readSeen, markSeen, tipFor, renderTip } from './shell/screen-tips.js';
import { MENTOR_KEY, MENTOR_PER_DAY, MENTOR_ERRORS, askMentor, mentorUsage, savedMentorPlan } from './nero/mentor.js';
import { STEP_KEY, STEP_PER_DAY, STEP_ERRORS, askStepMentor, stepUsage, stepRequest, savedStepAnswer } from './nero/mentor-step.js';
import { PLAN_KEY, DONE_KEY, buildEventsIcs } from './catalog/plan.js';
import { scheduleRoute, routeCalendarEvents } from './catalog/agenda.js';
import { loadRouteState, saveRouteState, setGoals, toggleStep, clearProgress, exportState, importState, ROUTE_STATE_KEY, reconcileProgress, MAX_GOALS, setExamPlan, setStudyHours, recordMock, toggleStudyTask, setGoalStatus, toggleDismissed, hideBalance } from './route/route-state.js';
import { examPlan } from './exams/exam-plan.js';
import { buildStudyPlan } from './exams/study-plan.js';
import { prepareCurrentWeek,reviewWeeks,setTaskDay,studyCalendarEvents } from './today/weekly.js';
import { parentReport,printParentReport } from './today/parent-report.js';
import { planCost } from './catalog/cost.js';
import { buildCombinedRoute } from './route/route-combined.js';
import { renderRoute } from './route/route-view.js';
import { createAccount, SYNC_META_KEY } from './account/account.js';
import { renderAccount, loginNote } from './account/account-view.js';
import { ABOUT, LOGIN_BACK_KEY, LOGIN_FROM_KEY, isAuth, isLanding, afterLogin, paintAuth, paintLogin } from './account/login-entry.js';
import { paintWelcome } from './start/welcome-view.js';
import { paintLanding } from './start/landing-view.js';
import { interviewLive } from './application/interview-view.js';
import { EXPLAIN_URL, MENTOR_ON, MENTOR_STEP_ON } from './lib/config.js';
import { renderToday } from './today/today-view.js';
import { renderProgram, programRow } from './catalog/program-view.js';
import { annotateTerms } from './guide/glossary-view.js';
import { saveExperience, removeExperience, saveTaskOutcome, removeTaskOutcome, finishWorkStep, startPortfolioWork, setPortfolioWorkPaused,
  togglePortfolioWorkStep, savePortfolioBrief, savePortfolioReview, updatePortfolioLearning } from './portfolio/portfolio.js';
import { clearPortfolioDrafts } from './portfolio/portfolio-view.js';
import { forgetLearningDrafts } from './portfolio/portfolio-learning-view.js';
import { saveMaterialVersion,markMaterialSubmitted,removeMaterialVersion,removeMaterial,saveDecision,toggleOfferCondition,removeDecision,applicationsOf } from './application/application.js';
import { clearApplicationDrafts } from './application/application-view.js';
import { clearApplicationNotesDrafts } from './application/application-notes-view.js';
import { saveSpotlight } from './portfolio/spotlight.js';
import { hasPreparationGoals } from './lib/goal-status.js';
import { renderStart, renderStartGuide, startWork } from './start/start-view.js';
import { previewCount, previewLine, hasAnswers } from './catalog/summary.js';
import { renderCountry, renderCountries } from './catalog/country-view.js';
import { toInternal, homeHash } from './shell/routes.js';

// Аккаунт: без входа ничего не отправляется. store — тот же localStorage,
// но запись плана или анкеты после входа уходит и в аккаунт.
const account = createAccount({ storage: localStorage, apply: showAccountData, busy: typing,
  fresh: new URLSearchParams(location.search).get('login') === 'ok' });
const store = account.storage;
let accountNote = loginNote(location.search);
// Вход начат с экрана аккаунта — на него и возвращаем: там видно, что вышло.
const session = {
  get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value); } catch { /* вернёмся в «Я» */ } },
};
// Раньше здесь входили: пока сервер не ответил, не предлагаем войти снова.
const signedBefore = () => { try { return JSON.parse(localStorage.getItem(SYNC_META_KEY) ?? 'null')?.on === true; } catch { return false; } };
let accountKnown = false;
let authNote = null;
if (new URLSearchParams(location.search).has('login')) {
  const rest = new URLSearchParams(location.search);
  const from = session.get(LOGIN_FROM_KEY);
  session.set(LOGIN_FROM_KEY, null);
  if (isAuth(from) && rest.get('login') !== 'ok') authNote = accountNote;
  rest.delete('login');
  history.replaceState(null, '', location.pathname + (rest.size ? `?${rest}` : '') + (isAuth(from) ? from : location.hash));
}
const form = document.getElementById('profile');
const today = new Date().toISOString().slice(0, 10);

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
const startScreen = document.getElementById('start');
const landingScreen = document.getElementById('landing');
const authScreen = document.getElementById('auth');
const welcomeScreen = document.getElementById('first-steps');
let guidedStart=false;
try { guidedStart=sessionStorage.getItem('nerio-guided-start')==='1'; } catch { /* подсказки доступны и без хранилища */ }

function setGuidedStart(active){
  guidedStart=active;document.body.dataset.guided=String(active);
  try{if(active)sessionStorage.setItem('nerio-guided-start','1');else sessionStorage.removeItem('nerio-guided-start');}catch{ /* режим на время этой страницы */ }
  updateStartGuide();
}
function updateStartGuide(){
  document.body.dataset.guided=String(guidedStart);
  document.body.dataset.guideStep=guidedStart&&location.hash==='#route/new'?'work':'';
  const guide=document.getElementById('start-guide');
  renderStartGuide(guide,{active:guidedStart,screen:document.body.dataset.screen,workPath:location.hash==='#route/new',onExit:()=>setGuidedStart(false)});
  const tip=document.getElementById('screen-tip');
  if(tip)renderTip(tip,tipFor(document.body.dataset.screen,{hasPlan:routeState.goals.length>0,guided:!guide.hidden,seen:readSeen()}),(key)=>markSeen(key));
  placeTip();
}
// В «Моём пути» подсказка стоит под первым делом (на «Сегодня») или под
// плитками этапов (в «Подготовке»), а не над ними: первое дело должно быть на первом экране. Перед перерисовкой её возвращаем на место,
// иначе она удалилась бы вместе со старым содержимым.
function parkTip(){const tip=document.getElementById('screen-tip');if(tip&&(todayBody.contains(tip)||routeBody.contains(tip)))document.getElementById('start-guide').after(tip);}
function placeTip(){const tip=document.getElementById('screen-tip'),slot=todayScreen.hidden?routeBody.querySelector('.route-phases'):todayBody.querySelector('.today-now');if(!tip)return;if(slot)slot.after(tip);else parkTip();}
function renderStartView(){
  const work=startWork(routeState);
  renderStart(startScreen,{state:routeState,programs,hasTask:Boolean(work&&weeklySnapshot?.week.tasks.some(task=>!task.done&&task.experienceId===work.id)),handlers:{
    onCatalog(){location.hash='programs';},onProfile(){location.hash='profile';},onWork(){location.hash='route/new';},
    onFinish(){
      const entry=startWork(routeState),planned=entry&&weeklySnapshot?.week.tasks.some(task=>!task.done&&task.experienceId===entry.id);
      setGuidedStart(false);
      if(planned)location.hash=`today/work/${encodeURIComponent(entry.id)}`;
      else if(entry){portfolioFocus=entry.id;location.hash='route';}
      else location.hash='today';
      window.scrollTo({top:0,behavior:'instant'});
    },onSkip(){setGuidedStart(false);location.hash='programs';},
  }});
}
// Маршрут и «Сегодня» питаются одним состоянием; фокус после перерисовки
// возвращаем на том экране, который сейчас открыт.
const activeBody = () => (todayScreen.hidden ? routeBody : todayBody);

// Анкета меняет только персональную проверку. Навигация и работы доступны всем.
let finished = false;

// Вводная фраза нужна тому, кто пришёл впервые. Когда анкета готова, она
// только отодвигает ответ вниз: на телефоне это пять строк до первого слова.
const lead = document.querySelector('.lead');

function showScreen(name) {
  const previous=document.body.dataset.screen;
  document.body.dataset.screen = name;
  startScreen.hidden=name!=='start';
  landingScreen.hidden = name !== 'landing';
  authScreen.hidden = name !== 'auth';
  welcomeScreen.hidden = name !== 'welcome';
  if (name === 'welcome') renderWelcome();
  if (name === 'landing') renderLanding();
  if (name === 'auth') renderAuth(previous !== 'auth');
  if(name==='start'){
    setGuidedStart(true);renderStartView();
    if(routeState.goals.length||startWork(routeState))openRoute().then(()=>{if(!startScreen.hidden)renderStartView();});
  }
  // В «Мой путь» с целью в плане можно прийти и нижней панелью, минуя кнопку
  // «Перейти к делам»: подсказка «Шаг 1 — выбери программу» тогда уже неправда.
  if(name==='today'&&guidedStart&&routeState.goals.length)setGuidedStart(false);
  updateStartGuide();
  // Уходя на экран программы, запоминаем место в списке: назад человек
  // возвращается к тому же вузу, а не в начало трёхсот строк.
  if (name === 'program' && !answerScreen.hidden) answerScroll = window.scrollY;
  const back = name === 'answer' && answerScreen.hidden;
  answerScreen.hidden = name !== 'answer';
  programScreen.hidden = name !== 'program';
  routeScreen.hidden = name !== 'route';
  todayScreen.hidden = name !== 'today';
  document.getElementById('profile-box').hidden = name !== 'profile';
  document.getElementById('profile-intro').hidden = name !== 'profile';
  if (name === 'profile') {
    document.getElementById('profile-box').open = true;
    if (!wizard.active) { wizard.start(); requestAnimationFrame(updatePreview); }
  }
  if (name === 'answer') buildCards();
  if (name === 'program') renderProgramView();
  if (back && answerScroll) requestAnimationFrame(() => window.scrollTo({ top: answerScroll, behavior: 'instant' }));
  if (name === 'route' || name === 'today') openRoute();
  if (lead) lead.hidden = true;
  tabbar.show(name !== 'landing' && name !== 'auth');
  tabbar.sync();
  if(guidedStart&&previous!==name)requestAnimationFrame(()=>window.scrollTo({top:0,behavior:'instant'}));
}

let answerScroll = 0;
const PROGRAM_PREFIX = '#program/';

function screenFromHash() {
  if (location.hash === '#start') return 'start';
  if (isAuth(location.hash)) return 'auth';
  if (location.hash === '#welcome') return 'welcome';
  if (isLanding(location.hash, owned())) return 'landing';
  if (location.hash === '#route' || location.hash.startsWith('#route/')) return 'route';
  if (location.hash === '#profile') return 'profile';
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

// Что уже есть в этом браузере.
function owned() {
  return { hasGoals: routeState.goals.length > 0, hasWorks: Boolean(routeState.portfolio?.experiences?.length), hasAnswers: profileReady(readForm(form)) };
}
function renderLanding() {
  const { hasAnswers, hasGoals, hasWorks } = owned();
  paintLanding(landingScreen, { programs, today, done: hasAnswers, planned: hasGoals || hasWorks });
}
function renderWelcome() { paintWelcome(welcomeScreen, { user: account.state().user, ...owned() }); }
function renderAuth(opened = false) {
  const state = account.state();
  paintAuth(authScreen, location.hash, { note: authNote, waiting: Boolean(state.user) || (!accountKnown && signedBefore()), off: accountKnown && !state.enabled });
  if (opened) window.scrollTo({ top: 0, behavior: 'instant' });
}
// Вошедшему лендинг и экран входа не нужны: ведём к плану, списку или анкете.
function leaveAuth(state) {
  // «О Nerio» человек открыл сам: с него не уводим.
  if (location.hash === ABOUT) return;
  if (document.body.dataset.screen !== 'landing' && document.body.dataset.screen !== 'auth') return;
  const to = afterLogin(state, { back: session.get(LOGIN_BACK_KEY), ...owned() });
  if (!to) return;
  session.set(LOGIN_BACK_KEY, null);
  if (to === '#welcome') setGuidedStart(true);
  history.replaceState(null, '', toInternal(to));
  syncScreen();
}

// Новые адреса (#plan, #me, #check) подменяются нынешними внутренними до выбора экрана.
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
  if (location.hash === '#countries') { renderCountries(programBody, { programs, loading }); return; }
  if (location.hash.startsWith('#country/')) {
    let code = '';
    try { code = decodeURIComponent(location.hash.slice('#country/'.length)); } catch { /* битая ссылка — пустая страна */ }
    const profile = readForm(form);
    renderCountry(programBody, { code, programs, profile, guest: !profileReady(profile), today, loading });
    return;
  }
  const id = programIdFromHash();
  const program = programs.find((item) => item.id === id);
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

const catalogFilter = setupCatalogFilter({
  root: document.getElementById('catalog-tools'),
  resultsNode: document.getElementById('results'),
});
setupBarHide(document.querySelector('.catalog-bar'));

// Нижняя панель вкладок (телефон). Экраны переключаются адресом, как и кнопками.
const tabbar = setupTabbar({
  bar: document.getElementById('tabbar'),
  hash: () => location.hash,
  watch: document.getElementById('catalog-tools'),
  // С выбранной целью «Мой путь» открывается на «Сегодня», без цели — на портфолио.
  home: () => (plan.ids.length ? 'plan' : null),
  go(name) {
    // Сразу внутренний адрес: повторное нажатие на ту же вкладку не кладёт запись в историю.
    if (name === 'plan') location.hash = toInternal(plan.ids.length ? '#plan' : '#plan/materials').slice(1);
    else if (name === 'me') location.hash = toInternal('#me').slice(1);
    else location.hash = 'programs';
    window.scrollTo({ top: 0 });
  },
});

// «Спросить Nero»: одна кнопка с чатом и быстрыми кнопками, сама следит за экраном.
// Чату нужны только id целей и дела недели; анкета, имя и баллы не уходят.
setupAiFab({ fab: document.getElementById('ai-fab'), panel: document.getElementById('ai-panel'), programBody, todayBody, routeBody,
  enabled: Boolean(EXPLAIN_URL), mentorOn: MENTOR_ON, chatContext: () => ({ goalIds: routeState.goals, week: weeklySnapshot?.week ?? null, today }) });

// План живёт отдельно от анкеты: анкету можно поправить, не потеряв отмеченное.
let routeState = loadRouteState(localStorage);
let weeklySnapshot=null;
// Наставник: идёт ли вопрос и чем кончился последний. Сам ответ лежит в localStorage.
let mentorAsk={busy:false,error:''};
// Наставник у шага маршрута: какой шаг сейчас спрашивают и ошибка по шагу.
let stepAsk={busyId:null,errors:{}};
let routeEssays={};
const plan = {
  ids: [...routeState.goals],
  limit: MAX_GOALS,
  toggle(id) {
    const adding=!plan.ids.includes(id);
    routeState = setGoals(routeState, plan.ids.includes(id)
      ? plan.ids.filter(goal => goal !== id) : [...plan.ids, id]);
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
    if(guidedStart&&adding){location.hash='start';window.scrollTo({top:0});}
  },
  get guided(){return guidedStart;},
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
  onOpenRoute: () => { location.hash = 'route'; },
  // Список не на экране — карточки не пересобираем (см. renderResults).
  skipCards: () => answerScreen.hidden && !forceCards,
};

// Карточки списка отстали от анкеты, пока его не было на экране.
let cardsStale = false;
let forceCards = false;
function buildCards() {
  if (!cardsStale) return;
  forceCards = true;
  try { refresh(); } finally { forceCards = false; }
}

const syncScreen = () => showScreen(screenFromHash());
// Новая страница каталога (программа, страна, список стран) открывается сверху, а не с места прошлой.
addEventListener('hashchange', () => {
  syncScreen();
  if (/^#(program\/|country\/|countries$)/.test(location.hash)) window.scrollTo({ top: 0, behavior: 'instant' });
});

document.getElementById('show-results').addEventListener('click', () => {
  if (location.hash === '#programs') openAnswer();
});

// Шапка обещает, что данные никуда не уходят. Пока объяснялка выключена,
// это правда; когда включена, единственное исключение называется здесь же.
if (EXPLAIN_URL) {
  if (lead) lead.append(' Кнопка «Nero: объяснить» отправляет только причины по одной программе.');
}

let programs = [];
let indexLoading = true;

// programs — лёгкие детали по всем программам; conditions — условия тех,
// которые уже раскрывали. Значение null значит «файл не приехал»: это не то
// же самое, что «условий нет», и карточка их различает (js/catalog/card-model.js).
const details = {
  status: 'loading',
  programs: {},
  conditions: {},
  ruleNotes: {},
  retry: fetchDetails,
  // Возвращает промис, по которому карточка перерисовывает себя: файл
  // условий едет по требованию, а не вместе со всеми деталями.
  ensure(id) {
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
let routeLoading = false;
let routeRequest = 0;

const programById = (id) => programs.find((program) => program.id === id);

function loadRouteData() {
  if (!routeDataLoading) {
    routeDataLoading = loadRoute()
      .then((data) => { routeData = data; })
      .catch(() => { routeData = null; });
  }
  return routeDataLoading;
}

function persistRoute() {
  plan.ids = [...routeState.goals];
  saveRouteState(routeState, store);
}

// Данные пришли из аккаунта или из соседней вкладки и уже лежат в хранилище.
// План заменён целиком — проще и надёжнее открыть страницу заново.
async function showAccountData({ reset }) {
  if (reset) {
    clearPortfolioDrafts();
    clearApplicationDrafts();
    clearApplicationNotesDrafts();
    // Следы прежнего плана: старые ключи маршрута и ответы наставника по нему.
    if (reset === 'account') for (const key of [PLAN_KEY, DONE_KEY, MENTOR_KEY, STEP_KEY]) localStorage.removeItem(key);
    location.reload();
    return 'reload';
  }
  routeState = loadRouteState(localStorage);
  plan.ids = [...routeState.goals];
  const profile = loadProfile(localStorage);
  writeForm(form, profile);
  priority.set(profile);
  form.elements.hoursPerWeek.value = routeState.hoursPerWeek;
  await refreshRoute();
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
    renderRouteView();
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
  const loaded = await Promise.all(codes.map((code) => loadTrack(code)));
  codes.forEach((code, index) => { if (loaded[index]) routeTracks[code] = loaded[index]; });
  await Promise.all(selected.map(program => details.ensure(program.id)));
  const docCodes = [...new Set(selected.flatMap(program => (details.conditions[program.id] ?? [])
    .flatMap(condition => [condition.doc, ...(condition.docExtras ?? []).map(extra => extra.code)]).filter(Boolean)))];
  const documents = await Promise.all(docCodes.map(loadDocument));
  docCodes.forEach((code, index) => { if (documents[index]) routeDocuments[code] = documents[index]; });
  const essayIds=selected.filter(program=>preparedEntry(program.id)?.hasEssays).map(program=>program.id);
  const essaySpecs=await Promise.all(essayIds.map(loadEssaySpec));
  if (ticket !== routeRequest || ids.join(',') !== routeState.goals.join(',')) return;
  routeEssays=Object.fromEntries(essayIds.map((id,index)=>[id,essaySpecs[index]]));
  routeCtx = selected.map(program => ({ program, conditions: details.conditions[program.id] ?? null, prepared: preparedEntry(program.id), page: details.programs?.[program.id] ?? null }));
  rebuildRoute();
  routeState = reconcileProgress(routeState, route.steps);
  if (routeState.migrationNotice) {
    const remaining = Object.keys(routeState.done).filter(id => !route.steps.some(step => step.id === id));
    routeStatus = remaining.length
      ? 'Часть старых отметок пока не сопоставлена. Они сохранены в файле маршрута; проверь прогресс.'
      : 'Старые отметки перенесены. Даты старых выполнений неизвестны.';
    delete routeState.migrationNotice;
  }
  persistRoute();
  rebuildRoute();
}

function rebuildRoute() {
  if (!routeCtx) {
    route = null;
    weeklySnapshot=prepareCurrentWeek(routeState,{steps:[],week:[]},null,today);
    // Цели есть, а маршрут ещё грузится: пустая неделя — только на экран. Запись
    // стёрла бы задачи и назначенные им дни.
    if(!routeState.goals.length&&exportState(routeState)!==exportState(weeklySnapshot.state)){routeState=weeklySnapshot.state;persistRoute();}
    return;
  }
  if (!routeState.studyStarted) { routeState = { ...routeState, studyStarted: today }; persistRoute(); }
  route = buildCombinedRoute({
    contexts: routeCtx,
    profile: readForm(form),
    today,
    tracks: routeTracks,
    documents: routeDocuments,
    state: routeState,
  });
  const plans=Object.fromEntries(route.steps.filter(step=>routeTracks[step.track]).map(step=>[step.id,examForStep(step)]));
  route=scheduleRoute(route,plans,routeDocuments,today);
  route.tracksLoaded=routeCtx.every(context=>(context.prepared?.tests??[]).every(code=>Boolean(routeTracks[code])));
  const preparing=hasPreparationGoals(route,routeState),routine=preparing?route:{...route,steps:[],week:[]};
  const study=buildStudyPlan({steps:routine.steps,tracks:routeTracks,plans,state:routeState,today});
  weeklySnapshot=prepareCurrentWeek(routeState,routine,study,today);
  if(exportState(routeState)!==exportState(weeklySnapshot.state)){routeState=weeklySnapshot.state;persistRoute();}
  route.parentReport=parentReport({route,state:routeState,weekly:weeklySnapshot,cost:planCost(routeCtx.map(context=>context.program),details),today});
}

const showRouteStatus = (message) => {
  routeStatus = message ?? '';
  renderRouteView();
};

function examForStep(step) {
  const goals = route.goals.filter(goal => step.programIds.includes(goal.id) && goal.deadline.closes);
  const open = goals.filter(goal => goal.deadline.state !== 'closed');
  const deadline = (open.length ? open : goals).sort((a,b) => a.deadline.closes.localeCompare(b.deadline.closes))[0]?.deadline;
  return examPlan({ step, track: routeTracks[step.track], state: routeState, profile: readForm(form), today, deadline });
}

// Для наставника у шага: имя программы, её источник и условия — то, что сайт уже показал.
function stepProgramsOf(step) {
  return (step.programIds ?? []).map(id => ({ name: programs.find(program => program.id === id)?.name?.ru ?? '',
    sourceUrl: details.programs[id]?.source?.url, conditions: details.conditions[id] ?? [] }));
}

function renderRouteView() {
  // Условия программы догружаются в фоне. Они не должны заменять открытую
  // форму новой работы между вводом и нажатием кнопки сохранения.
  if (!routeScreen.hidden && location.hash==='#route/new' && !portfolioFocus
    && routeBody.dataset.editorGuide===String(guidedStart)
    && routeBody.querySelector('[data-work-picker][open] form')) return;
  // Идёт репетиция собеседования: фоновая перерисовка сбила бы фокус в поле ответа.
  if (!routeScreen.hidden && location.hash.startsWith('#route/interview') && interviewLive()) return;
  if (!routeScreen.hidden) routeBody.dataset.editorGuide=String(guidedStart);
  let todayFocus=null;
  if(location.hash.startsWith('#today/work/')){try{todayFocus=decodeURIComponent(location.hash.slice('#today/work/'.length))||null;}catch{ /* повреждённая ссылка возвращает общий план */ }}
  const plans = Object.fromEntries((route?.steps ?? []).filter(step => routeTracks[step.track]).map(step => [step.id, examForStep(step)]));
  // Вопрос к Nero на вкладке Nero: фоновая перерисовка не должна выбивать курсор из поля.
  const typing=document.activeElement?.matches?.('#route-body [data-nero-chat] textarea')?[document.activeElement.selectionStart,document.activeElement.selectionEnd]:null;
  parkTip();
  (todayScreen.hidden ? renderRoute : renderToday)(todayScreen.hidden ? routeBody : todayBody, {
    guidedStart,
    focusExperience: portfolioFocus,
    todayFocus,
    account: account.state(),
    profileDone: profileReady(readForm(form)),
    profile: readForm(form),
    study: route ? buildStudyPlan({ steps:hasPreparationGoals(route,routeState)?route.steps:[], tracks:routeTracks, plans, state:routeState, today }) : null,
    routeState, today,
    weekly:weeklySnapshot,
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
    loading: routeLoading || indexLoading,
    applyUrl: routeState.goals.length === 1 ? details.programs?.[routeState.goals[0]]?.applyUrl ?? null : null,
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
        routeState = next;
        return {ok:true,message};
      },
      onSaveMaterialVersion(input) { return {...persistApplication(saveMaterialVersion(routeState,input,today),'Новая версия сохранена. Прежние версии остались.'),id:input.id}; },
      onMarkMaterialSubmitted(id,versionId) { return persistApplication(markMaterialSubmitted(routeState,id,versionId,today),versionId?'Отправленная версия отмечена.':'Отметка отправки снята.'); },
      onRemoveMaterialVersion(id,versionId) { return persistApplication(removeMaterialVersion(routeState,id,versionId),'Версия удалена.'); },
      onRemoveMaterial(id) { return persistApplication(removeMaterial(routeState,id),'Материал и версии удалены.'); },
      onSaveDecision(input) { const response=persistApplication(saveDecision(routeState,input,today),'Ответ и условия сохранены.');if(response.ok)rebuildRoute();return response; },
      onDecisionSaved(goalId,message) { routeStatus=message;applicationFocus=goalId;renderRouteView(); },
      onOfferCondition(goalId,id) { return persistApplication(toggleOfferCondition(routeState,goalId,id,today),'Отметка условия обновлена.'); },
      onSaveRecommenders(next,message) { return persistPortfolio(next,message); },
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
      onRemoveExperience(id) { const entry=routeState.portfolio?.experiences.find(item=>item.id===id),response=persistPortfolio(removeExperience(routeState,id),'Опыт удалён. Результаты заданий сохранены.');if(response.ok&&entry)forgetLearningDrafts(entry);return response; },
      onSaveTaskOutcome(input) { return persistPortfolio(saveTaskOutcome(routeState,input,today),'Результат сохранён в «Моём плане».'); },
      onRemoveTaskOutcome(week,taskId) { return persistPortfolio(removeTaskOutcome(routeState,week,taskId),'Результат удалён. Галочка задания не изменилась.'); },
      onStartPortfolioWork(input) {
        const response=persistWork(startPortfolioWork(routeState,input,today),'Работа добавлена. Следующий шаг — на «Сегодня», если есть место в плане.');
        if(response.ok&&guidedStart)queueMicrotask(()=>{location.hash='start';window.scrollTo({top:0});});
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
      // «Сегодня» после закрытия шага работы: показать следующее дело.
      onRedraw() { renderRouteView(); },
      getExamPlan: examForStep,
      stepMentor:MENTOR_STEP_ON&&EXPLAIN_URL?{
        busyId:stepAsk.busyId,errors:stepAsk.errors,left:STEP_PER_DAY-stepUsage(localStorage,today),
        answerFor:step=>savedStepAnswer(localStorage,step.id,stepRequest({step,programs:stepProgramsOf(step),profile:readForm(form),deviceId:''})),
        async onAsk(step){
          if(stepAsk.busyId)return;
          stepAsk={busyId:step.id,errors:{}};renderRouteView();
          try{
            await askStepMentor({step,programs:stepProgramsOf(step),profile:readForm(form),today},{url:EXPLAIN_URL});
            stepAsk={busyId:null,errors:{}};countStep('mentor-step');
          }catch(error){stepAsk={busyId:null,errors:{[step.id]:STEP_ERRORS[error.kind]??STEP_ERRORS.model}};}
          renderRouteView();
          const box=activeBody().querySelector(`[data-step-mentor="${CSS.escape(step.id)}"]`);
          (box?.querySelector('button')??box?.querySelector('[tabindex="-1"]'))?.focus();
        },
      }:null,
      onStudyToggle(week, taskId) {
        routeState=toggleStudyTask(routeState,week,taskId,today);persistRoute();rebuildRoute();renderRouteView();
        const section=activeBody().querySelector(`[data-study-week="${CSS.escape(week)}"]`);
        if (section) section.open=true;
        activeBody().querySelector(`[data-study-task="${CSS.escape(taskId)}"] input`)?.focus();
      },
      onWeeklyToggle(week,taskId) {
        const task=routeState.weekPlan[week]?.find(item=>item.taskId===taskId);
        if(!task)return;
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
        routeState=toggleStudyTask(routeState,week,taskId,today);
        const wanted=routeState.weekPlan[week].find(item=>item.taskId===taskId).done;
        if(wanted)routeState.carryTasks=routeState.carryTasks.filter(item=>item.taskId!==taskId);
        if(task?.routeId){const step=route.steps.find(item=>item.id===task.routeId);if(step&&step.done!==wanted)routeState=toggleStep(routeState,step.id,today,step.legacyIds);}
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
      onReview(taskIds) {routeState=reviewWeeks(routeState,today,taskIds);persistRoute();rebuildRoute();renderRouteView();},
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
      onGoalStatus(id, status) {
        routeState = setGoalStatus(routeState, id, status, today);
        persistRoute();
        rebuildRoute();
        renderRouteView();
        activeBody().querySelector(`[data-goal="${CSS.escape(id)}"] select`)?.focus();
      },
      onToggle(stepId) {
        const aliases = route?.steps.find(step => step.id === stepId)?.legacyIds ?? [];
        routeState = toggleStep(routeState, stepId, today, aliases);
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
      onParentPrint(text) {
        try {printParentReport(text);} catch {showRouteStatus('Браузер не дал открыть печать отчёта.');}
      },
      onCalendar() {
        if (!routeCtx) return 'Срок некуда добавить.';
        const urls = Object.fromEntries(routeCtx.map(context => [context.program.id, details.programs?.[context.program.id]?.applyUrl]));
        const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
        const plans=Object.fromEntries(route.steps.filter(step=>routeTracks[step.track]).map(step=>[step.id,examForStep(step)]));
        const { text, events } = buildEventsIcs([...routeCalendarEvents(route,plans,routeTracks,urls,today),...studyCalendarEvents(routeState,today)], today, stamp);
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
      onParent(text) {
        return navigator.clipboard.writeText(text).then(
          () => 'Скопировано. Можно вставить в мессенджер.',
          () => 'Браузер не дал скопировать. Открой «Что войдёт в отчёт» ниже и скопируй текст оттуда или сохрани «Отчёт в PDF».',
        );
      },
      renderAccount() { const card = renderAccount(account, accountNote); accountNote = null; return card; },
      onExport() {
        try {
          const text = exportState(routeState);
          const blob = new Blob([text], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const node = document.createElement('a');
          node.href = url;
          node.download = 'nerio-route.json';
          document.body.append(node);
          node.click();
          node.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          return 'Маршрут, портфолио и заявки сохранены в файл.';
        } catch {
          return 'Браузер не дал сохранить файл.';
        }
      },
      async onImport(picked) {
        try {
          if (picked.size > 500_000) return 'Файл слишком большой для маршрута Nerio.';
          const imported = importState(await picked.text());
          if (!imported) return 'Это не файл маршрута Nerio.';
          if (!window.confirm('Заменить текущие данные файлом? Цели, подготовка, портфолио, истории, сведения о школе, материалы заявки и ответы будут заменены. Для резервной копии сначала скачай маршрут.')) return 'Загрузка отменена. Текущие записи сохранены.';
          if (!saveRouteState(imported, store)) return 'Браузер не сохранил файл. Текущий маршрут не заменён.';
          clearPortfolioDrafts();
          clearApplicationDrafts();
          clearApplicationNotesDrafts();delete routeBody.dataset.notesView;
          applicationFocus=null;
          portfolioFocus=null;
          routeState = imported;
          form.elements.hoursPerWeek.value=routeState.hoursPerWeek;
          persistRoute();
          await refreshRoute();
          refresh();
          return 'Маршрут, портфолио и заявки загружены.';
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
      onBeginPreparation(){location.hash='start';},
      onStartProfile(){setGuidedStart(true);location.hash='profile';},
      onOpenResults(){setGuidedStart(true);openAnswer();},
      onExploreCatalog(){setGuidedStart(false);openAnswer();},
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
  if(typing){const input=routeBody.querySelector('[data-nero-chat] textarea');if(input){input.focus({preventScroll:true});input.setSelectionRange(...typing);}}
  // В «Моём пути» — только строки из данных маршрута, не тексты самого ученика.
  placeTip();
  if (todayScreen.hidden) annotateTerms(routeBody, '.route-step, .route-detail, .route-warn');
  if(applicationFocus&&!routeLoading&&!routeScreen.hidden){
    const goal=routeBody.querySelector(`[data-application-goal="${CSS.escape(applicationFocus)}"]`);
    if(goal){goal.open=true;goal.scrollIntoView({block:'start'});goal.querySelector('summary')?.focus();applicationFocus=null;}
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
  for (const node of routeBody.querySelectorAll('details')) node.open = true;
});

const saved = loadProfile(localStorage);
writeForm(form, saved);
form.elements.hoursPerWeek.value=routeState.hoursPerWeek;

// Приоритеты: кнопки стран строятся по данным, а не по списку в коде —
// незачем показывать страну, программ которой на сайте нет. До загрузки
// данных в блоке пусто, и это честно: выбирать пока не из чего.
const priority = setupPriority({
  form,
  countriesNode: document.getElementById('priority-countries'),
  majorsNode: document.getElementById('priority-majors'),
  countries: [],
  onPick: () => refresh(),
});
priority.set(saved);
const box = document.getElementById('profile-box');
const finishButton = document.getElementById('show-results');
const profileBox = setupProfileBox(
  {
    box,
    summary: document.getElementById('profile-summary-text'),
    button: finishButton,
    target: nodes.summaryNode,
  },
  saved,
);

const wizard = setupWizard({
  box,
  form,
  progress: document.getElementById('wizard-progress'),
  progressLabel: document.getElementById('wizard-progress-label'),
  back: document.getElementById('wizard-back'),
  next: document.getElementById('wizard-next'),
  finish: finishButton,
  error: document.getElementById('wizard-error'),
});

// Вернувшегося человека с готовой анкетой мастер не встречает: он сразу
// видит ответ. Новичок идёт по шагам.
finished = profileReady(saved);
if (finished) wizard.end(); else wizard.start();
// Пустой адрес: куда вести, зависит от анкеты и целей, поэтому решаем после их восстановления.
if (location.hash === '') {
  const to = homeHash({ ...owned(), signedIn: signedBefore() });
  if (to) history.replaceState(null, '', to);
}
syncScreen();
document.documentElement.removeAttribute('data-known');

// Слушатель на захвате, потому что обработчик из setupProfileBox сворачивает
// анкету безусловно, а при пропущенном обязательном она должна остаться.
finishButton.addEventListener('click', (event) => {
  if (wizard.active && !wizard.canFinish()) {
    event.stopImmediatePropagation();
    return;
  }
  wizard.end();
  finished = true;
  countStep('check-done', { today });
  location.hash = 'programs';
  syncScreen();
}, true);

function refresh(profile = readForm(form)) {
  const hours=Number(form.elements.hoursPerWeek.value);
  if (hours!==routeState.hoursPerWeek) { routeState=setStudyHours(routeState,hours);persistRoute(); }
  saveProfile(profile, store);
  profileBox.update(profile);
  tabbar.setPlanCount(plan.ids.length);
  cardsStale = Boolean(renderResults(nodes, profile, programs, today, details)?.skippedCards);
  if (!programScreen.hidden) renderProgramView();
  if (!startScreen.hidden) renderStartView();
  // Маршрут строится из анкеты: поправил балл — маршрут и неделя другие.
  if (!routeScreen.hidden || !todayScreen.hidden) {
    rebuildRoute();
    renderRouteView();
  }
}

function fetchDetails() {
  details.status = 'loading';
  refresh();
  loadDetails()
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
  const show = wizard.active && programs.length > 0 && hasAnswers(profile);
  preview.hidden = !show;
  if (!show) return;
  document.getElementById('wizard-preview-text').textContent = previewLine(previewCount(profile, programs, today), programs.length);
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
  account.logout({ forget: true });
  clearPortfolioDrafts();
  setGuidedStart(false);
  clearApplicationDrafts();
  clearApplicationNotesDrafts();delete routeBody.dataset.notesView;
  applicationFocus=null;
  portfolioFocus=null;
  const empty = emptyProfile();
  writeForm(form, empty);
  plan.ids = [];
  catalogFilter.reset();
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
  } catch { /* приватный режим: стирать нечего */ }
  routeState = loadRouteState(localStorage);
  weeklySnapshot=null;
  routeBody.replaceChildren();todayBody.replaceChildren();programBody.replaceChildren();
  form.elements.hoursPerWeek.value=routeState.hoursPerWeek;
  route = null;
  routeCtx = null;
  routeTracks = {};
  routeDocuments = {};
  routeStatus = '';
  box.open = true;
  finished = false;
  location.hash = 'today';
  wizard.start();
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
function onAccount() {
  const state = account.state();
  paintLogin(document, state, { known: accountKnown, hint: signedBefore() });
  if (!authScreen.hidden) renderAuth();
  if (!welcomeScreen.hidden) renderWelcome();
  leaveAuth(state);
}
account.subscribe(onAccount);
document.addEventListener('click', ({ target }) => {
  // «Войти» в шапке раздела: после входа вернём туда же.
  if (target.closest?.('[data-login-open]')) session.set(LOGIN_BACK_KEY, ['landing', 'auth'].includes(document.body.dataset.screen) ? null : location.hash);
  if (target.closest?.('[data-google]')) session.set(LOGIN_FROM_KEY, location.hash);
  if (target.closest?.('[data-guest]')) { authNote = null; setGuidedStart(true); }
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
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

const onPlanScreen = () => !routeScreen.hidden || !todayScreen.hidden;
loadIndex()
  .then((index) => {
    indexLoading = false;
    programs = index.programs ?? [];
    updatePreview();
    if (!landingScreen.hidden) renderLanding();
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
    fetchDetails();
    // Маршрут — отдельный маленький файл: если человек пришёл сразу на
    // #route, к моменту нажатия он уже приехал.
    loadRouteData().then(() => {
      // И для разделов пути (#route/preparation и т. п.): прямая ссылка туда
      // могла открыться раньше списка программ и показать «не загрузился».
      // Смотрим на экран, а не на адрес: у «Моего плана» адрес бывает пустым.
      if (onPlanScreen()) openRoute();
    });
  })
  .catch(() => {
    indexLoading = false;
    showLoadError();
    if (onPlanScreen()) renderRouteView();
  });

// Счёт «вернулся через неделю»: скрипт статистики Vercel грузится после этого
// модуля, поэтому ждём загрузки страницы.
window.addEventListener('load', () => countReturn({ today }), { once: true });
