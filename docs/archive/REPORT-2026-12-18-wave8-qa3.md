# QA3: ночная проверка и 16 ссылок

База: `132f1ce7`. Проверка 18 декабря 2026 из облачной среды, только чтение публичных сайтов.

## Почему падало действие

[Запуск от 18 декабря](https://github.com/yorov15/where-can-i-apply/actions/runs/50279975335/job/155083499810): checkout, Python и запись дат прошли. Красным стал именно шаг сверки (21 минута 25 секунд). В [публичных аннотациях](https://api.github.com/repos/yorov15/where-can-i-apply/check-runs/155083499810/annotations) среди ошибок видны пять HTTP 403 у Dartmouth и три ручных источника, которые не скачались, а также изменение страницы APU. Полный лог API без административного доступа не выдаёт.

- 403/429/5xx, обрыв, странный формат вместо заявленного файла и пустая страница не означают исчезновение источника. Они остаются в журнале, дату проверки не двигают и сами не красят прогон в красный.
- Два ответа 404/410 одного адреса или повторно не найденная дословная цитата из подписанного снимка дают **ПРОБЛЕМА**. Новый хеш без установленной утраты цитаты остаётся видимым поводом посмотреть разницу; он не считается новой проверкой условий.
- Для ручных источников сохраняется хеш стабильной пары скачиваний. Первая база без тревоги; подтверждённое изменение наблюдаемого текста показывается отдельно. Недоступная страница сохраняет прошлый хеш. При частичном/полном сбое фиксируется дата попытки, а не полной загрузки; повтор через 1 день для близкого срока, иначе через 7 дней. Если база уже сохранена, сборка сайта нужна только при изменении карточек.
- 14 ранее отмеченных архивных адресов перечислены точно в карточках. Их 404 показываются как уже известные, а не как новые. Общая пометка у программы не глушит 404 любого другого адреса; обе ссылки SKKU с 503 не получили архивного исключения.

## Что получилось с 16 адресами

14 исходных адресов вернули 404 и два 503. Ни для одного старого адреса не подтверждена полная замена с тем же набором и цитатами. Не подменяли доказательства 2026 материалами 2027, не переносили цитаты по одному заголовку из поиска. Остальные 112 прежних адресов с 403 и таймаутами не включались в повторный аудит.

| № волны 7 | Карточка | Исходный адрес (GET) | Официальный кандидат (GET) | Решение |
|---:|---|---|---|---|
| 1 | `beihang` | [404](https://is.buaa.edu.cn/en/info/1027/3061.htm) | [200](https://is.buaa.edu.cn/en/lxsq/Undergraduate.htm) | Набор 2027 также открывается по адресу [3617](https://is.buaa.edu.cn/en/info/1515/3617.htm); это новый цикл, не текст 2026. |
| 4 | `kadir-has` | [404](https://www.khas.edu.tr/en/ydy-faq) | [200](https://www.khas.edu.tr/en/frequently-asked-questions/) | Текущий общий FAQ открывается, но сам ведёт на прежний недоступный FAQ школы английского. |
| 6 | `mingachevir-state-university` | [404](https://mdu.edu.az/en/foreign-student/) | [200](https://mdu.edu.az/en/sehife/foreign-student) | Новый Foreign Student открывается; в тексте нет старого списка документов и сумм. |
| 7 | `nankai` | [404](https://ensie.nankai.edu.cn/info/1089/1167.htm) | [таймаут](https://ensie.nankai.edu.cn/info/1089/1357.htm) | HTTPS-объявление не ответило за 15 с; прямой [HTTP-адрес вуза](http://ensie.nankai.edu.cn/info/1089/1357.htm) открыл объявление 2027, а не историческую редакцию. |
| 8 | `nankai` | [404](https://ensie.nankai.edu.cn/info/1046/1337.htm) | [200](https://ensie.nankai.edu.cn/SCHOLARSHIP/CHINESE_GOVERNMENT_SCHOLARSHIP/University_Program.htm) | Раздел Type B нормален как навигация, не подтверждает конкретный архивный Youth of Excellence 2026. |
| 9 | `nankai` | [404](https://ensie.nankai.edu.cn/info/1046/1336.htm) | [200](https://ensie.nankai.edu.cn/info/1046/1360.htm) | Официальное объявление 1360 относится к 2027 и другому набору; не заменяет архив. |
| 10 | `nankai` | [404](https://ensie.nankai.edu.cn/info/1090/1327.htm) | [таймаут](https://ensie.nankai.edu.cn/info/1089/1357.htm) | По HTTP есть каталог нового цикла в объявлении 2027; прежний файл 2026 по новому адресу не подтверждён. |
| 12 | `renmin` | [404](http://iso.ruc.edu.cn/docs/2025-11/759ddbbb34f44a8583a7223a0015753e.pdf) | [503](https://iso.ruc.edu.cn/docs/2025-11/d35104c70d974ff0b1429927de8a5aa4.pdf) | По HTTPS официальный кандидат не открывается, HTTP-версия кандидата тоже 404; полный PDF Global BBA 2026 не получен. |
| 13 | `renmin` | [404](http://iso.ruc.edu.cn/docs/2025-11/e603910401c54121bb1438b3f3c534ec.pdf) | [503](https://iso.ruc.edu.cn/docs/2025-11/f79cdb88f9d74a9d9905712db70b3a3f.pdf) | HTTPS-кандидат 503, HTTP-кандидат 404; полный китайскоязычный гид 2026 не получен. |
| 14 | `renmin` | [404](http://iso.ruc.edu.cn/docs/2025-11/7344a99fd8c9438f88f72c7649244a00.pdf) | [503](https://iso.ruc.edu.cn/docs/2025-11/1ffa105f57444f2998440f671d9036e2.pdf) | HTTPS-кандидат 503, HTTP-кандидат 404; правила подтверждения гражданства не удалось сверить. |
| 15 | `renmin` | [404](http://iso.ruc.edu.cn/docs/2025-12/5150ae16946847d59d84fb419420d1bc.pdf) | [503](https://iso.ruc.edu.cn/docs/2025-12/c225a0ebede5408da1d5399dc5e78456.pdf) | HTTPS-кандидат 503, HTTP-кандидат 404; файл о сборах не удалось сверить. |
| 16 | `renmin` | [404](http://iso.ruc.edu.cn/docs/2026-07/e52dc0d5b0d246eea303762d9a9460ad.pdf) | [503](https://iso.ruc.edu.cn/docs/2026-07/e52dc0d5b0d246eea303762d9a9460ad.pdf) | HTTPS того же адреса 503; HTTP 404, таблица цен не получена. |
| 17 | `renmin` | [404](http://iso.ruc.edu.cn/docs/2025-11/f56a13d809c24fd289d566fc35fac570.pdf) | [503](https://iso.ruc.edu.cn/docs/2025-11/4dcb4f656ff042b9adc3aa9c06dce2d6.pdf) | HTTPS-кандидат 503, HTTP-кандидат 404; каталог бакалавриата 2026 не получен. |
| 20 | `skku` | [503](https://admission-global.skku.edu/eng/grad/scholarship_undergrad.html) | [503](https://oiss.skku.edu/oiss/scholarship.do) | Также 503 у зеркала [ICS SKKU](https://ics.skku.edu/oiss/scholarship.do). Поисковая копия старой страницы не подтверждает текущую редакцию целиком. |
| 23 | `uva-amsterdam` | [404](https://www.uva.nl/webfiles/1779862044324/includes/diploma-finder/country_data.js) | [200](https://www.uva.nl/en/education/admissions/entry-requirements-for-international-qualifications) | HTML страницы содержит виджет Diploma Finder, но не подтверждает строку о Kazakhstan NIS. В прямом браузере виджет не удалось открыть с проверенным TLS. |
| 25 | `skku` | [503](https://admission-global.skku.edu/bbs/filedown.php?bbsid=global_notice_re_eng&file_seq=11473) | [503](https://semi.skku.edu/oiss/admission_undergraduate.do?articleNo=227492&attachNo=204351&mode=download) | Даже второе официальное зеркало [SKB SKKU](https://skb.skku.edu/oiss/admission_undergraduate.do?articleNo=227492&attachNo=204351&mode=download) вернуло 503, PDF не прочитан. |

## Проверь со своего компьютера

В первую очередь нужны полные официальные PDF Renmin (шесть кандидатов), обе страницы SKKU и виджет страны UvA. Точные ссылки приведены выше. Статус из этой среды не доказывает недоступность из другого региона. Новые ссылки на 2027 у Beihang и Nankai годятся для отдельного обновления условий, но не как зеркало старой публикации.
