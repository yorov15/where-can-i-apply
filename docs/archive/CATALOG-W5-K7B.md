# К7B: Германия и Турция

База `506137a1`, проверка первичных страниц 18.12.2026. Добавлено 25 разных вузовских маршрутов: Германия 23, Турция 2. Одна карточка на вуз назначения; общие подготовительные центры отдельно как дополнительные стипендии не считались. Это не 25 полных грантов и не 25 открытых конкурсов.

**Для кого.** Немецкие маршруты доступны поступающим с иностранным аттестатом, который признан достаточным для *непрямого* доступа. Это не обещание приёма с любым одиннадцатилетним аттестатом: решение зависит от документа, прежнего образования, специальности, немецкого и отбора. Отбор, учебный взнос и расходы на жизнь разделены. Ни одна из 25 карточек не обещает полное содержание. У Saarland бесплатна подготовка VSI, но он не гарантирует нулевую плату за любой следующий бакалавриат.

Пример из региона: [официальная памятка МИД Германии для обращения в Душанбе](https://duschanbe.diplo.de/tj-ru/service/05-visaeinreise/1680800-1680800) прямо предусматривает «Условный допуск на обучение/учебный колледж» и требует подтверждения финансов. [Майнц](https://www.studium.uni-mainz.de/meine-bewerbung/bewerbung-international/anerkennung/laenderhinweise/) отдельно описывает, какие периоды вузовской учёбы признаёт для Киргизии, Таджикистана и Узбекистана; из этого не следует, что у *каждого* школьника они обязательны. Признание аттестата в одном вузе нельзя автоматически переносить на все 23.

**Обязательные расходы.** Для 7 немецких маршрутов установлен платный профильный курс до бесплатного высшего образования: Фрайберг (1), Циттау/Дрезден HTWD/Лейпциг HTWK (3), Ганновер/Гёттинген/Брауншвейг (3). В Дармштадте обязательный курс T/G без платы за занятия, но за FSP берут €100: это восьмой маршрут с отдельно подтверждённым расходом на экзамен или курс. В других случаях неподтверждённую стоимость подготовки нельзя считать нулевой. Семестровые взносы и жильё не являются tuition. У двух турецких вузов подтверждён механизм полной оплаты учёбы, но не новый конкурс: у IZU последний опубликованный цикл закрыт, у FSMVU обновляется раздел критериев. В обоих случаях `tuition: null` для следующего цикла, `living: false`.

**Расхождения.** [Действующая страница тарифа колледжа в Циттау](https://studienkolleg.hszg.de/leben-lernen): «FSP: 2.100,00 €/Semester»; тариф подтверждает и официальный раздел приёма. Старая английская FAQ про отсутствие платы за колледж не используется как обещание. [Немецкая страница ганноверского колледжа](https://www.stk.uni-hannover.de/beratung-hilfe/): «Aufnahmetest: 50 Euro Studienbeitrag Studienkolleg: 350 EUR (pro Semester)». Информационный портал нижнесаксонских вузов подтверждает 50/350; прежнее значение 30/250 на английской странице колледжа не взято. Размер сбора на сам бакалавриат не равен этому тарифу.

**Исключено.** [Кассель](https://www.uni-kassel.de/einrichtung/en/studienkolleg/application-and-admittance.html): «will only run one more intake, for the 2026/27 academic year»; ни Кассель, ни устаревшее направление туда из Фульды не включены. [TOBB ETÜ](https://www.etu.edu.tr/en/uluslararasi/sayfa/tuition-fees-and-scholarship-opportunities) публикует при поступлении скидки «25%, 50%, or 75%». Полный waiver на следующий term после начала учёбы не посчитан как полная входная стипендия. Уже имевшиеся в базе FU/TU Berlin, LMU/TUM, Bilkent, Koç, Özyeğin и другие не дублировались.

**Сроки.** Для Фрайберга указан первый обязательный рубеж подачи в uni-assist, не дата второй заявки. Для Кайзерслаутерна указан онлайн-срок, а дата прихода документов почтой оставлена в шагах. У Эрфурта окно зависит от ограничения набора на программу. Ежегодные дни и месяцы без явно объявленного года оставлены в тексте; не превращены в якобы объявленный конкретный набор.

**Проверенные страницы:** 65 отдельных официальных URL, 36 хостов. Новые хосты относительно базы: hs-kl.de, iro.fsm.edu.tr, iso.fsm.edu.tr, issk-en.uni-mainz.de, studienkolleg-hamburg.de, studienkolleg.hszg.de, tu-freiberg.de, www.etit.tu-darmstadt.de, www.haw-kiel.de, www.hs-kl.de, www.hszg.de, www.htw-dresden.de, www.htwk-leipzig.de, www.issk.uni-mainz.de, www.izu.edu.tr, www.mwk.niedersachsen.de, www.stk.tu-darmstadt.de, www.stk.uni-hannover.de, www.studium.uni-mainz.de, www.tu-braunschweig.de, www.tu-ilmenau.de, www.uni-erfurt.de, www.uni-giessen.de, www.uni-goettingen.de, www.uni-halle.de, www.uni-hamburg.de, www.uni-hannover.de, www.uni-jena.de, www.uni-marburg.de, www.uni-passau.de, www.uni-rostock.de, www.uni-saarland.de, www.uni-weimar.de, www.uni-wuerzburg.de, www.wiwi.uni-halle.de, www2.uni-goettingen.de. Снимки и SHA-256 находятся в `raw/<id>/2026-12-18` и `source.pages` записи.

## Карточки: условия и дословные основания

### Брауншвейгский технический университет: поступление через Ганновер (`braunschweig-hannover-stk`)

В TU Braunschweig нет платы за обучение, но есть семестровый взнос. Проверка иностранных документов стоит €75. Отдельно платят за подготовку в Ганновере, это не полная стипендия.

- Запланируй €75 за проверку иностранных документов при подаче. [Основание](https://www.tu-braunschweig.de/en/international-students/application): «TU Braunschweig charges a fee of 75 Euro for the assessment of foreign qualifications which you have to pay when applying.».
- Через университет зарегистрируйся на вступительное испытание в Ганновере. Понадобится немецкий B1 или выше; вуз рекомендует выше минимума. [Основание](https://www.tu-braunschweig.de/en/international-students/application): «TU Braunschweig can only register you for the admission procedure at the Lower Saxony Studienkolleg in Hannover.».
- Покажи не меньше B1 по немецкому уже при подаче в колледж. [Основание](https://www.tu-braunschweig.de/en/international-students/application): «at least level B1 of German language proficiency at the time of application.».
- В бакалавриате семестровый взнос остаётся, даже когда за обучение не платят. [Основание](https://www.tu-braunschweig.de/en/international-students/courses/): «For your studies at TU Braunschweig you do not pay tuition fees».
- По немецкой странице самого колледжа: €50 за вступительный тест и €350 за семестр подготовительного курса, плюс семестровый взнос. [Основание](https://www.stk.uni-hannover.de/beratung-hilfe/): «Aufnahmetest: 50 Euro Studienbeitrag Studienkolleg: 350 EUR (pro Semester)».

### Технический университет Дармштадта: подготовительные курсы T/G (`darmstadt-studienkolleg-t-g`)

На обычном бакалавриате TU Darmstadt платы за обучение нет. Обязательный профильный курс T/G без платы за занятия, но за итоговый экзамен берут €100; семестровый взнос и жизнь отдельно.

- Обязательный T/G-курс бесплатен, экзамен FSP стоит €100. Не путай этот курс с другими платными языковыми программами. [Основание](https://www.stk.tu-darmstadt.de/studienkollegstart/kosten_stk/index.en.jsp): «no fee, but €100 examination entry fee for the Feststellungsprüfung».
- Подайся напрямую на специальность в TU Darmstadt, не в Studienkolleg. На летний семестр вуз указывает 15 октября, на зимний 15 апреля. [Основание](https://www.stk.tu-darmstadt.de/schwerpunktkurse_stk/tkurs_stk/bewerbung_tkurs_stk/index.en.jsp): «Closing dates for the TU Darmstadt are October 15 (for the summer semester) or April 15 (for the winter semester).».
- После перехода на бакалавриат семестровый взнос сохраняется. [Основание](https://www.etit.tu-darmstadt.de/studieren/faq_etit/index.en.jsp): «There are no tuition fees at TU Darmstadt. However, students have to pay a semester fee each semester.».
- Дождись приглашения университета на вступительное испытание. [Основание](https://www.stk.tu-darmstadt.de/schwerpunktkurse_stk/tkurs_stk/bewerbung_tkurs_stk/index.en.jsp): «The university will invite applicants who are accepted to the entrance examination at the Studienkolleg.».
- Сдай вступительный тест по немецкому. Для курса T дополнительно сдают математику. [Основание](https://www.stk.tu-darmstadt.de/schwerpunktkurse_stk/gkurs_stk/aufnahmeverfahren_gkurs_stk/index.en.jsp): «Applicants for T-course are required to take an additional test in mathematics, in addition to the German entrance examination.».

### Эрфуртский университет: гуманитарный или экономический курс G/W (`erfurt-preparatory-g-w`)

Только курсы G/W для гуманитарных и общественных направлений; в M/T Эрфурт не направляет. Обычное обучение бесплатно, но не проживание. Направления имеют разные сроки.

- На обычном бакалавриате нет платы за обучение. Не путай его с платными программами повышения квалификации. [Основание](https://www.uni-erfurt.de/en/studies/before-studies/student-orientation-days/information-for-first-semester-students): «The University of Erfurt does not charge tuition fees. Exceptions to this are further education master».
- Подайся на нужный бакалавриат в Эрфурт, а не напрямую в колледж. Вуз может условно направить в Нордхаузен. [Основание](https://www.uni-erfurt.de/en/international/incoming/degree-seeking-students/study-at-the-university-of-erfurt/application): «you must apply for a bachelor's degree programme».
- Подтверди немецкий B1 для подготовительного курса. [Основание](https://www.uni-erfurt.de/en/international/incoming/degree-seeking-students/study-at-the-university-of-erfurt/language-and-admission-requirements): «To attend the Studienkolleg, students must have an intermediate level (B1) of German.».
- Выбирай G или W. К медицине или техническим наукам университет не направляет. [Основание](https://www.uni-erfurt.de/en/international/incoming/degree-seeking-students/study-at-the-university-of-erfurt/language-and-admission-requirements): «it only issues conditional admissions to the G or W course of the Studienkolleg, but not to the M or T course.».
- Обычное окно зимой 2027/28 начинается 1 мая, основной срок 15 июля; на некоторые направления без ограничения приёма можно позднее, до сентября. [Основание](https://www.uni-erfurt.de/en/international/incoming/degree-seeking-students/study-at-the-university-of-erfurt/application): «The application period is from 1 May to 15 July, and until September for unrestricted subjects.».

### Фрайбергская горная академия: платная подготовка T перед бесплатным бакалавриатом (`freiberg-technical-preparation`)

Плата на ступени бакалавриата не взимается. Но с летнего семестра 2027 за обязательный подготовительный путь платят: €800 за семестр курса и €200 за FSP. Подача стоит €100, сумму засчитывают при зачислении. Эта карточка про зимний T-курс.

- Не рассчитывай на бесплатную подготовку. С лета 2027 заявка €100, курс €800 за семестр, экзамен €200 во втором семестре. Сбор за заявку зачтут в плату за первый семестр при зачислении. [Основание](https://tu-freiberg.de/en/iuz/university-preparatory-program): «€100 application fee €800 course fee per semester €200 examination fee for the FSP».
- На зимний T-курс 2027/28 сначала обратись через uni-assist с 1 апреля до 15 июня. Получив условный допуск, подай заявку в колледж до 25 августа. [Основание](https://tu-freiberg.de/en/iuz/university-preparatory-program): «Application deadline via uni assist: 01.04. - 15.06. 2027, once you have received your conditional admission, application Studienkolleg until 25.08.2027 is possible».
- На самой университетской программе платы за учёбу нет; семестровый взнос остаётся. [Основание](https://tu-freiberg.de/en/studies/before-you-start-your-studies/central-student-advice-service/frequently-asked-questions): «There are no tuition fees at our university».
- T-курс идёт на немецком и ведёт к математическим, естественно-научным и инженерным направлениям. [Основание](https://tu-freiberg.de/en/iuz/university-preparatory-program): «a degree programme in a mathematics, natural sciences or engineering subject».
- Перед вступительным тестом подтверди немецкий B1, подготовь немецкий и математику. [Основание](https://tu-freiberg.de/en/iuz/university-preparatory-program): «Proof of German language proficiency at B1 level (Goethe, telc, DTZ, ÖSD, DSD)».

### Университет Фатиха Султана Мехмеда: полный грант на обучение, условия отбора уточняются (`fsmvu-international-tuition`)

Вуз описывает полное освобождение от платы за обучение. Оно не покрывает жильё или курс турецкого TÜMER. Условия нового конкурса обновляются: срок, квота и доступность для конкретного кандидата не подтверждены.

- Не включай общежитие или расходы на жизнь в ожидаемое покрытие. [Основание](https://iro.fsm.edu.tr/International-Office-New-Students--Scholarships): «100% Scholarships only cover tuition costs and do not provide for living or dormitory costs.».
- Перед подачей проверь обновлённые правила именно для бакалавров: пока здесь нет критериев 100%-го конкурса. Не ориентируйся на опубликованный ниже порог для магистрантов. [Основание](https://iro.fsm.edu.tr/International-Office-New-Students--Scholarships): «UNDERGRADUATE SCHOLARSHIP CONDITIONS 100% SCHOLARSHIP CONDITIONS This section is being updated.».
- Даже при гранте вуз не оплачивает подготовительный курс турецкого TÜMER. [Основание](https://iro.fsm.edu.tr/International-Office-New-Students--Scholarships): «The scholarship does not cover the costs of the Turkish Language preparatory courses (TÜMER).».
- Для подачи на бакалавриат нужно окончить школу или учиться в выпускном классе. Проверь также правила гражданства в условиях приёма. [Основание](https://iso.fsm.edu.tr/International-Relations-Office-Admissions-Undergraduate--Conditions-and-Procedures): «Must be a senior student or graduate of a high school».

### Гиссенский университет: направление в Studienkolleg через uni-assist (`giessen-mittelhessen-path`)

На бакалавриате JLU нет платы за обучение, но семестровый взнос остаётся. После проверки аттестата uni-assist определит, нужна ли подготовка; её сроки раньше обычных.

- Заложи семестровый взнос. Указанное университетом исключение из бесплатного обучения относится к магистратуре, а не к бакалавриату. [Основание](https://www.uni-giessen.de/en/study/courses/fees): «JLU Giessen does not charge tuition fees (except for the Master's course in Global Change».
- Подайся в JLU на будущую специальность через uni-assist. Если для твоего аттестата нужен подготовительный курс, тебя направят на него. [Основание](https://www.uni-giessen.de/en/international-pages/study/application/ug/application?set_language=en): «Uni-assist will automatically assign you to a preparatory course if this is required in your case.».
- Проверь срок именно подготовительного курса: он раньше срока обычной заявки. [Основание](https://www.uni-giessen.de/en/international-pages/study/application/ug/application?set_language=en): «The preparatory college has earlier application deadlines than regular study programmes.».
- Приложи сертификат из отдельного списка для Studienkolleg: например Goethe B2, telc Deutsch B2 или TestDaF 4 × TDN 3. Не путай с языковым минимумом прямого поступления. [Основание](https://www.uni-giessen.de/en/international-pages/study/language-proficiency/application?set_language=en): «telc Deutsch B2 Goethe certificate B2 (adults or young learners) TestDaF (4 x TDN 3)».

### Гёттингенский университет: подготовка в Ганновере (`goettingen-hannover-stk`)

Платы за обычное обучение в государственном вузе нет. Подготовительный колледж в Ганновере платный; расходы на поступление и жизнь не покрыты. Заявка идёт через Гёттинген. Отдельно: €65 за проверку аттестата в семестре подачи, если нет освобождения.

- Не путай бесплатное обучение в университете с расходами на подготовку и жизнь. [Основание](https://www.uni-goettingen.de/en/614479.html): «there are no tuition fees at public universities in Germany.».
- Подайся в Гёттинген на одну желаемую специальность; по ней тебя регистрируют на испытание в Ганновере. [Основание](https://www2.uni-goettingen.de/en/639711.html): «you must first apply a regular application for the subject you would like to study later».
- Для колледжа обычные окна — 1 марта – 30 апреля и 1 сентября – 31 октября. Летом курс G не предлагается. [Основание](https://www2.uni-goettingen.de/en/639711.html): «the G-course will not be offered by the Studienkolleg Hannover in the summer semester».
- По немецкой странице самого колледжа: €50 за вступительный тест и €350 за семестр подготовительного курса, плюс семестровый взнос. [Основание](https://www.stk.uni-hannover.de/beratung-hilfe/): «Aufnahmetest: 50 Euro Studienbeitrag Studienkolleg: 350 EUR (pro Semester)».
- В колледж Ганновера нужен минимум B1 по немецкому для участия во вступительном испытании. [Основание](https://www.uni-hannover.de/en/studium/vor-dem-studium/bewerbung-zulassung/voraussetzungen-zum-studium/studienkolleg): «A German language certificate at least at level B1 is required for participation.».
- Гёттинген берёт €65 за проверку иностранного аттестата один раз за семестр подачи, если у тебя нет освобождения. Если сбор нужен, перечисли его до срока подачи; это отдельно от €50 за тест и €350 за семестр в колледже Ганновера. [Основание](https://www2.uni-goettingen.de/en/639711.html): «The University of Göttingen charges once per each semester of application a fee of 65 euros for the evaluation of foreign higher education entrance qualifications. Unless you are exempt from this fee, please pay by bank transfer by the application deadline at the latest.».

### Университет Галле-Виттенберг: государственный Studienkolleg в Галле (`halle-landesstudienkolleg`)

Вуз не берёт плату за обучение, но взимает семестровый сбор. В государственный подготовительный колледж подают через uni-assist; одного аттестата без языкового подтверждения недостаточно.

- Оплачивай семестровый взнос: он остаётся и при бесплатном обучении. [Основание](https://www.wiwi.uni-halle.de/studienangebot/bachelor_busecon/): «MLU Halle-Wittenberg does not charge tuition fees but only a small administration fee per semester.».
- Подай заявление на Studienkolleg только через uni-assist. Приложи аттестат, оценки и требуемые переводы. [Основание](https://www.uni-halle.de/ssc/bewerbungsinformationen/studienkolleg/): «Applications for Landesstudienkolleg Halle must be submitted exclusively through uni-assist».
- Подтверди B2 по всем четырём языковым навыкам. Справка о посещении курса не подходит. [Основание](https://www.uni-halle.de/ssc/bewerbungsinformationen/studienkolleg/): «Any B2 certificate can be accepted with result B2 (acc. to CEFR) in all four testing parts».
- Обычные сроки: 15 июля на зиму, 15 января на лето. На обработку в uni-assist вуз отводит около 4–6 недель. [Основание](https://www.uni-halle.de/ssc/bewerbungsinformationen/studienkolleg/): «Application Deadlines Winter semester Summer semester 15 July 15 January».

### Университет Гамбурга: год подготовки перед бакалавриатом (`hamburg-studienkolleg`)

Обучение в вузе без платы за учёбу, но семестровый взнос остаётся. Маршрут начинается не с автоматического зачисления в вуз, а с годовой подготовки на немецком. Стипендия на жизнь не подтверждена.

- Учти обязательный семестровый взнос даже при отсутствии платы за учёбу. [Основание](https://www.uni-hamburg.de/en/studium/campus-leben/finanzen): «the University of Hamburg abolished tuition fees. Thus, students only have to cover a semester contribution.».
- Подай заявление в Studienkolleg Hamburg. После итогового экзамена подай отдельную заявку на своё направление в университете. [Основание](https://www.uni-hamburg.de/en/campuscenter/studienangebot/international/studienkolleg-hamburg.html): «If you pass the assessment test, you can apply for your subject of choice at Universität Hamburg.».
- Курс длится год и идёт на немецком. [Основание](https://www.uni-hamburg.de/en/campuscenter/studienangebot/international/studienkolleg-hamburg.html): «year-long courses (language of instruction: German) to prepare for the assessment test.».
- Обычное окно подачи в колледж: 1 января – 1 марта на зимний семестр и 1 июля – 1 сентября на летний. Отдельно соблюдай срок для бакалавриата после FSP. [Основание](https://studienkolleg-hamburg.de/bewerbung/uebersicht-termine/): «vom 1. Januar bis zum 1. März für das Wintersemester».

### Ганноверский университет имени Лейбница: профильный год в Studienkolleg (`hannover-studienkolleg-bachelor`)

На обычном первом бакалавриате платы за учёбу нет, но есть семестровый взнос. До этого профильный год платный: вступительный экзамен €50, обучение в Studienkolleg €350 в семестр. Жильё отдельно.

- Для подготовительного года рассчитай €50 за вступительный тест и €350 за семестр курса, помимо семестрового взноса. [Основание](https://www.stk.uni-hannover.de/beratung-hilfe/): «Aufnahmetest: 50 Euro Studienbeitrag Studienkolleg: 350 EUR (pro Semester)».
- Выбери нужный бакалавриат и подайся в университет. Напрямую в государственный Studienkolleg подать нельзя. [Основание](https://www.uni-hannover.de/en/studium/vor-dem-studium/bewerbung-zulassung/voraussetzungen-zum-studium/studienkolleg): «It is not possible to apply directly to the preparatory college.».
- Подтверди немецкий минимум B1, чтобы получить допуск к вступительному испытанию. [Основание](https://www.uni-hannover.de/en/studium/vor-dem-studium/bewerbung-zulassung/voraussetzungen-zum-studium/studienkolleg): «A German language certificate at least at level B1 is required for participation.».
- Нижняя Саксония отменила обычную плату за учёбу в вузе. Это не отменяет отдельный тариф колледжа. [Основание](https://www.mwk.niedersachsen.de/startseite/hochschulen/studium/studieren_ohne_studienbeitrage/studieren-in-niedersachsen-ohne-studienbeitrage-178839.html): «Mit der Abschaffung der Studienbeiträge zum Wintersemester 2014/15 wurden finanzielle Zugangshürden abgeschafft».

### Высшая школа Киля: Studienkolleg земли Шлезвиг-Гольштейн (`haw-kiel-preparatory`)

Профильная подготовка и её экзамены бесплатны, семестровый взнос обязателен. Экзамен даёт доступ по профилю именно в вузы прикладных наук. У отдельных платных форматов свои условия. За зачисление берут €100; медицинская страховка обязательна.

- За занятия и экзамены самого Studienkolleg платы нет; семестровый взнос остаётся. [Основание](https://www.haw-kiel.de/en/degree-courses/information-for-prospective-students/preparatory-college-schleswig-holstein/costs-charges-expenses-fees/): «The teaching and tests at the Preparatory College Schleswig-Holstein are free of charge.».
- Проверь право на высшее образование в стране школы, подготовь немецкий B1 и сдай вступительный экзамен по немецкому и математике. [Основание](https://www.haw-kiel.de/en/degree-courses/information-for-prospective-students/preparatory-college-schleswig-holstein/): «German language skills (at least "Certificate German" B1 ) passing an entrance exam in the subjects German and Mathematics».
- На обычной программе высшей школы нет платы за учёбу; проверь дополнительные сборы своего формата. [Основание](https://www.haw-kiel.de/en/degree-courses/information-for-prospective-students/application-international-application-admission/enrolment-information-for-new-students/fees/): «There are no tuition fees at Kiel University of Applied Sciences.».
- После двух семестров сдай FSP. Она допускает на выбранный профиль в вуз прикладных наук, но не на любой факультет любого университета. [Основание](https://www.haw-kiel.de/en/degree-courses/information-for-prospective-students/preparatory-college-schleswig-holstein/): «This degree enables you to study in the chosen focus area at a university of applied sciences in Germany.».
- При зачислении в Киль взимается €100, отдельно от семестрового взноса. За обучение и экзамены в подготовительном колледже платы нет. [Основание](https://www.haw-kiel.de/en/degree-courses/information-for-prospective-students/preparatory-college-schleswig-holstein/costs-charges-expenses-fees/): «The charge for the enrolment process at the Kiel University of Applied Sciences amounts 100 Euro.».
- Для подготовительного колледжа нужна действующая медицинская страховка; её оплачивает студент. [Основание](https://www.haw-kiel.de/en/degree-courses/information-for-prospective-students/preparatory-college-schleswig-holstein/costs-charges-expenses-fees/): «Valid health insurance is required for study at the preparatory college.».

### Высшая школа Дрездена (HTWD): подготовка в Циттау (`htw-dresden-zittau`)

На первом бакалавриате платы за учёбу нет, но есть семестровый взнос. Перед ним подготовительный курс TI/WW в Циттау стоит €2 100 за семестр; FSP до €300. Эти расходы не покрыты.

- Учти семестровый взнос в Дрездене. [Основание](https://www.htw-dresden.de/en/international/coming-to-htw-dresden/degree-studies-at-htw-dresden): «There is no tuition fee at HTWD, but a semester fee is charged.».
- Подайся на место в HTWD через uni-assist; на вступительное испытание в Циттау тебя регистрирует HTWD. [Основание](https://www.htw-dresden.de/en/international/coming-to-htw-dresden/degree-studies-at-htw-dresden): «The registration for the entrance examination at the Studienkolleg Zittau/Görlitz is made by the HTWD».
- На немецкоязычный бакалавриат через FSP нужен сертификат B1. [Основание](https://www.htw-dresden.de/en/international/coming-to-htw-dresden/degree-studies-at-htw-dresden): «The applicant must present the German Certificate B1».
- По тарифу самого колледжа в Циттау, профильный курс TI/WW стоит €2 100 за семестр; отдельно за экзамен FSP до €300. Не перепутай с языковым курсом DSH. [Основание](https://studienkolleg.hszg.de/leben-lernen): «FSP: 2.100,00 €/Semester für die Vorbereitung auf die Feststellungsprüfung im TI- oder WW-Kurs».

### HTWK Лейпцига: прикладной бакалавриат через Циттау (`htwk-leipzig-zittau`)

На первом бакалавриате платы за учёбу нет, но есть семестровый взнос. Перед ним подготовительный курс TI/WW в Циттау стоит €2 100 за семестр; FSP до €300. Эти расходы не покрыты.

- На первом бакалавриате HTWK нет платы за учёбу. Это правило не отменяет семестрового взноса. [Основание](https://www.htwk-leipzig.de/studies/before-your-studies/financing-your-studies/): «there are no tuition fees for first degree programmes (Bachelor) at HTWK Leipzig.».
- Проверь эквивалентность аттестата. Если нужен FSP, подавай заявку через uni-assist и готовься к вступительному испытанию в Циттау. [Основание](https://www.htwk-leipzig.de/studies/before-your-studies/how-to-apply/): «Preparations for the exam take place at the Studienkolleg and require getting a good grade in the placement test.».
- С B1/B2 срок подачи через uni-assist раньше, чем при прямом входе с C1: обычные периоды 1 апреля – 15 июня и 1 ноября – 15 декабря. [Основание](https://www.htwk-leipzig.de/studies/before-your-studies/how-to-apply/): «Deadlines With B1/B2: April 1 - June 15 and November 1 - December 15».
- По тарифу самого колледжа в Циттау, профильный курс TI/WW стоит €2 100 за семестр; отдельно за экзамен FSP до €300. Не перепутай с языковым курсом DSH. [Основание](https://studienkolleg.hszg.de/leben-lernen): «FSP: 2.100,00 €/Semester für die Vorbereitung auf die Feststellungsprüfung im TI- oder WW-Kurs».

### Технический университет Ильменау: подготовка в Нордхаузене (`ilmenau-nordhausen-path`)

Университет не берёт плату за учёбу, но взимает семестровый взнос. При условном приёме в Studienkolleg подготовка в Нордхаузене длится год. Расходы на жизнь остаются.

- Учти обязательный семестровый взнос. [Основание](https://www.tu-ilmenau.de/en/international/campus-international/we4you/funding): «there are no tuition fees apart from the semester contribution.».
- Отправь документы об образовании через uni-assist: служба проверяет, нужен ли подготовительный год. [Основание](https://www.tu-ilmenau.de/en/international/come-in/degree-seeking-students/bachelor-master/application-with-foreign-certificates): «All applications to TU Ilmenau with international certificates will be submitted through uni-assist».
- Для подачи на бакалавриат нужен немецкий B1. Это не уровень прямого зачисления. [Основание](https://www.tu-ilmenau.de/en/international/come-in/degree-seeking-students/bachelor-master/application-with-foreign-certificates): «The minimum language levels required for application are B1 (Bachelor's application)».
- При условном допуске занимайся в Нордхаузене, а не на обычном языковом курсе. [Основание](https://www.tu-ilmenau.de/en/international/come-in/degree-seeking-students/bachelor-master/application-with-foreign-certificates): «You will then attend the Thuringian State Studienkolleg in Nordhausen and prepare for your studies in Ilmenau within a year».
- Для аттестатов не из ЕС/ЕЭЗ на бакалавриат принимают на зиму. Обычное окно: 16 января – 30 сентября, не летний набор. [Основание](https://www.tu-ilmenau.de/en/international/come-in/degree-seeking-students/bachelor-master/application-with-foreign-certificates): «Bachelor studies Winter semester: January 16 to September 30 Summer semester: No application for summer semester for all bachelor programs».

### Стамбульский университет Сабахаттина Заима: конкурс полного освобождения от платы (`izu-international-full`)

В последнем объявленном конкурсе 100%-ный грант отменял плату за учёбу и депозит, но не покрывал проживание. Срок был 1 сентября 2026. Квота, покрытие и дата следующего набора не подтверждены.

- Проверь на странице приёма, опубликованы ли правила следующего конкурса. На ней указан срок прошлого: 1 сентября 2026 года. [Основание](https://www.izu.edu.tr/en/international/international-prospective-students/admission-process): «Calendar Date Application Deadline 1 September 2026».
- В конкурсе 2026/27 обладатели полного гранта не платили депозит. [Основание](https://www.izu.edu.tr/en/international/prospective-student/tuition-fees): «No deposit is charged to candidates admitted with a 100% scholarship.».
- В конкурсе 2026/27 вуз принимал результаты SAT или YÖS либо своего стипендиального экзамена. [Основание](https://www.izu.edu.tr/en/international/international-prospective-students/admission-process): «A 100% scholarship quota is offered for students who have a SAT or YÖS score or who succeed in the scholarship exam».
- В конкурсе 2026/27 для Islamic Sciences вместо SAT или YÖS действовало исключение: вуз просил свидетельство хафиза. [Основание](https://www.izu.edu.tr/en/international/international-prospective-students/admission-process): «Candidates applying to the Islamic Sciences programme are asked for a Qur'an hafiz certificate instead of SAT/YÖS.».
- В опубликованных условиях вузовская стипендия покрывала только учёбу, а не жильё или другие личные расходы. [Основание](https://www.izu.edu.tr/en/international/international-prospective-students/admission-process): «Scholarships and discounts granted by the University cover only the tuition fee.».
- В конкурсе 2026/27 на полный грант требовался школьный средний балл не ниже 80%. Порог следующего набора не объявлен. [Основание](https://www.izu.edu.tr/en/international/international-prospective-students/admission-process): «Having a high school grade point average of at least 80%.».
- В конкурсе 2026/27 вуз просил мотивационное письмо и хотя бы одну рекомендацию. Список на следующий набор не объявлен. [Основание](https://www.izu.edu.tr/en/international/international-prospective-students/admission-process): «Statement of purpose (motivation letter). At least one letter of reference.».
- В конкурсе 2026/27 к участию допускались окончившие всю старшую школу вне Турции и рождённые в 2001 году или позже. [Основание](https://www.izu.edu.tr/en/international/international-prospective-students/admission-process): «Having completed all of high school education outside Turkey. Being born in 2001 or later».

### Йенский университет: через государственный Studienkolleg в Нордхаузене (`jena-nordhausen-preparation`)

Первое образование в Йене без платы за обучение при обычной продолжительности. Проживание не оплачено. Выбирай государственный Studienkolleg в Нордхаузене, а не частную альтернативу.

- Заложи расходы на проживание отдельно; вуз не берёт обычную плату за учёбу. При очень долгом обучении действуют исключения. [Основание](https://www.uni-jena.de/en/2070/financing-your-studies): «there are no tuition fees (unless students have studied for a very long time in Germany already).».
- Выбери государственный курс в Нордхаузене в заявке через Йену. [Основание](https://www.uni-jena.de/en/24350/preparatory-college-studienkolleg): «Public Studienkolleg Thüringen External link in Nordhausen.».
- Приложи подтверждение немецкого B2, например сертификат Goethe, telc или ÖSD. [Основание](https://www.uni-jena.de/en/24350/preparatory-college-studienkolleg): «Certificate B2 (Goethe Institute, telc, ÖSD».
- Подайся с 1 апреля по 31 мая на зимний семестр либо с 1 октября по 30 ноября на летний. [Основание](https://www.uni-jena.de/en/24350/preparatory-college-studienkolleg): «Application period for the summer semester: 1 October to 30 November Application period for the winter semester: 1 April to 31 May».
- Государственный подготовительный курс в Нордхаузене бесплатен. У частного центра в Йене отдельная плата. [Основание](https://www.uni-jena.de/en/24350/preparatory-college-studienkolleg): «Public Studienkolleg Thüringen External link in Nordhausen. Participation is free.».

### Высшая школа Кайзерслаутерна: подготовка по технике и экономике (`kaiserslautern-isk-t-w`)

Без платы за обучение в государственном вузе Рейнланд-Пфальца. Подготовка к профильному экзамену T/TI или W/WW; семестровый взнос, жильё и дорога отдельно.

- Учти семестровый сбор отдельно от обучения: вуз не берёт плату за учёбу. [Основание](https://www.hs-kl.de/en/international/from-abroad/costs): «You do not have to pay any tuition fees in Rheinland-Pfalz. Social contribution».
- Выбери технический или экономический курс, если аттестат даёт непрямой доступ. [Основание](https://hs-kl.de/en/international/internationales-studienkolleg): «Technology (T/TI) Economics (W/WW)».
- На зиму 2027/28 отправь онлайн-заявку до 15 апреля, 23:59 по летнему времени Германии. Дополнительные документы по почте должны поступить до 15 мая. [Основание](https://hs-kl.de/en/international/internationales-studienkolleg): «April 2027 (23.59 Uhr MESZ) möglich - Ihre ergänzenden Bewerbungsunterlagen erwarten wir per Post bis zum 15. Mai 2027».
- Это профильная подготовка, а не отдельный языковой курс. [Основание](https://hs-kl.de/en/international/internationales-studienkolleg): «We do NOT offer German or integration courses for international prospective students.».
- Подай сертификат немецкого минимум B2 для международного Studienkolleg. [Основание](https://www.hs-kl.de/international/internationales-studienkolleg/bewerbung): «mindestens ein Sprachzertifikat auf dem Niveau B2».
- Колледж сообщил 16 ноября, что портал для зимы 2027/28 открыт. Сам день начала приёма из этого сообщения не следует. [Основание](https://hs-kl.de/en/international/internationales-studienkolleg): «16.11.2026: Bewerbung zum Wintersemester 2027/28 Das Online-Bewerbungsportal ist geöffnet».

### Майнцский университет: подготовительный курс ISSK (`mainz-issk-first-degree`)

Первое высшее образование в Майнце без платы за учёбу. На бакалавриате остаётся семестровый взнос; ISSK также не берёт плату за подготовительные занятия. Жильё не оплачено.

- Учти семестровый сбор: первое высшее бесплатно, зачисление без взноса не оформят. [Основание](https://www.studium.uni-mainz.de/en/starting-your-studies/starting-your-studies-as-an-international-student/degree-seeking/): «Your first degree is tuition-free. To be enrolled at JGU, you must pay a fee each semester.».
- Проверь, даёт ли твой аттестат непрямой доступ. В этом случае подготовься к Feststellungsprüfung на профильном курсе ISSK. [Основание](https://www.issk.uni-mainz.de/en/studienkolleg/): «To prepare for the assessment test, ISSK offers preparatory courses, the so-called focus courses.».
- Подай на осенний поток до 15 мая или на весенний до 15 ноября. Подача на степень после экзамена отдельная. [Основание](https://www.issk.uni-mainz.de/en/studienkolleg/): «Fall semester: Application until May 15».
- У ISSK нет платы за профильный курс; это не освобождение от семестрового сбора и расходов на жизнь. [Основание](https://issk-en.uni-mainz.de/preparatory-college-studienkolleg/): «No tuition fees Courses in key qualifications».
- Если для признания аттестата в Майнце потребуются периоды учёбы в Таджикистане, их учитывают в государственном или признанном частном вузе этой страны. Это не означает, что университет нужен каждому выпускнику. [Основание](https://www.studium.uni-mainz.de/meine-bewerbung/bewerbung-international/anerkennung/laenderhinweise/): «Die nachzuweisenden Studienzeiten müssen an einer staatlichen oder einer staatlich anerkannten privaten Hochschule in Tadschikistan erbracht worden sein.».

### Марбургский университет: подготовка в Studienkolleg Mittelhessen (`marburg-mittelhessen-path`)

Обучение в Марбурге без платы за учёбу, но с семестровым взносом. В Studienkolleg после вступительного испытания распределяют по профильному курсу.

- Заложи семестровый взнос отдельно: платы за учёбу в Марбурге нет. [Основание](https://www.uni-marburg.de/en/fb19/studies/information-for-international-students-incomings-1): «At Philipps-Universität Marburg , there are no tuition fees for students.».
- Пройди вступительное испытание и выбери профиль G, M, T или W в соответствии с будущей специальностью. [Основание](https://www.uni-marburg.de/en/studienkolleg/spezialisation-modules): «start in your specialized module (labeled "G," "M," "T," or "W") depending on what program you want to pursue».
- Обычная продолжительность профильных занятий — два семестра. [Основание](https://www.uni-marburg.de/en/studienkolleg/spezialisation-modules): «Tuition in specialized modules at the Studienkolleg generally takes one year (= two semesters).».
- Выбери специальность Марбургского университета в uni-assist; оттуда передают заявку на вступительное испытание колледжа. [Основание](https://www.uni-marburg.de/en/studienkolleg/spezialisation-modules/entrance-test-and-application/application-process): «You have to apply via uni-assist for a study program at either the Philipps University of Marburg».
- Приложи подтверждение немецкого из списка колледжа: например Goethe B2, telc Deutsch B2 или TestDaF 4 × TDN 3. [Основание](https://www.uni-marburg.de/en/studienkolleg/spezialisation-modules/entrance-test-and-application/copy_of_german-language-qualification): «Goethe Certificate B2 (young people and adults) TestDaF 4 x TDN 3 telc Deutsch B2».

### Университет Пассау: номинация в мюнхенский Studienkolleg (`passau-munich-preparatory`)

В Пассау нет обычной платы за учёбу, но взимают семестровый взнос. Для непрямого допуска могут направить в Мюнхен; сначала нужно обратиться в Пассау.

- Учти семестровый взнос и возможные небольшие сборы за отдельные услуги. [Основание](https://www.uni-passau.de/en/study/faqs/): «There are no tuition fees in the conventional sense.».
- Подайся в Пассау на бакалавриат. С письмом о направлении зарегистрируйся на вступительное испытание мюнхенского Studienkolleg. [Основание](https://www.uni-passau.de/en/applicants-from-united-states/studienkolleg): «With the nomination letter, you can register for the entrance exam (Aufnahmeprüfung) of the Studienkolleg.».
- Нужен немецкий как минимум B2 до начала колледжа. [Основание](https://www.uni-passau.de/en/applicants-from-united-states/studienkolleg): «The Studienkolleg in Munich requires German language proficiency at a minimum level of B2».
- Университет подтверждает для иностранных документов: заявитель не подаётся в Studienkolleg самостоятельно, а получает направление в Мюнхен от университета. [Основание](https://www.uni-passau.de/bewerbung-einschreibung/bewerbung-ueber-uni-assist): «Sie erhalten dann eine Einladung zum Aufnahmetest am Studienkolleg München».

### Ростокский университет: бакалавриат после внешнего Studienkolleg (`rostock-studienkolleg-path`)

За учёбу в Ростоке платы нет. Собственного Studienkolleg у вуза нет: он указывает соседние колледжи в Висмаре и Гамбурге. Расходы на внешнюю подготовку проверяй у выбранного колледжа.

- Плата за обучение в Ростоке не взимается, но семестровый взнос остаётся. [Основание](https://www.uni-rostock.de/studium/lebensraum-hochschule/finanzierung/bafoeg/): «An der Universität Rostock fallen keine Studiengebühren an.».
- Выбери внешний Studienkolleg под свой профиль. Висмар предлагает W и T; Росток также указывает колледж в Гамбурге. [Основание](https://www.uni-rostock.de/en/study/international-students/degree-students): «There is no Studienkolleg at the University of Rostock; the nearest Studienkollegs are:».
- Сдай языковую и предметную части Feststellungsprüfung. Успешный экзамен заменяет отдельное подтверждение языка. [Основание](https://www.uni-rostock.de/en/study/international-students/degree-students): «Those who pass the assessment test no longer have to provide separate proof of language proficiency.».

### Саарский университет: международный подготовительный курс VSI (`saarland-vsi`)

В VSI нет платы за подготовку, но есть семестровый взнос. На большинстве программ вуза платят только взнос. Допуск ограничен перечнем бакалавриатов, на произвольное направление после VSI перейти нельзя.

- Семестровый взнос обязателен, сама подготовительная программа бесплатна. [Основание](https://www.uni-saarland.de/en/international-foundation-programmes.html): «You do not have to pay tuition fees during the international foundation programme - only the small semester fee».
- Закажи VPD в uni-assist для подтверждения непрямого допуска. Вторым шагом подайся на выбранный профиль VSI. [Основание](https://www.uni-saarland.de/en/international-foundation-programmes.html): «The first step is to request preliminary review documentation (VPD) from uni-assist».
- Выбери профиль до подачи: STEM, бизнес/экономика или гуманитарные науки. Не каждый бакалавриат доступен после VSI. [Основание](https://www.uni-saarland.de/en/international-foundation-programmes.html): «students on a VSI international foundation programme only have access to a limited number of Bachelor's degree programmes.».
- Немецкий до подачи не обязателен. На бизнес/экономику нужен английский минимум B1; у гуманитарных программ есть свои языковые требования. [Основание](https://www.uni-saarland.de/en/international-foundation-programmes.html): «VSI Business Science and Economics: Proof of proficiency in English (at least B1)».
- Перед выбором степени проверь её условия: на большинстве программ вуза только семестровый взнос. [Основание](https://www.uni-saarland.de/en/international-foundation-programmes.html): «For most degree programmes, students only need to pay the semester fee.».

### Баухаус-Университет Ваймара: бакалавриат через Нордхаузен (`weimar-bauhaus-preparatory`)

Ваймар не берёт плату за учёбу; все студенты платят семестровый взнос. Для непрямого допуска вуз указывает Нордхаузен. По творческим специальностям учитывай отдельное испытание.

- Оплачивай семестровый взнос; он не является платой за обучение. [Основание](https://www.uni-weimar.de/en/university/international/to-weimar/exchange-studies/semester-contribution/): «There are no tuition fees at Bauhaus-Universität Weimar. However, all students pay a "semester contribution".».
- Проверь право на прямое зачисление. Если нужен Studienkolleg, за поступающих в Ваймар отвечает Нордхаузен. [Основание](https://www.uni-weimar.de/en/studies/application/): «The STUDIENKOLLEG NORDHAUSEN 🡢 is responsible for applicants to the Bauhaus-Universität.».
- На творческих направлениях из перечня на странице отдельно пройди испытание. [Основание](https://www.uni-weimar.de/en/studies/application/): «you must first pass the artistic aptitude test.».
- На большинстве направлений нужно подтвердить немецкий; проверь требования именно своей программы. [Основание](https://www.uni-weimar.de/en/studies/application/): «For the majority of degree programmes at the Bauhaus-Universität Weimar, you will need to demonstrate proficiency in German.».

### Вюрцбургский университет: поступление через Studienkolleg (`wuerzburg-munich-studienkolleg`)

На первом высшем обычно нет платы за обучение, но нужен семестровый взнос. Если аттестат даёт непрямой допуск, предусмотрен двухсеместровый курс и экзамен.

- Заложи семестровый взнос: обычно университет не берёт плату за обучение. [Основание](https://www.uni-wuerzburg.de/studium/studienangelegenheiten/bewerbung-und-einschreibung/internationale-vollstudierende/einschreibung-semesterbeitrag/): «An der Universität Würzburg gibt es in der Regel keine Studiengebühren.».
- Запроси VPD в uni-assist; Вюрцбург обычно требует её от иностранцев. [Основание](https://www.uni-wuerzburg.de/studium/studienangelegenheiten/bewerbung-und-einschreibung/internationale-vollstudierende/bewerbung/studienkolleg/): «Internationale Bewerber:innen benötigen an der Universität Würzburg i.d.R. eine Vorprüfungsdokumentation von uni-assist».
- При непрямом допуске пройди два семестра подготовки и сдай Feststellungsprüfung. [Основание](https://www.uni-wuerzburg.de/studium/studienangelegenheiten/bewerbung-und-einschreibung/internationale-vollstudierende/bewerbung/studienkolleg/): «müssen eine Feststellungsprüfung ablegen, auf die Sie sich im Studienkolleg in einem zweisemestrigen Kurs vorbereiten.».
- При подаче нужна официально заверенная копия сертификата немецкого как минимум B2. [Основание](https://www.uni-wuerzburg.de/studium/studienangelegenheiten/bewerbung-und-einschreibung/internationale-vollstudierende/bewerbung/studienkolleg/): «mit mindestens dem Niveau B 2 (Note "gut" wird empfohlen) in amtlich beglaubigter Form vorlegen.».
- На летний семестр документы должны поступить к 15 января, на зимний к 15 июля. Это даты получения, а не отправки. [Основание](https://www.uni-wuerzburg.de/studium/studienangelegenheiten/bewerbung-und-einschreibung/internationale-vollstudierende/bewerbung/studienkolleg/): «Für das Sommersemester: 15. Januar* Für das Wintersemester: 15. Juli* *Eingangsfristen».

### Высшая школа Циттау/Гёрлица: платный курс TI/WW перед бесплатным бакалавриатом (`zittau-goerlitz-fsp`)

На бакалавриате оплачивается только семестровый взнос. Подготовка к FSP на TI/WW стоит €2 100 за семестр, экзамен до €300. Тариф за отдельный языковой DSH не заменяет стоимость FSP.

- Запланируй €2 100 за семестр TI/WW до бакалавриата. Это профильная подготовка, не DSH за €800. [Основание](https://studienkolleg.hszg.de/leben-lernen): «FSP: 2.100,00 €/Semester für die Vorbereitung auf die Feststellungsprüfung im TI- oder WW-Kurs».
- Подавайся именно в сроки подготовки: на зиму 1 марта – 30 апреля, на лето 1 сентября – 31 октября. Вуз отдельно указывает даты получения полного комплекта. [Основание](https://www.hszg.de/en/international/wege-an-die-hszg/internationale-studierende/vollzeitstudium): «For the winter semester: March 1 - April 30 For the summer semester: September 1 - October 31».
- За экзамен FSP отдельно берут до €300. На самой программе высшего образования остаётся семестровый взнос. [Основание](https://studienkolleg.hszg.de/leben-lernen): «Prüfungsgebühren: FSP: bis zu 300,00 €».
- Не переноси тариф колледжа на бакалавриат. [Основание](https://www.hszg.de/en/international/wege-an-die-hszg/internationale-studierende/vollzeitstudium): «During your degree program, you'll only be required to pay the applicable semester fee.».
- На вступительное испытание нужен немецкий B1. [Основание](https://studienkolleg.hszg.de/en/studienkolleg-kopie/service-kontakt/faq-haeufig-gestellte-fragen-1): «To take the entrance exam, you must have German language skills at the B1 level.».
