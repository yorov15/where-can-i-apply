// Экран «Неделя» и «План»: вынесен из js/main.js (задача 0001).
import { localDay } from '../lib/dates.js';
import { isStepDoneForGoal } from '../lib/goal-status.js';
import { countStep } from '../lib/count.js';
import { EXPLAIN_URL, MENTOR_ON, MENTOR_STEP_ON } from '../lib/config.js';
import { profileReady } from '../profile/profile.js';
import { clearPortfolioForm } from '../portfolio/form-view.js';
import { saveSpotlight } from '../portfolio/spotlight.js';
import { MENTOR_PER_DAY, MENTOR_ERRORS, askMentor, mentorUsage, savedMentorPlan } from '../nero/mentor.js';
import { saveRouteState, replaceGoal, acknowledgeGoalChange, goalChangeSummary, toggleStep, clearProgress, exportState, profileFromFile, importState, setExamPlan, setStudyHours, recordMock, toggleStudyTask, setGoalStatus, hideBalance, setPlanBudget, setSchoolWeek } from '../route/route-state.js';
import { saveReadinessCheck } from '../route/filing-readiness.js';
import { isEmptyLocal } from '../account/sync-merge.js';
import { renderHome } from '../today/home-view.js';
import { saveOfflineWeek, clearOfflineWeek } from '../today/offline-week-view.js';
import { weekTaskTitle } from '../today/today-view.js';
import { reviewWeeks, setTaskDay } from '../today/weekly.js';
import { forgetConditions } from './data.js';
import { localStorage } from '../lib/storage.js';

export function createRouteScreen({
  state,
  todayScreen, routeScreen, todayBody, routeBody, form, store, account, plan,
  loadGlossary, readProfile, applyProfile, signedBefore, awaiting, screenStatus, activeBody,
  knownGoals, routeKey, programById, goalChangeSource, examForStep, stepProgramsOf,
  rememberHome, persistRoute, persistPortfolio, persistWork, persistApplication,
  rebuildRoute, refreshRoute, refresh, loadRouteData, downloadRoute,
  openProgram, openAnswer, openRoute, showRouteStatus, onBackgroundRedraw,
}) {
  let fullPlanView, planViewRequest;
  let mentorAsk = { busy: false, error: '' };
  let stepAsk = { busyId: null, errors: {} };

  function clearDrafts() {
    if (fullPlanView) fullPlanView.clearPortfolioDrafts();
    else clearPortfolioForm();
    fullPlanView?.clearApplicationDrafts();
  }

  // Форма результата может лежать под «Подробнее»: раскрываем и родителей.
  function openOutcome(taskId) {
    const box = activeBody().querySelector(`[data-task-outcome="${CSS.escape(taskId)}"]`);
    for (let node = box; node; node = node.parentElement?.closest('details')) node.open = true;
    return box;
  }

  function clearNotesDrafts() {
    fullPlanView?.clearNotesDrafts();
  }

  function render() {
    if (todayScreen.hidden && !fullPlanView) {
      if (!routeScreen.hidden && !planViewRequest) {
        screenStatus(routeBody, 'Загружаю план.');
        planViewRequest = Promise.all([
          import('../route/route-view.js'),
          loadGlossary(),
          import('../application/interview-view.js'),
          import('../application/application-notes-view.js'),
          import('../portfolio/portfolio-view.js'),
          import('../portfolio/portfolio-learning-view.js'),
          import('../application/application-view.js'),
          import('../nero/mentor-step.js'),
          import('../portfolio/portfolio.js'),
          import('../application/application.js'),
          import('../account/account-view.js'),
        ]).then(([planModule, glossary, interview, notes, portfolio, learning, application, stepMentorView, portfolioLogic, applicationLogic, accountView]) => {
          fullPlanView = {
            render: planModule.renderRoute,
            stepMentor: stepMentorView,
            portfolio: portfolioLogic,
            application: applicationLogic,
            renderAccount: accountView.renderAccount,
            annotateTerms: glossary.annotateTerms,
            interviewLive: interview.interviewLive,
            clearNotesDrafts: notes.clearApplicationNotesDrafts,
            clearPortfolioDrafts: portfolio.clearPortfolioDrafts,
            forgetLearningDrafts: learning.forgetLearningDrafts,
            clearApplicationDrafts: application.clearApplicationDrafts,
          };
          if (!routeScreen.hidden) render();
        }, () => {
          planViewRequest = null;
          if (!routeScreen.hidden) screenStatus(routeBody, 'Экран не загрузился. Проверь интернет.');
        });
      }
      return;
    }
    // Условия программы догружаются в фоне. Они не должны заменять открытую
    // форму новой работы между вводом и нажатием кнопки сохранения.
    if (!routeScreen.hidden && location.hash==='#route/new' && !state.portfolioFocus
      && routeBody.querySelector('[data-work-picker][open] form')) return;
    // Идёт репетиция собеседования: фоновая перерисовка сбила бы фокус в поле ответа.
    if (!routeScreen.hidden && location.hash.startsWith('#route/interview') && fullPlanView.interviewLive()) return;
    let todayFocus=null;
    if(location.hash.startsWith('#today/work/')){try{todayFocus=decodeURIComponent(location.hash.slice('#today/work/'.length))||null;}catch{ /* повреждённая ссылка возвращает общий план */ }}
    // Вопрос к Nero на вкладке Nero: фоновая перерисовка не должна выбивать курсор из поля.
    const typing=document.activeElement?.matches?.('#route-body [data-nero-chat] textarea')?[document.activeElement.selectionStart,document.activeElement.selectionEnd]:null;
    const profile = readProfile();
    const stepMentor = fullPlanView?.stepMentor;
    const homeView = (todayScreen.hidden ? fullPlanView.render : renderHome)(todayScreen.hidden ? routeBody : todayBody, {
      // Первая работа — короткая форма с примером, дальше полная.
      guidedStart: !state.routeState.portfolio?.experiences?.length,
      focusExperience: state.portfolioFocus,
      todayFocus,
      neroProgram: state.programs.find((item) => item.id === state.neroProgram) ? { id: state.neroProgram, name: state.programs.find((item) => item.id === state.neroProgram).name?.ru ?? state.neroProgram } : null,
      account: account.state(),
      profileDone: profileReady(profile),
      profile,
      study: state.route ? state.currentStudy : null,
      routeState: state.routeState, today: state.today,
      weekly:state.weeklySnapshot,
      goalChange: !state.routeLoading && (!state.routeState.goals.length || state.route?.id === state.routeState.goals.join(','))
        ? goalChangeSummary(state.routeState, state.route, state.weeklySnapshot) : null,
      mentor:MENTOR_ON&&EXPLAIN_URL&&state.weeklySnapshot?{...mentorAsk,plan:savedMentorPlan(localStorage,state.weeklySnapshot.week),left:MENTOR_PER_DAY-mentorUsage(localStorage,state.today)}:null,
      essays:state.routeEssays,
      programs: state.programs,
      details: state.details,
      goal: state.routeState.goals[0] ?? null,
      route: state.route,
      prepared: state.routeData?.prepared ?? [],
      planIds: plan.ids,
      tracks: state.routeTracks,
      status: state.routeStatus,
      loading: state.routeLoading || (!state.bootWeek || todayScreen.hidden) && state.indexLoading || (Boolean(knownGoals().length) && !state.route && state.routeTried !== routeKey()),
      waiting: awaiting() || (Boolean(account.state().user) && !account.state().ready && !account.state().error && !account.state().ask),
      failed: (!state.bootWeek || todayScreen.hidden) && state.indexFailed || (Boolean(knownGoals().length) && !state.route && !state.routeLoading && state.routeTried === routeKey()),
      hasGoals: state.indexLoading || state.indexFailed ? state.routeState.goals.length > 0 : knownGoals().length > 0,
      handlers: {
        getRouteState: () => state.routeState,
        onSaveApplicationNotes(next,message) {
          if(!next)return {ok:false,message:'Не сохранено. Проверь длину полей, дату выпуска и числа. Можно хранить до 20 историй.'};
          return persistPortfolio(next,message);
        },
        onHideBalance(id) {
          // Фокус — на следующее «Понятно, скрыть» или на «Выбрать ещё программы».
          state.routeState = hideBalance(state.routeState, id); persistRoute(); render();
          (routeBody.querySelector('[data-balance-hide]') ?? routeBody.querySelector('[data-add-goal]'))?.focus();
        },
        onSaveInterview(next,message) {
          if (!next) return {ok:false,message:'Не сохранено: проверь текст. Своих вопросов — до 30.'};
          if (new TextEncoder().encode(exportState(next)).length > 500_000) return {ok:false,message:'Записей слишком много. Удали старые ответы в «Мои ответы».'};
          if (!saveRouteState(next, store)) return {ok:false,message:'Браузер не сохранил ответ. Освободи место или разреши локальное хранение.'};
          const changedTrack = state.routeState.interview?.icuTrack !== next.interview?.icuTrack;
          state.routeState = next;
          if (changedTrack) rebuildRoute();
          return {ok:true,message};
        },
        onSaveMaterialVersion(input) { return {...persistApplication(fullPlanView.application.saveMaterialVersion(state.routeState,input,state.today),'Новая версия сохранена. Прежние версии остались.'),id:input.id}; },
        onMarkMaterialSubmitted(id,versionId) { return persistApplication(fullPlanView.application.markMaterialSubmitted(state.routeState,id,versionId,state.today),versionId?'Отправленная версия отмечена.':'Отметка отправки снята.'); },
        onRemoveMaterialVersion(id,versionId) { return persistApplication(fullPlanView.application.removeMaterialVersion(state.routeState,id,versionId),'Версия удалена.'); },
        onRemoveMaterial(id) { return persistApplication(fullPlanView.application.removeMaterial(state.routeState,id),'Материал и версии удалены.'); },
        onSaveDecision(input) { const response=persistApplication(fullPlanView.application.saveDecision(state.routeState,input,state.today),'Ответ и условия сохранены.');if(response.ok)rebuildRoute();return response; },
        onSaveAfterSubmission(input) { const response=persistApplication(fullPlanView.application.saveAfterSubmission(state.routeState,input,state.today),'Приглашение сохранено.');if(response.ok)rebuildRoute();return response; },
        onDecisionSaved(goalId,message) { state.routeStatus=message;state.applicationFocus=goalId;render(); },
        onOfferCondition(goalId,id) { return persistApplication(fullPlanView.application.toggleOfferCondition(state.routeState,goalId,id,state.today),'Отметка условия обновлена.'); },
        onSaveRecommenders(next,message) { return persistWork(next,message); },
        onRemoveDecision(goalId) { return persistApplication(fullPlanView.application.removeDecision(state.routeState,goalId),'Запись об ответе удалена.'); },
        onOpenApplication(goalId) { state.applicationFocus=goalId;if(location.hash==='#route/applications')render();else location.hash='route/applications'; },
        onSaveEssayVersion(goalId,item,text) {
          const old=fullPlanView.application.applicationsOf(state.routeState).materials.find(material=>material.goalId===goalId&&material.sourceKey===item.id);
          return persistApplication(fullPlanView.application.saveMaterialVersion(state.routeState,{id:old?.id??crypto.randomUUID(),versionId:crypto.randomUUID(),sourceKey:item.id,goalId,
            title:item.title,kind:'essay',prompt:item.prompt??'',sourceUrl:item.source?.url??'',text,url:'',note:'Сохранено из раздела эссе',experienceIds:old?.versions.at(-1).references.map(ref=>ref.experienceId)??[]},state.today),'Версия сохранена в «Материалах и ответах».');
        },
        onEssayVersionSaved(goalId,fieldId) {
          render();const program=routeBody.querySelector(`[data-essay-program="${CSS.escape(goalId)}"]`),field=program?.querySelector(`[data-essay-field="${CSS.escape(fieldId)}"]`);
          if(program)program.open=true;if(field){field.open=true;field.querySelector('textarea')?.focus();}
        },
        onSaveSpotlight(goalId, input) { return persistPortfolio(saveSpotlight(state.routeState, goalId, input, state.today), 'Подборка сохранена.'); },
        onSavePortfolio(next,message) { return persistPortfolio(next,message); },
        onSaveExperience(input) { return persistPortfolio(fullPlanView.portfolio.saveExperience(state.routeState,input,state.today),'Опыт сохранён.'); },
        onRemoveExperience(id) { const entry=state.routeState.portfolio?.experiences.find(item=>item.id===id),response=persistPortfolio(fullPlanView.portfolio.removeExperience(state.routeState,id),'Опыт удалён. Результаты заданий сохранены.');if(response.ok&&entry)fullPlanView?.forgetLearningDrafts(entry);return response; },
        async onSaveTaskOutcome(input) { const { saveTaskOutcome } = fullPlanView?.portfolio ?? await import('../portfolio/portfolio.js'); return persistPortfolio(saveTaskOutcome(state.routeState,input,state.today),'Результат сохранён в «Моём плане».'); },
        async onRemoveTaskOutcome(week,taskId) { const { removeTaskOutcome } = fullPlanView?.portfolio ?? await import('../portfolio/portfolio.js'); return persistPortfolio(removeTaskOutcome(state.routeState,week,taskId),'Результат удалён. Галочка задания не изменилась.'); },
        onStartPortfolioWork(input) {
          const response=persistWork(fullPlanView.portfolio.startPortfolioWork(state.routeState,input,state.today),'Работа добавлена. Следующий шаг — на Главной, если есть место в плане.');
          return {...response,id:input.id};
        },
        onPausePortfolioWork(id,paused) { return persistWork(fullPlanView.portfolio.setPortfolioWorkPaused(state.routeState,id,paused,state.today),paused?'Работа на паузе. Записанные результаты сохранены.':'Работа продолжена. Проверь дела недели.'); },
        onPortfolioWorkStep(id,stepId) {
          const next=fullPlanView.portfolio.togglePortfolioWorkStep(state.routeState,id,stepId,state.today);
          if(!next)return {ok:false,message:'Сначала закончи или отложи учебную пробу и сохрани результат этого шага. Предыдущие шаги должны быть закончены, работа — снята с паузы.'};
          return persistWork(next,'Отметки шагов обновлены. Результаты сохранены.');
        },
        async onFinishPortfolioWorkStep(id,stepId,input) {
          const { finishWorkStep } = fullPlanView?.portfolio ?? await import('../portfolio/portfolio.js');
          const next=finishWorkStep(state.routeState,id,stepId,input,state.today);
          if(!next)return {ok:false,message:'Не удалось сохранить. Запиши, что получилось, и проверь ссылку. Учебную пробу сначала закончи или отложи.'};
          return persistWork(next,'Результат сохранён, шаг закончен.');
        },
        onSavePortfolioBrief(id,input) { return persistWork(fullPlanView.portfolio.savePortfolioBrief(state.routeState,id,input,state.today),'Задача и время обновлены.'); },
        onSavePortfolioReview(id,input) { return persistWork(fullPlanView.portfolio.savePortfolioReview(state.routeState,id,input,state.today),'Самопроверка сохранена.'); },
        onPortfolioLearning(id,action,input) {
          const next=fullPlanView.portfolio.updatePortfolioLearning(state.routeState,id,action,input,state.today);
          if(!next)return {ok:false,message:'Не удалось сохранить. Заполни поля и выбери результат. Для доработки нужен изменённый текст или ссылка; иначе выбери сохранение решения. Хранятся до трёх проб и четырёх отзывов на работу.'};
          return persistWork(next,'Учебная запись сохранена.');
        },
        onOpenPortfolio(id) { state.portfolioFocus=id;if(location.hash==='#route/work')render();else location.hash='route/work'; },
        // Главная после закрытия шага работы: показать следующее дело.
        onBackgroundRedraw,
        onRedraw() {
          // Перерисовка заменяет узлы: человек остаётся на том же деле.
          const step = document.activeElement?.dataset?.step;
          render();
          if (step) activeBody().querySelector(`[data-step="${CSS.escape(step)}"]`)?.focus();
        },
        getExamPlan: examForStep,
        stepMentor:stepMentor&&MENTOR_STEP_ON&&EXPLAIN_URL?{
          busyId:stepAsk.busyId,errors:stepAsk.errors,left:stepMentor.STEP_PER_DAY-stepMentor.stepUsage(localStorage,state.today),
          answerFor:step=>stepMentor.savedStepAnswer(localStorage,step.id,stepMentor.stepRequest({step,programs:stepProgramsOf(step),profile:readProfile(),deviceId:''})),
          async onAsk(step){
            if(stepAsk.busyId)return;
            stepAsk={busyId:step.id,errors:{}};render();
            try{
              await stepMentor.askStepMentor({step,programs:stepProgramsOf(step),profile:readProfile(),today: state.today},{url:EXPLAIN_URL});
              stepAsk={busyId:null,errors:{}};countStep('mentor-step');
            }catch(error){stepAsk={busyId:null,errors:{[step.id]:stepMentor.STEP_ERRORS[error.kind]??stepMentor.STEP_ERRORS.model}};}
            render();
            const box=activeBody().querySelector(`[data-step-mentor="${CSS.escape(step.id)}"]`);
            (box?.querySelector('button')??box?.querySelector('[tabindex="-1"]'))?.focus();
          },
        }:null,
        onStudyToggle(week, taskId) {
          state.routeState=toggleStudyTask(state.routeState,week,taskId,localDay());persistRoute();rebuildRoute();render();
          const section=activeBody().querySelector(`[data-study-week="${CSS.escape(week)}"]`);
          if (section) section.open=true;
          activeBody().querySelector(`[data-study-task="${CSS.escape(taskId)}"] input`)?.focus();
        },
        async onWeeklyToggle(week,taskId) {
          const task=state.routeState.weekPlan[week]?.find(item=>item.taskId===taskId);
          if(!task||task.archived)return;
          if (task.afterAction) {
            const { setAfterSubmissionDone } = fullPlanView?.application ?? await import('../application/application.js');
            const next=setAfterSubmissionDone(state.routeState,task.programIds?.[0],task.afterAction,task.afterScope,!task.done);
            if (!next) { render();return; }
            state.routeState=next;
          }
          if(task.kind==='portfolio'){
            const { togglePortfolioWorkStep } = fullPlanView?.portfolio ?? await import('../portfolio/portfolio.js');
            const next=togglePortfolioWorkStep(state.routeState,task.experienceId,task.workStepId,state.today);
            if(!next){
              render();
              const learning=activeBody().querySelector(`[data-learning-task="${CSS.escape(taskId)}"]`);
              if(learning){learning.querySelector('button')?.focus();return;}
              const box=openOutcome(taskId);
              if(box){box.querySelector('[role="status"]').textContent='Сначала запиши и сохрани результат этого шага.';box.querySelector('textarea')?.focus();}
              return;
            }
            const response=persistPortfolio(next,'Шаг обновлён.');
            if(!response.ok){
              const box=openOutcome(taskId);
              if(box){box.querySelector('[role="status"]').textContent=response.message;}
              return;
            }
          }
          state.routeState=toggleStudyTask(state.routeState,week,taskId,localDay());
          const wanted=state.routeState.weekPlan[week].find(item=>item.taskId===taskId).done;
          if(wanted)state.routeState.carryTasks=state.routeState.carryTasks.filter(item=>item.taskId!==taskId);
          if (task.routeId) {
            const step = state.route?.steps.find(item => item.id === task.routeId);
            const scoped = task.programIds?.length ? task.programIds : null;
            const done = scoped ? scoped.every(id => step && isStepDoneForGoal(step, id)) : step?.done;
            if (step && done !== wanted) state.routeState = toggleStep(state.routeState, step.id, localDay(), step.legacyIds,
              scoped ? { ...step, taskProgramIds: scoped } : step);
          }
          persistRoute();rebuildRoute();render();
          // Сделанное дело уходит под раскрытие: тогда ведём к следующему.
          const row=activeBody().querySelector(`[data-week-task="${CSS.escape(taskId)}"] input`);
          (row?.checkVisibility()?row:activeBody().querySelector('.today-now h3'))?.focus({preventScroll:true});
        },
        async onMentorAsk(week,dates) {
          if(mentorAsk.busy)return;
          mentorAsk={busy:true,error:''};render();
          try{
            // Одинаковые шаги для разных вузов («уточнить про 11-летнюю школу»)
            // наставнику без названия вуза не различить: добавляем короткие имена.
            const programsOf=task=>{const exam=task.code&&state.routeTracks?.[task.code]?.name;
              if(exam)return String(task.title).includes(exam)?'':exam;
              const step=task.routeId&&state.route?.steps.find(item=>item.id===task.routeId);
              const names=[...new Set((step?.members??[]).map(member=>String(member.name??'').split(' — ')[0].split(' (')[0]).filter(Boolean))];
              return names.length&&names.length<=3?names.join(', '):'';};
            await askMentor({week,dates,today: state.today,hoursPerWeek:state.routeState.hoursPerWeek,programsOf},{url:EXPLAIN_URL});
            mentorAsk={busy:false,error:''};countStep('mentor-asked');
          }catch(error){mentorAsk={busy:false,error:MENTOR_ERRORS[error.kind]??MENTOR_ERRORS.model};}
          render();
          activeBody().querySelector('[data-mentor] button')?.focus();
        },
        onMentorApply(week,days) {
          for(const item of days)state.routeState=setTaskDay(state.routeState,week,item.taskId,item.day,state.today);
          persistRoute();rebuildRoute();render();
          activeBody().querySelector('[data-mentor] [role="status"]')?.focus?.();
        },
        onTaskDay(week,taskId,day) {
          state.routeState=setTaskDay(state.routeState,week,taskId,day,state.today);persistRoute();rebuildRoute();render();
          activeBody().querySelector(`[data-week-task="${CSS.escape(taskId)}"] select`)?.focus();
        },
        onSaveReadiness(audit,input) {
          const day = localDay();
          const active = state.weeklySnapshot?.personalPlan?.readiness?.find(item => item.goalId === audit.goalId
            && item.stage === audit.stage && item.sourceDay === audit.sourceDay && item.on === day);
          const next = saveReadinessCheck(state.routeState,active,input,day);
          return next ? persistPortfolio(next,'Отметки сохранены.')
            : {ok:false,message:'Не сохранилось. Обнови план и проверь поля.'};
        },
        onReview(taskIds) {state.routeState=reviewWeeks(state.routeState,state.today,taskIds);persistRoute();rebuildRoute();render();},
        onWeekHours(hours) {
          const next = setStudyHours(state.routeState, hours);
          if (next.hoursPerWeek !== state.routeState.hoursPerWeek) {
            state.routeState = next;
            form.elements.hoursPerWeek.value = state.routeState.hoursPerWeek;
            persistRoute(); rebuildRoute(); render();
          }
          activeBody().querySelector('[data-week-hours] select')?.focus();
        },
        onSchoolWeek(value) {
          state.routeState=setSchoolWeek(state.routeState,value);persistRoute();rebuildRoute();render();
          const box=activeBody().querySelector('[data-school-week]');
          if(box){box.open=true;box.querySelector('button')?.focus();}
        },
        onPlanBudget(value) {
          state.routeState=setPlanBudget(state.routeState,value);persistRoute();rebuildRoute();render();
          const box=activeBody().querySelector('[data-plan-budget]');
          if(box){box.open=true;box.querySelector('button')?.focus();}
        },
        onMock(code, score) {
          const next=recordMock(state.routeState,code,score,state.today);
          if (!next) return 'Проверь дату и шкалу балла.';
          state.routeState=next;persistRoute();rebuildRoute();render();
          activeBody().querySelector(`[data-advice="${CSS.escape(code)}"]`)?.scrollIntoView({block:'nearest'});
          return 'Пробник сохранён.';
        },
        onExamPlan(code, patch, field) {
          state.routeState = setExamPlan(state.routeState, code, patch);
          persistRoute();
          rebuildRoute();
          render();
          activeBody().querySelector(`[data-exam="${CSS.escape(code)}"] [data-field="${field}"]`)?.focus();
        },
        onChooseGoals() { openAnswer(); },
        onRemoveGoal(id) { plan.toggle(id); },
        onReplaceGoal(from, to) {
          if (!programById(to)) return false;
          const next = replaceGoal(state.routeState, from, to, goalChangeSource());
          if (!next.goals.includes(to) || state.routeState.goals.includes(to)) return false;
          state.routeState = next;
          persistRoute();
          location.hash = 'today';
          return true;
        },
        onAcknowledgeGoalChange() {
          state.routeState = acknowledgeGoalChange(state.routeState);
          persistRoute();
          render();
          const title = activeBody().querySelector('h2');
          if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
        },
        onGoalStatus(id, status) {
          state.routeState = setGoalStatus(state.routeState, id, status, state.today);
          persistRoute();
          rebuildRoute();
          render();
          activeBody().querySelector(`[data-goal="${CSS.escape(id)}"] select`)?.focus();
        },
        onToggle(stepId) {
          const step = state.route?.steps.find(step => step.id === stepId);
          state.routeState = toggleStep(state.routeState, stepId, localDay(), step?.legacyIds, step);
          persistRoute();
          rebuildRoute();
          render();
          // Перерисовка заменяет узлы: возвращаем фокус на тот же шаг, иначе
          // с клавиатуры после каждой галочки человек оказывается в начале.
          activeBody().querySelector(`[data-step="${CSS.escape(stepId)}"]`)?.focus();
        },
        onPrint() {
          window.print();
        },
        async onParentReport(container) {
          const { mountParentReport } = await import('../today/parent-report-view.js');
          if (!container.isConnected || !state.route || !state.routeCtx) return;
          mountParentReport(container, {
            route: state.route, state: state.routeState, plan: state.weeklySnapshot.personalPlan, today: state.today,
            pages: state.details.programs, conditions: state.details.conditions,
            programs: Object.fromEntries(state.routeCtx.map(({ program }) => [program.id, program])),
          });
        },
        async onCalendar() {
          try {
            const { downloadPlanCalendar } = await import('../today/week-calendar-view.js');
            if (!state.route || !state.routeCtx) return 'Сроков или дел для календаря пока нет.';
            const urls = Object.fromEntries(state.routeCtx.map(({ program }) => [program.id, state.details.programs?.[program.id]?.applyUrl ?? program.applyUrl]));
            const plans = Object.fromEntries(state.route.steps.filter(step => state.routeTracks[step.track]).map(step => [step.id, examForStep(step)]));
            return downloadPlanCalendar({ route: state.route, plans, tracks: state.routeTracks, urls, week: state.weeklySnapshot?.week, today: localDay() });
          } catch {
            return 'Не удалось скачать календарь. Попробуй ещё раз.';
          }
        },
        onNeroOther() { state.neroProgram = ''; render(); routeBody.querySelector('[data-nero-chat] textarea')?.focus(); },
        renderAccount() { const card = fullPlanView.renderAccount(account, state.accountNote); state.accountNote = null; return card; },
        onExport: downloadRoute,
        async onImport(picked) {
          try {
            if (picked.size > 500_000) return 'Файл слишком большой для плана Nerio.';
            const text = await picked.text();
            const imported = importState(text);
            if (!imported) return 'Это не файл плана Nerio.';
            // Анкета есть только в новых файлах. Пустой не затираем заполненную.
            const answers = profileFromFile(text);
            const withAnswers = answers !== null && !isEmptyLocal({ profile: answers, route: null });
            if (!window.confirm(`Заменить текущие данные файлом? Цели, подготовка, портфолио, истории, сведения о школе, материалы заявки и ответы${withAnswers ? ', включая анкету,' : ''} будут заменены. Для резервной копии сначала скачай план.`)) return 'Загрузка отменена. Текущие записи сохранены.';
            if (!saveRouteState(imported, store)) return 'Браузер не сохранил файл. Текущий план не заменён.';
            clearDrafts();
            await import('../application/essay.js').then((m) => m.clearEssayDrafts()).catch(() => {});
            fullPlanView?.clearNotesDrafts();delete routeBody.dataset.notesView;
            state.applicationFocus=null;
            state.portfolioFocus=null;
            state.routeState = imported;
            if (withAnswers) {
              applyProfile(answers);
              state.priority?.set(answers);
              if (profileReady(answers)) state.wizard?.end();
            }
            form.elements.hoursPerWeek.value=state.routeState.hoursPerWeek;
            persistRoute();
            await refreshRoute();
            refresh();
            return withAnswers ? 'План, портфолио, заявки и анкета загружены.' : 'План, портфолио и заявки загружены.';
          } catch {
            return 'Не получилось прочитать файл.';
          }
        },
        onClear() {
          if (!window.confirm('Сбросить учебные отметки? Вернуть их можно только из скачанного файла.')) return '';
          state.routeState = clearProgress(state.routeState);
          persistRoute();
          rebuildRoute();
          render();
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
        onOpenStep(id) { state.stepFocus = id; location.hash = 'route/preparation'; },
        onRetryHome() { if (state.indexFailed) location.reload(); else openRoute(); },
        onOpenToday() {
          location.hash = 'today';
        },
        async onRetry() {
          if (!state.routeData) {
            state.routeDataLoading = null;
            await loadRouteData();
          }
          for (const goalId of state.routeState.goals) {
            state.details.conditions[goalId] = undefined;
            forgetConditions(goalId);
          }
          await refreshRoute();
          state.routeStatus = state.routeData ? 'Попробовал ещё раз.' : 'План не загрузился. Проверь интернет.';
          render();
        },
        onStatus: showRouteStatus,
      },
    });
    if (!todayScreen.hidden) {
      rememberHome(homeView);
      if (state.justLogged || account.state().user || signedBefore()) {
        clearOfflineWeek(localStorage);
        if (homeView) {
          const note = document.createElement('p');
          note.className = 'route-detail';
          note.textContent = 'Неделя из аккаунта доступна только с интернетом.';
          todayBody.append(note);
        }
      }
      else if (homeView) saveOfflineWeek(localStorage, state.weeklySnapshot?.week,
        task => weekTaskTitle(task, { route: state.route, routeState: state.routeState }));
      else if (['start', 'choose'].includes(todayBody.dataset.stage)) clearOfflineWeek(localStorage);
    }
    if(typing){const input=routeBody.querySelector('[data-nero-chat] textarea');if(input){input.focus({preventScroll:true});input.setSelectionRange(...typing);}}
    // В «Моём пути» — только строки из данных маршрута, не тексты самого ученика.
    if (todayScreen.hidden) fullPlanView.annotateTerms(routeBody, '.route-step, .route-detail, .route-warn');
    if(state.applicationFocus&&!state.routeLoading&&!routeScreen.hidden){
      const goal=routeBody.querySelector(`[data-application-goal="${CSS.escape(state.applicationFocus)}"]`);
      if(goal){goal.open=true;goal.scrollIntoView({block:'start'});goal.querySelector('summary')?.focus();state.applicationFocus=null;}
    }
    if (state.stepFocus && !state.routeLoading && !routeScreen.hidden) {
      const check = routeBody.querySelector(`[data-step="${CSS.escape(state.stepFocus)}"]`);
      for (let box = check?.closest('details'); box; box = box.parentElement.closest('details')) box.open = true;
      check?.scrollIntoView({ block: 'center', behavior: 'instant' });
      check?.focus({ preventScroll: true });
    }
    if(state.portfolioFocus&&!state.routeLoading&&!routeScreen.hidden){
      const entry=routeBody.querySelector(`[data-experience="${CSS.escape(state.portfolioFocus)}"]`);
      if(entry){entry.open=true;const training=entry.querySelector('[data-training]');if(training)training.open=true;(training??entry).scrollIntoView({block:'start'});(training??entry).querySelector('summary')?.focus();state.portfolioFocus=null;}
    }
  }

  return { render, clearDrafts, clearNotesDrafts };
}
