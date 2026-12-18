# Источники: вторая сверка 18 декабря 2026

Продолжение [первой сверки](./SOURCES-2026-12-18.md), не её замена. В патче четыре из 15 программ с выпадением цитат или ошибкой проверки. Другие программы и реестр доменов не изменены. Первая сверка уже в `main`; новый патч накладывается прямо на `37f6cf77`, без прежних патчей.

| Программа | Что изменилось | Официальный источник |
|---|---|---|
| Middlebury College | Для набора 2027–2028 срок подачи на финансовую помощь в Early Decision II перенесён на 1 февраля. Срок заявки на поступление остался 4 января. | [Календарь приёма](https://www.middlebury.edu/college/admissions/application-instructions-and-deadlines): «has extended the Early Decision 2 financial aid deadline to February 1». [Финансовая служба за 2027–2028](https://www.middlebury.edu/student-financial-services/apply-aid/first-year-and-transfer-students). |
| POSTECH | Для международного осеннего набора 2027 указано предварительное окно: конец марта — начало апреля. Справочник обещают в конце января или начале февраля. Точный день подачи не указан; даты в карточке не заполняли. Весеннее условие о школьном дипломе сохранено и подтверждено. | [График](https://adm-iu.postech.ac.kr/user/comm/menu/3317587a17a23d4dacdb9ffc4762bf4a/content/index.do): «Application Period Late March 2027 - Early April 2027». |
| ICU Japan | Цитата IELTS Academic 6,5 и название документа TOEFL/IELTS заново привязаны к опубликованному тексту. Это изменение написания и пробелов, не порога. | [Гайд и объявление о требованиях](https://www.icu.ac.jp/en/admissions/undergraduate/engdoc/); [таблица баллов](https://www.icu.ac.jp/en/admissions/undergraduate/images/27ELBA.pdf): «IELTS (Academic Module) 6.5 6.5(No change)». |
| NCKU | В вузовском PDF изменилось написание `Spring 2028`: тарифы для осени 2027 / весны 2028 по-прежнему не опубликованы, приведены ставки предыдущего года. Не переносили эти ставки на новый набор. | [Официальный PDF](https://oia.ncku.edu.tw/var/file/32/1032/img/5242/NCKUAdmissionProspectusforInternationalStudents2027Fall2028Spring.pdf): «The tuition and miscellaneous fees for international students for the Fall 2027/Spring 2028 have not yet been announced». |

В материалах, справках и карточках эссе ICU, NCKU и POSTECH обновлены привязки к снимкам: процитированные фрагменты сверены повторно, требования не изменены. Для каждого из четырёх запущен отдельный `python -m tools.check --now` на копии с одной карточкой, а не полная ночная проверка.

## Остаток из 15

**Девять ещё требуют редакторской сверки или исправления прогона:** Denison, Hokkaido MJSP, HSE, KAIST, Nagoya G30, Nazarbayev, NTU Singapore, Qatar University и Warwick. Qatar University и HSE требуют сверки многих утверждений после больших изменений страниц, а не обновления хеша целиком. Защищённые программы и оставшиеся сетевые ошибки описаны в первом отчёте; этот патч их не закрывает.

**Rice и LSE оставлены без правки, проверено 18.12.2026:**

- [Rice, сроки для иностранцев](https://financialaid.rice.edu/apply-aid/international-students), в блоке Early Decision II на действующей странице: «Jan. 15 Due 2027-2028 CSS Profile». В редакционной строке Nerio пока осталось 4 января для CSS Profile, что не следует смешивать со сроком поступления. На [странице приёма](https://admission.rice.edu/apply/first-year-international-applicants) IELTS указан как Academic, с баллом 7,0.
- [LSE, таблица английского](https://www.lse.ac.uk/study-at-lse/Undergraduate/Prospective-Students/How-to-Apply/English-language-requirements) сейчас пишет «TOEFL iBT (including Home and Paper Editions) 5 overall» и указывает 5 по каждой части за один экзамен. Таблица больше не показывает отдельные 100 по старой шкале. Из отсутствия строки нельзя заключить, что старые сертификаты отклоняют. Сбор за подачу опирается на отдельно сохранённый источник UCAS: основной снимок LSE его не подтверждает и не опровергает.

### Как воспроизвести блокирующую ошибку утверждения

На отдельном рабочем дереве сохранить действующие официальные снимки для `rice-university` через `tools.fetch`, скопировать текущую запись в предложенную папку и заменить только указанную выше цитату IELTS на дословную цитату нового снимка, сохранив `applyChannel`. Вызвать `python -m tools.review rice-university --by-assistant --proposed-dir=<каталог>`. Фактический отказ: `applyChannel.routes[1].url: ссылка не найдена в снимке источника`. Утверждение не перезаписывает запись. В основном снимке URI ссылки Common App не входит в извлечённый видимый текст. Для этих ссылок есть отдельные доказательства; общая проверка текущей утверждённой записи их учитывает. У LSE тот же класс расхождения проявляется как «условие 23: fee: цитата не найдена в тексте источника». Не удалять действующие ссылки или сборы ради прохождения `review` и не менять дату проверки таких записей. Исправление проверки отдельно; этот патч её не ослабляет и не трогает.
