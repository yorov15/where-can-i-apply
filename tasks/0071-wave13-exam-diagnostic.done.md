# Волна 13 · P13.1. Самопроверка перед курсом

«Подготовка → Пройти самопроверку к экзамену» или «Неделя → Мои курсы → Подобрать темп к экзамену».
Можно открыть и без выбранной программы. Вводные 10–15 минут: короткая проба, самооценка, трудный навык и доступные часы. Известный результат полного пробника можно вписать отдельно; неизвестный остаётся неизвестным. Диапазон DET не превращается в точный балл. TOPIK I/II, HSK 2.0/3.0 и новая шкала TOEFL не смешиваются.

Курс выбирает первый цикл упражнений и повторную проверку, показывает объём и недели при введённых часах. Если известная дата экзамена ближе, показывает только доступную часть и предупреждает о сроке. Это оценка работы Nerio, не обещание балла. Расчёт одного экзамена не меняет очередь всех дел на «Неделе». Ответы сохраняются только в браузере, не синхронизируются, не попадают в офлайн-снимок «Недели» и удаляются вместе с местными данными.

## Материалы организаторов, проверка 19.12.2026

| Экзамен | Что использовать |
|---|---|
| IELTS Academic | [Открытые задания с ключами](https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test), не полный тест. |
| TOEFL iBT | [Открытый ETS Practice Test 1 (PDF)](https://www.ets.org/pdfs/toefl/toefl-ibt-full-length-practice-test-1.pdf), формат с 21.01.2026, бумажная адаптация. |
| Duolingo English Test | [Бесплатный Practice Test](https://englishtest.duolingo.com/practice); [подтверждение организатора](https://blog.englishtest.duolingo.com/duolingo-english-test-sample-test/). Пробу нужно закончить для диапазона, который не заменяет результат экзамена. |
| SAT | [Проба и полные тесты Bluebook](https://satsuite.collegeboard.org/practice/practice-tests/bluebook): нужны приложение и аккаунт. [Открытые PDF](https://satsuite.collegeboard.org/practice/practice-tests/paper) не адаптивны. |
| TOPIK | [Задания PBT](https://www.topik.go.kr/TWSTDY/TWSTDY0090.do?sGrade=1&sNo=91&sType=h) и демо IBT (не полный пробник). Прямой сайт NIIED виден в официальной выдаче, но рабочая сеть получала заглушку. [Запасная страница Study in Korea](https://cdn.studyinkorea.go.kr/en/plan/examAndKoreanStudy.do) открылась; TOPIK Basic проверяет основы, не даёт уровня TOPIK. |
| HSK | [HSK 3.0, Sample Questions](https://www.chinesetest.cn/HSK/3) или [старые варианты с ключами](https://admin.chinesetest.cn/godownload.do). Сначала сверь версию. |
| JLPT | [Сообщение Japan Foundation](https://www.jpf.go.jp/e/information/2026/notice_jlpt20261127.html): официальный сайт на обслуживании. PDF и сборник ведут на заглушку, поддомен отвечал 503. [Irodori](https://www.irodori.jpf.go.jp/en/starter/pdf.html) доступен для тренировки навыка, не пробник JLPT. |

Проверено: `node --test tests/exam-diagnostic.test.js` и `NERIO_CHROMIUM=/path/to/chromium python tests/wave13-exam-diagnostic-browser.py`: 375/1280 px в светлой и тёмной теме, сохранение после перезагрузки, изменение курса по часам, официальные ссылки и честные ограничения, без внешних запросов и POST из формы. В платных продуктах и аккаунтах организаторов не входили.
