// Собственные учебные примеры Nerio. Снимок урока сохраняется вместе с пробой.
import { object, key, day, text, blank, evidence, normalizeLearning } from './portfolio-learning-state.js';
export { normalizeLearning, learningOf, activePractice, pendingPractice } from './portfolio-learning-state.js';
export const LEARNING_LESSONS=[
  {id:'comparison',version:1,title:'Сравнить данные',skill:'Сравнить доли и обозначить границу вывода.',
    task:'Учебные данные: у маршрута А вовремя приехали 8 машин из 16, у Б — 9 из 30. Какой был пунктуальнее в этих наблюдениях? Покажи расчёт и одно ограничение.',
    example:'Сравниваем доли: 8/16 = 0,5, а 9/30 = 0,3. В этой выборке доля у А выше. Само число 9 больше 8, но объёмы наблюдений разные. Неизвестны дни и время: вывод «А всегда лучше» не следует. Это вымышленные данные.',
    transfer:'Новая учебная таблица: у В — 12 из 20, у Г — 18 из 40. Сравни доли и объясни, чего вывод не показывает.',
    criteria:['Показаны оба знаменателя и расчёт.','Вывод ограничен данными наблюдениями.']},
  {id:'adaptation',version:1,title:'Изменить учебный пример',skill:'Отделить повторение инструкции от своего решения.',
    task:'Выбери маленький открытый пример: рисунок, расчёт, конструкцию или код. Укажи источник. Что повторишь и какое одно условие изменишь? Предскажи результат.',
    example:'Вымышленная проба: ученик повторил бумажную подставку по инструкции, затем увеличил ширину основания. Он указал автора, сохранил обе версии и сравнил устойчивость на одной поверхности. Собственное решение — изменение основания; исходная конструкция остаётся учебным повторением.',
    transfer:'Выполни свою пробу. Сравни предсказание с наблюдением и предложи следующее изменение. Укажи, что сделал сам, а что взял из примера.',
    criteria:['Источник отделён от личного изменения.','Есть наблюдение, а не только предположение.']},
  {id:'prototype-test',version:1,title:'Проверить маленький прототип',skill:'Проверить одно предположение о работе решения.',
    task:'Представь памятку для новичка в кружке. Какое действие читатель должен суметь выполнить? Что будешь наблюдать при пробе?',
    example:'Вымышленный пример: читателя попросили найти место и время встречи. Он нашёл время, но не понял адрес. Автор добавил ориентир и повторил пробу. Фраза «памятка понравилась» не заменяет наблюдение о выполненном действии.',
    transfer:'Для своей идеи выбери одно действие, сделай маленький макет и опиши доступную пробу. Если пока некому показать, запиши план проверки и эту границу.',
    criteria:['Действие читателя конкретно.','Наблюдение и ожидаемый эффект различаются.']},
  {id:'research-question',version:1,title:'Сузить исследовательский вопрос',skill:'Связать вопрос с доступными данными и способом проверки.',
    task:'Тема «как меняется климат» слишком широка для одной работы. Предложи маленький вопрос: что, где и за какой период сравнишь? Какие данные нужны?',
    example:'Вымышленный план: сравнить средние месячные температуры двух мест за один доступный период. Сначала проверить единицы, пропуски и источник. Такое сравнение описывает выбранные наблюдения, но само по себе не устанавливает причину различий.',
    transfer:'Запиши собственный узкий вопрос, доступный источник, способ сравнения и одно ограничение. Если источника ещё нет, укажи, что нужно найти до анализа.',
    criteria:['Понятно, какие сведения нужны для ответа.','Способ соответствует вопросу; неизвестность обозначена.']},
  {id:'creative-choice',version:1,title:'Сравнить творческие варианты',skill:'Объяснить авторский выбор через замысел и наблюдение.',
    task:'Выбери маленький творческий замысел. Какие два варианта попробуешь и какое одно условие изменишь?',
    example:'Вымышленная работа: на двух афишах изменили только порядок заголовка и даты. Читатель одного варианта не нашёл дату. Автор выбрал другое расположение для своей задачи. Это объяснение решения, а не универсальное правило дизайна.',
    transfer:'Сделай или опиши свою пару проб. Выбери вариант и объясни связь с замыслом. Какое замечание ты принял бы, а какое потребовало бы проверки?',
    criteria:['Варианты различаются понятным решением.','Выбор объяснён через задачу, а не только «красивее».']},
  {id:'own-experience',version:1,title:'Показать личный вклад',skill:'Различить действие человека и общий результат.',
    task:'Учебная фраза: «Мы организовали встречу для школьников». Какие вопросы помогут понять вклад автора?',
    example:'Полезно спросить: за что отвечал ты, какое решение принял и что наблюдал после него? Вымышленное уточнение: «Я составил расписание и после путаницы добавил отдельное время для вопросов». Здесь видно действие; это ещё не доказательство большого общественного эффекта.',
    transfer:'Выбери настоящий эпизод, который готов обсуждать. Запиши своё действие, наблюдавшийся результат и то, что зависело от других. Обычная работа или помощь семье тоже подходят.',
    criteria:['Своё действие отделено от работы других.','Факты отделены от догадок; преувеличений нет.']},
];
export function learningEvidence(entry,outcomes){
  return [...(entry.result?[{key:'experience',title:'Результат в записи опыта',snapshot:{title:entry.title,text:entry.result,url:entry.url,recordedOn:entry.updatedOn}}]:[]),
    ...outcomes.filter(item=>item.experienceId===entry.id).map(item=>({key:JSON.stringify([item.week,item.taskId]),title:`${item.title} · ${item.updatedOn}`,snapshot:{title:item.title,text:item.text,url:item.url,recordedOn:item.updatedOn}}))];
}
export function changeLearning(value,action,input,today,entry,outcomes){
  if(!day(today)||!object(input))return null;
  const next=value==null?blank():normalizeLearning(value);if(!next)return null;
  const current=next.practices.find(item=>item.id===next.activePracticeId),source=()=>learningEvidence(entry,outcomes).find(item=>item.key===input.sourceKey)?.snapshot;
  if(action==='start'){
    const content=LEARNING_LESSONS.find(item=>item.id===input.lessonId);
    if(!content||!key(input.id)||next.practices.some(item=>item.id===input.id)||current&&!current.transfer||next.practices.length>=3)return null;
    next.practices.push({id:input.id,lesson:structuredClone(content),startedOn:today});next.activePracticeId=input.id;
  }else if(action==='attempt'){
    if(!current||current.attempt)return null;current.attempt={text:input.text,savedOn:today};
  }else if(action==='example'){
    if(!current?.attempt)return null;current.exampleOpenedOn??=today;
  }else if(action==='transfer'){
    if(!current?.exampleOpenedOn||current.transfer)return null;current.transfer={text:input.text,reason:input.reason,savedOn:today};
  }else if(action==='archive')next.activePracticeId=null;
  else if(action==='resume'){
    const item=next.practices.find(item=>item.id===input.id);if(!item||item.transfer||current&&!current.transfer)return null;next.activePracticeId=item.id;
  }else if(action==='remove-practice'){
    if(!next.practices.some(item=>item.id===input.id))return null;next.practices=next.practices.filter(item=>item.id!==input.id);if(next.activePracticeId===input.id)next.activePracticeId=null;
  }else if(action==='feedback'){
    if(!key(input.id)||next.feedback.some(item=>item.id===input.id)||next.feedback.length>=4||!source())return null;
    next.feedback.push({id:input.id,kind:input.kind,request:input.request,observation:input.observation,nextAction:input.nextAction,reviewer:input.reviewer??'',source:source(),savedOn:today});
  }else if(action==='resolve'){
    const item=next.feedback.find(item=>item.id===input.id);if(!item||item.resolution)return null;
    item.resolution={kind:input.kind,explanation:input.explanation,result:input.kind==='kept'?item.source:source(),savedOn:today};
  }else if(action==='remove-feedback'){
    if(!next.feedback.some(item=>item.id===input.id))return null;next.feedback=next.feedback.filter(item=>item.id!==input.id);
  }else return null;
  return normalizeLearning(next);
}
