import base64
import copy
import hashlib
import json
import os
import re
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest.mock import patch

from tools.build import publishable
from tools.seo import MARKER, ORIGIN, json_ld, program_html, program_path, programs_word, safe_url, write_public_pages
from tools.tests.test_build import PROGRAM


class SeoTest(unittest.TestCase):
    def test_real_content_is_readable_without_js_and_escaped(self):
        p=copy.deepcopy(PROGRAM)
        p['name']['ru']='Пример <script>alert(1)</script>'
        p['textConditions']=[{'kind':'documents','ru':'Выписка оценок <обязательно>','evidence':'SECRET_EVIDENCE'}]
        result=program_html(p,{'TR':'Турция'})
        self.assertIn('Выписка оценок &lt;обязательно&gt;',result)
        self.assertNotIn('SECRET_EVIDENCE',result)
        self.assertNotIn('<script>alert(1)</script>',result)
        self.assertIn(f'rel="canonical" href="{ORIGIN}/programs/primer.html"',result)
        self.assertEqual(result.count('<h1>'),1)
        self.assertIn('Турция',result)

    def test_long_program_names_get_a_short_title_and_keep_the_full_h1(self):
        p=copy.deepcopy(PROGRAM)
        def head(name):
            p['name']['ru']=name
            result=program_html(p,{'TR':'Турция'})
            return re.search(r'<title>(.*?)</title>',result).group(1),re.search(r'<h1>(.*?)</h1>',result).group(1)
        self.assertEqual(head('Стипендия Брунея')[0],'Стипендия Брунея — Nerio')
        long='Университет Аалто (Финляндия) — англоязычный бакалавриат с платой и стипендиями для иностранцев'
        self.assertEqual(head(long),('Университет Аалто (Финляндия): условия и сроки — Nerio',long))
        title=head('International Christian University (ICU, Митака, пригород Токио) — бакалавриат на английском')[0]
        self.assertEqual(title,'International Christian University: условия и сроки — Nerio')

    def test_structured_data_has_matching_csp_hash(self):
        tag,digest=json_ld({'name':'</script>\u2028'})
        raw=tag.split('>',1)[1].rsplit('</script>',1)[0]
        self.assertNotIn('</script>',raw)
        self.assertEqual(json.loads(raw)['name'],'</script>\u2028')
        self.assertEqual(digest,"'sha256-"+base64.b64encode(hashlib.sha256(raw.encode()).digest()).decode()+"'")

    def test_unsafe_links_and_paths_are_rejected(self):
        for url in ['javascript:alert(1)','data:text/html,x','https://user:password@example.com/','//evil.example/']:
            self.assertIsNone(safe_url(url))
        self.assertEqual(safe_url('https://example.com/apply?a=1&b=2'),'https://example.com/apply?a=1&b=2')
        with self.assertRaises(ValueError):program_path({'id':'../outside'})

    def test_archived_source_is_not_published_as_an_official_link(self):
        p = copy.deepcopy(PROGRAM)
        old = 'https://example.org/previous-cycle'
        current = 'https://example.org/current-cycle'
        temporary = 'https://example.org/recheck-later'
        p['source'] = {'url': old, 'pages': [{'url': current}, {'url': temporary}],
                       'recheck': {'status': 'не подтверждено', 'urls': [old]}}
        p['applyUrl'] = current
        self.assertIn(old, program_html(p, {'TR': 'Турция'}))
        p['source']['recheck']['hideArchivedLinks'] = True
        result = program_html(p, {'TR': 'Турция'})
        self.assertNotIn(old, result)
        self.assertIn(f'href="{current}"', result)
        self.assertIn(f'href="{temporary}"', result)
        self.assertIn('Официальная страница подачи', result)
        from tools.seo import program_modified
        p['source']['recheck']['on'] = '2026-12-18'
        self.assertEqual(program_modified(p), '2026-12-18')
        p['source']['recheck']['urls'] = []
        self.assertNotEqual(program_modified(p), '2026-12-18')

    def test_only_published_approved_records_get_urls_and_stale_pages_leave(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);(root/'js/lib').mkdir(parents=True);(root/'js/lib/countries.js').write_text("export const COUNTRY_RU = {TR: 'Турция'};",encoding='utf-8')
            p=copy.deepcopy(PROGRAM);draft=copy.deepcopy(PROGRAM);draft.update(id='draft',status='draft')
            write_public_pages(root,publishable([p,draft]))
            folder=root/'programs'
            self.assertTrue((folder/'primer.html').exists());self.assertFalse((folder/'draft.html').exists())
            urls=[n.text for n in ET.parse(root/'sitemap.xml').getroot().findall('{*}url/{*}loc')]
            self.assertIn(ORIGIN+'/programs/primer.html',urls);self.assertEqual(len(urls),11)
            self.assertIn(ORIGIN+'/topics/gosudarstvennye-stipendii.html',urls);self.assertIn(ORIGIN+'/countries/',urls)
            self.assertNotIn('#',''.join(urls))
            (folder/'personal.html').write_text('not generated',encoding='utf-8')
            write_public_pages(root,[])
            self.assertFalse((folder/'primer.html').exists());self.assertTrue((folder/'personal.html').exists())
            self.assertFalse((root/'topics/polnoe-finansirovanie.html').exists())

    def test_expected_or_missing_dates_are_not_presented_as_current_admission(self):
        p=copy.deepcopy(PROGRAM);p['deadline']={'closes':'1999-01-01','confidence':'expected'}
        result=program_html(p,{'TR':'Турция'})
        self.assertNotIn('1999-01-01',result)
        self.assertIn('Условия могли измениться',result)


def make(pid,country,**changes):
    p=copy.deepcopy(PROGRAM);p.update(id=pid,hostCountry=country,kind='university');p['name']={'ru':pid.upper()}
    p.update(changes);return p


class ProgramsWordTest(unittest.TestCase):
    def test_russian_plural(self):
        for count,word in [(1,'программа'),(3,'программы'),(5,'программ'),(11,'программ'),(14,'программ'),(21,'программа'),(24,'программы'),(111,'программ')]:
            self.assertEqual(programs_word(count),word,count)


class CountryTopicPagesTest(unittest.TestCase):
    def build(self,programs,today='2026-11-27'):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        root=Path(tmp.name);(root/'js/lib').mkdir(parents=True)
        (root/'js/lib/countries.js').write_text("export const COUNTRY_RU = {CN: 'Китай', TJ: 'Таджикистан', TR: 'Турция'};",encoding='utf-8')
        write_public_pages(root,programs,today=today)
        return root

    def test_country_page_needs_three_programs_and_skips_home_country(self):
        confirmed={'opens':None,'closes':'2027-03-15','confidence':'confirmed'}
        cn=[make('cn-a',"CN",deadline=confirmed),make('cn-b',"CN"),make('cn-c',"CN",coverage={'tuition':False,'living':None})]
        root=self.build(cn+[make(f'tj-{i}','TJ') for i in range(3)]+[make('tr-a','TR')])
        page=(root/'countries/cn.html').read_text(encoding='utf-8')
        self.assertIn('Учёба в Китае',page);self.assertIn(MARKER,page)
        self.assertIn('подача до <time datetime="2027-03-15">15 марта 2027</time>',page)
        self.assertIn('Учёба платная или покрыта частично',page)
        self.assertNotIn('2027-02-20',page)  # ожидаемая дата не выдаётся за срок
        self.assertIn('href="../programs/cn-a.html"',page)
        self.assertFalse((root/'countries/tj.html').exists())
        self.assertFalse((root/'countries/tr.html').exists())
        urls={n.findtext('{*}loc'):n.findtext('{*}lastmod') for n in ET.parse(root/'sitemap.xml').getroot().findall('{*}url')}
        self.assertEqual(urls[ORIGIN+'/countries/cn.html'],'2026-09-03')
        self.assertIn('href="../countries/cn.html"',(root/'programs/index.html').read_text(encoding='utf-8'))

    def test_outbound_scholarship_has_no_country_tag_or_country_listing(self):
        p=make('outbound',None,kind='government')
        root=self.build([p]+[make(f'uz-{i}','UZ') for i in range(3)])
        catalog=(root/'programs/index.html').read_text(encoding='utf-8')
        self.assertIn('<section id="country-other"><h2>Без фиксированной страны</h2>',catalog)
        self.assertIn('href="outbound.html"',catalog.split('<section id="country-other">',1)[1])
        self.assertNotIn('<dt>Страна</dt>',(root/'programs/outbound.html').read_text(encoding='utf-8'))
        self.assertNotIn('outbound.html',(root/'countries/uz.html').read_text(encoding='utf-8'))

    def test_past_confirmed_deadline_leaves_deadline_page(self):
        past=make('past','CN',deadline={'closes':'2026-11-01','confidence':'confirmed'})
        soon=make('soon','CN',deadline={'closes':'2026-12-01','confidence':'confirmed'})
        later=make('later','CN',deadline={'closes':'2027-01-05','confidence':'confirmed'})
        page=(self.build([later,past,soon])/'topics/sroki-podachi.html').read_text(encoding='utf-8')
        self.assertNotIn('PAST',page)
        self.assertLess(page.index('SOON'),page.index('LATER'))

    def test_language_topic_uses_only_explicit_no_limit(self):
        free=make('free','CN');free['eligibility']=dict(free['eligibility'],language={'noLimit':True})
        unknown=make('unknown','CN')
        page=(self.build([free,unknown])/'topics/bez-ielts.html').read_text(encoding='utf-8')
        self.assertIn('FREE',page);self.assertNotIn('UNKNOWN',page)

    def test_empty_topics_are_not_written_and_old_ones_leave(self):
        paid=make('paid','CN',coverage={'tuition':False,'living':False})
        root=self.build([paid])
        self.assertFalse((root/'topics/polnoe-finansirovanie.html').exists())
        (root/'topics/manual.html').write_text('hand made',encoding='utf-8')
        write_public_pages(root,[])
        self.assertTrue((root/'topics/manual.html').exists())

    def test_country_code_is_validated(self):
        from tools.seo import country_path
        with self.assertRaises(ValueError):country_path('../x')


class FactsTest(unittest.TestCase):
    TODAY='2026-11-30'

    def make(self,**changes):
        p=make('facts','CN',coverage={'tuition':True,'living':True},deadline={'opens':'2027-01-07','closes':'2027-01-22','confidence':'confirmed'},textConditions=[])
        p['name']={'ru':'Вуз Пример'};p.update(changes);return p

    def html(self,p):return program_html(p,{'CN':'Китай'},self.TODAY)

    def description(self,p):return re.search(r'<meta name="description" content="([^"]*)"',self.html(p)).group(1)

    def lead(self,p):
        found=re.search(r'<p class="intro">(.*?)</p>',self.html(p))
        return found.group(1) if found else ''

    def graph(self,text):return json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',text).group(1))['@graph']

    def site(self,programs,today='2026-11-30'):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        root=Path(tmp.name);(root/'js/lib').mkdir(parents=True)
        (root/'js/lib/countries.js').write_text("export const COUNTRY_RU = {CN: 'Китай'};",encoding='utf-8')
        write_public_pages(root,programs,today=today)
        return root

    def test_description_and_summary_carry_verified_facts(self):
        p=self.make();d=self.description(p)
        self.assertIn('Вуз Пример: возможно полное покрытие учёбы и проживания, подача с 7 января до 22 января 2027',d)
        page=self.html(p);lead=page.index('class="intro"')
        self.assertLess(page.index('<h1>'),lead);self.assertLess(lead,page.index('class="notice"'))
        self.assertIn('По данным Nerio, проверенным 3 сентября 2026',self.lead(p))

    def test_facts_card_states_only_a_confirmed_open_deadline(self):
        card=lambda p:re.search(r'<dl class="facts">(.*?)</dl>',self.html(p)).group(1)
        confirmed=card(self.make())
        self.assertIn('<dt>Страна</dt><dd>Китай</dd>',confirmed)
        self.assertIn('<dt>Деньги</dt><dd>Возможно полное покрытие учёбы и проживания</dd>',confirmed)
        self.assertIn('<time datetime="2027-01-22">22 января 2027</time>',confirmed)
        for deadline in [None,{'opens':None,'closes':'2027-01-22','confidence':'expected'},{'opens':None,'closes':'2026-11-29','confidence':'confirmed'}]:
            self.assertIn('<dt>Подать до</dt><dd>уточняется</dd>',card(self.make(deadline=deadline)))

    def test_opened_round_shows_only_the_closing_date(self):
        d=self.description(self.make(deadline={'opens':'2026-10-01','closes':'2027-01-22','confidence':'confirmed'}))
        self.assertIn('подача до 22 января 2027',d);self.assertNotIn('октября',d)

    def test_expected_past_and_missing_deadlines_are_not_stated(self):
        for deadline in [None,{'opens':None,'closes':'2027-01-22','confidence':'expected'},{'opens':None,'closes':'2026-11-29','confidence':'confirmed'}]:
            page=self.html(self.make(deadline=deadline))
            self.assertNotIn('22 января',page);self.assertNotIn('29 ноября',page);self.assertNotIn('подача до',page)

    def test_competitive_scholarship_is_not_promised_to_everyone(self):
        page=self.html(self.make(coverage={'tuition':True,'living':False}))
        self.assertIn('возможна бесплатная учёба',page);self.assertNotIn('чёба покрыта',page)

    def test_round_crossing_new_year_keeps_both_years(self):
        d=self.description(self.make(deadline={'opens':'2026-12-07','closes':'2027-01-22','confidence':'confirmed'}))
        self.assertIn('подача с 7 декабря 2026 до 22 января 2027',d)

    def test_unknown_coverage_is_not_turned_into_a_claim(self):
        p=self.make(coverage={'tuition':None,'living':None},deadline=None)
        self.assertEqual(self.lead(p),'');self.assertNotIn('покрыт',self.description(p));self.assertNotIn('платн',self.description(p))

    def test_fee_is_never_restated_only_quoted_whole(self):
        # fee.amount бывает и предоплатой, и семестровой платой: сумму своими словами не пересказываем.
        p=self.make(textConditions=[{'kind':'money','ru':'Сбор 100 евро. Граждане ЕС освобождены.','fee':{'amount':100,'currency':'EUR'}}])
        self.assertIn('Сбор 100 евро. Граждане ЕС освобождены.',self.lead(p))
        p['textConditions'][0]['ru']='Сбор 100 евро. '+'Исключение. '*30
        self.assertNotIn('Сбор 100',self.lead(p))

    def test_description_fits_and_never_cuts_a_fact(self):
        for size in range(1,40):
            p=self.make();p['name']={'ru':'Название '*size}
            d=self.description(p)
            self.assertLessEqual(len(d),160)
            for fact in ('подача','покрытие'):
                if fact in d.lower():self.assertIn({'подача':'подача с 7 января до 22 января 2027','покрытие':'возможно полное покрытие учёбы и проживания'}[fact],d)

    def test_long_name_gives_way_to_facts_but_country_alone_is_not_a_name(self):
        p=self.make();p['name']={'ru':'Вуз Пример — '+'очень длинное пояснение '*5}
        self.assertTrue(self.description(p).startswith('Вуз Пример: возможно полное покрытие'))
        self.assertTrue(self.lead(p).startswith('Вуз Пример, Китай. По данным'))
        p['name']={'ru':'Китай: бакалавриат'}
        self.assertTrue(self.lead(p).startswith('Китай: бакалавриат. По данным'))

    def test_schema_names_publisher_review_date_and_sources(self):
        p=self.make();p['source']=dict(p['source'],url='https://a.example/x',pages=[{'url':'https://b.example/y'},{'url':'javascript:alert(1)'}])
        kinds={n['@type']:n for n in self.graph(self.html(p))};web=kinds['WebPage']
        self.assertEqual(kinds['Organization']['@id'],web['publisher']['@id'])
        self.assertEqual(web['lastReviewed'],'2026-09-03')
        self.assertEqual(web['isBasedOn'],['https://a.example/x','https://b.example/y'])
        self.assertGreaterEqual(web['dateModified'],web['lastReviewed'])

    def test_llms_files_list_only_pages_of_the_site(self):
        root=self.site([self.make()])
        short=(root/'llms.txt').read_bytes();full=(root/'llms-full.txt').read_bytes()
        self.assertNotIn(b'\r',short+full)
        short,full=short.decode(),full.decode()
        self.assertTrue(short.startswith('# Nerio'));self.assertIn('\n> ',short);self.assertNotIn('utm_',short+full)
        self.assertIn(f'[Вуз Пример]({ORIGIN}/programs/facts.html): Китай; возможно полное покрытие учёбы и проживания; подача с 7 января до 22 января 2027; проверено 3 сентября 2026',full)
        listed=set(re.findall(r'\]\(([^)]+)\)',short+full))
        pages={n.text for n in ET.parse(root/'sitemap.xml').getroot().findall('{*}url/{*}loc')}
        self.assertEqual(listed-pages,{ORIGIN+'/llms-full.txt'})

    def test_build_day_can_be_pinned_for_ci(self):
        with patch.dict(os.environ,{'NERIO_BUILD_DAY':'2026-11-30'}):
            root=self.site([self.make(deadline={'opens':None,'closes':'2026-11-30','confidence':'confirmed'})],today=None)
        self.assertIn('подача до 30 ноября 2026',(root/'programs/facts.html').read_text(encoding='utf-8'))


if __name__=='__main__':unittest.main()
