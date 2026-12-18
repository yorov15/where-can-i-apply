// Каталог задаёт состав документов. Страна выдачи меняет только справку
// о местной процедуре, а не требования программы или допустимый вид заверения.
import { countryName } from '../lib/countries.js';

const CODES = new Set(['passport', 'diploma', 'transcript', 'translation', 'legalization', 'medical']);
const CONDITIONAL = /^(?:Проверить, нужно ли|Решить,)|необязательн|по запросу|только для|для тех, кто|после зачисления/iu;
const EDUCATION = new Set(['diploma', 'transcript']);

export function documentCourseStep({ reference, primary, condition, instruction, profile, today }) {
  const { code, title = '' } = reference;
  if (!CODES.has(code) || !instruction?.source) return null;
  const origin = code === 'passport' ? profile?.citizenship : profile?.schoolCountry;
  const isSchoolPaper = EDUCATION.has(primary.code) || (primary.code === 'legalization'
    && /аттестат|табел|транскрипт/iu.test(condition));
  const parents = /родител/iu.test(condition);
  const own = !parents || /абитуриент|заявител|тво[иёею]г/iu.test(condition) || reference.variant === 'applicant-copy';
  // В справочнике TM хранится именно консульская легализация, в
  // остальных странах — апостиль. Не советуем исключённую программой услугу.
  const acceptsLocal = origin === 'TM'
    ? /(?:с|или) консульск[а-яё]+ легализац[а-яё]+/iu.test(condition)
    : /(?:с|или) апостил[а-яё]+/iu.test(condition);
  const service = (code === 'passport' && own || code === 'legalization' && isSchoolPaper && acceptsLocal)
    ? instruction.countryServices?.[origin] : null;
  const birth = profile?.birthDate;
  const ageAtLeast = (age) => Boolean(today && /^\d{4}-\d{2}-\d{2}$/u.test(birth ?? '')
    && `${Number(birth.slice(0, 4)) + age}${birth.slice(4)}` <= today);
  const local = service ? { ...service,
    ...(service.minAge && !ageAtLeast(service.minAge) ? { wait: null } : {}),
    ...(code === 'passport' && parents ? { note: `${service.note} Срок для паспортов родителей проверь по их гражданству.` } : {}),
  } : null;
  const prerequisite = primary.code && primary.code !== code && CODES.has(primary.code)
    ? `doc:${primary.code}${primary.variant ? `:${primary.variant}` : ''}` : null;
  const optional = CONDITIONAL.test(`${title} ${condition}`) || code === 'translation' && /на [а-я]+ языке или с .*переводом|для документов не на [а-яё]+/iu.test(condition);
  const notarial = !optional && (code === 'translation' || EDUCATION.has(code) && !/перевод/iu.test(condition))
    && /(?:нотариус|нотариальн\p{L}*)/iu.test(condition)
    && !/нотариальн\p{L}* или|или нотариальн\p{L}*/iu.test(condition);
  const issuer = code === 'passport' && own
    ? origin ? `Паспорт: ориентир по гражданству из анкеты: ${countryName(origin)}.` : ''
    : (code === 'legalization' && isSchoolPaper)
      ? origin ? `Для школьной бумаги важна страна выдачи: ${countryName(origin)} по анкете. Сверь выдающее ведомство, не гражданство.`
        : 'Для школьной бумаги укажи страну выдачи документа; не подставляй гражданство.'
      : '';
  return { prerequisite, local: local ?? null, optional, notarial, issuer };
}

export function serviceTiming(wait) {
  if (!wait) return 'Срок выдачи не подтверждён. Уточни его до оплаты или записи.';
  if (wait.unit === 'month') return 'Опубликованный срок для этой услуги: до месяца.';
  const { min, max } = wait;
  const noun = max % 100 >= 11 && max % 100 <= 14 ? 'рабочих дней'
    : max % 10 === 1 ? 'рабочий день' : [2, 3, 4].includes(max % 10) ? 'рабочих дня' : 'рабочих дней';
  if (min === max) return `Опубликованный срок для этой услуги: ${max} ${noun}.`;
  if (min == null) return `Опубликованный срок для этой услуги: до ${max} рабочих дней.`;
  return `Опубликованный срок для этой услуги: ${min}–${max} ${noun}.`;
}
