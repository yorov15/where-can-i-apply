// Entry routes for long, on-campus study. A link is a checklist, not a
// determination of eligibility (residence, nationality and exceptions can differ).
// Official sources and scope: docs/VISA-GUIDES.md.
const centralAsia = new Set(['TJ', 'UZ', 'KG', 'KZ', 'TM']);
const guide = (url, title, note) => Object.freeze({ url, title, note });
const host = new Map([
  ['US', guide('https://travel.state.gov/content/travel/en/us-visas/study/student-visa.html',
    'Госдепартамент США: студенческая виза', 'Для академической визы F-1 сверь форму I-20 от вуза и правила консульства по месту подачи.')],
  ['GB', guide('https://www.gov.uk/student-visa/documents-you-must-provide',
    'UK Visas and Immigration: документы для Student visa', 'Сверь подтверждение CAS от вуза и список документов для своего паспорта. Для несовершеннолетних есть отдельные требования.')],
  ['JP', guide('https://www.mofa.go.jp/j_info/visit/visa/long/visa6.html',
    'МИД Японии: студенческая виза', 'Уточни у вуза порядок получения Certificate of Eligibility и сверь требования своего консульства.')],
  ['AU', guide('https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/student-500',
    'Миграционная служба Австралии: Student visa 500', 'Сверь подтверждение зачисления CoE и список документов по своему паспорту и вузу.')],
  ['CA', guide('https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents.html',
    'Миграционная служба Канады: разрешение на учёбу', 'Проверь письмо о зачислении и нужно ли для твоего случая подтверждение провинции или территории.')],
  ['FR', guide('https://france-visas.gouv.fr/en/etudiant',
    'France-Visas: учёба во Франции', 'Выбери в визовом помощнике своё гражданство, страну проживания и длительность учёбы, чтобы сверить список документов.')],
  ['DE', guide('https://www.auswaertiges-amt.de/en/visa-service/buergerservice/faq/08-studentenvisum-606690',
    'МИД Германии: виза для учёбы', 'Проверь подтверждение зачисления от вуза и требования немецкого консульства по месту проживания.')],
  ['CN', guide('https://cs.mfa.gov.cn/lh/lhqz_149493/qzxz/202608/t20260806_11999100.html',
    'МИД Китая: студенческие визы X1 и X2', 'Сверь тип учебной визы по длительности программы и список документов в консульстве по месту подачи.')],
  ['HK', guide('https://www.immd.gov.hk/eng/services/visas/study.html',
    'Миграционная служба Гонконга: разрешение на учёбу', 'Проверь список документов, письмо о зачислении и требования к местному спонсору.')],
  ['TR', guide('https://en.goc.gov.tr/residence-permit-types',
    'Миграционная служба Турции: студенческий ВНЖ', 'Проверь требования к студенческому ВНЖ отдельно от правил въезда по твоему паспорту.')],
  ['NZ', guide('https://www.immigration.govt.nz/study/study-visas/visas-for-studying-in-new-zealand/',
    'Миграционная служба Новой Зеландии: визы для учёбы', 'Выбери тип визы по условиям финансирования. Проверь, какое подтверждение места должен выдать вуз.')],
  ['NL', guide('https://ind.nl/en/residence-permits/study/student-residence-permit-for-university-or-higher-professional-education',
    'Миграционная служба Нидерландов: ВНЖ для учёбы', 'Проверь, является ли вуз признанным спонсором: заявление на студенческий ВНЖ подаёт вуз.')],
  ['IT', guide('https://studyinitaly.esteri.it/Static/Procedureiscrizione',
    'МИД Италии: оформление въезда для учёбы', 'Проверь предварительную регистрацию для вуза и список документов в консульстве по месту подачи.')],
  ['QA', guide('https://hukoomi.gov.qa/en/categories/workforce-management/apply-for-educational-residence-visa',
    'Катар: миграционная услуга МВД для учёбы', 'Проверь порядок оформления учебного разрешения для иностранного студента и уточни, что подаёт вуз.')],
]);

const italyTashkent = guide('https://ambtashkent.esteri.it/ru/servizi-consolari-e-visti/servizi-per-il-cittadino-straniero/visti/dove-chiedere-un-visto/',
  'Посольство Италии в Ташкенте: куда подать на учебную визу D',
  'Если живёшь в Таджикистане или Узбекистане, сверь порядок подачи в Ташкенте. Если живёшь в другой стране, сначала проверь консульский округ.');
const pair = new Map([
  ['TJ:IT', italyTashkent], ['UZ:IT', italyTashkent],
  ['KZ:KR', guide('https://overseas.mofa.go.kr/kz-kk/wpge/m_9030/contents.do',
    'Посольство Южной Кореи в Казахстане: куда подать на визу',
    'Если живёшь в Казахстане, выбери Астану или Алматы по округу и сверь документы для своей учебной визы.')],
  ['TJ:KR', guide('https://overseas.mofa.go.kr/tj-tg/wpge/m_9120/contents.do',
    'Посольство Южной Кореи в Таджикистане: порядок подачи',
    'Если живёшь в Таджикистане, сверь актуальные требования для учебной визы в консульском разделе. Для другой страны проживания проверь её консульский округ.')],
]);

export function visaGuide(citizenship, hostCountry) {
  if (!centralAsia.has(citizenship) || !hostCountry || citizenship === hostCountry) return null;
  return pair.get(`${citizenship}:${hostCountry}`) ?? host.get(hostCountry) ?? null;
}
