// Публичные пакеты первого прохода. Личное состояние в URL не попадает.
const VERSION = 1;
const ROOT = 'data/week/v1/';
const FRESH = '?fresh=1'; // Даже прежний SW не подставит старый JSON из кэша.
const COMMON = { exam: ['act', 'duolingo', 'ielts', 'sat', 'toefl'],
  doc: ['application', 'diploma', 'essay', 'passport', 'photo', 'transcript'] };
const validCode = code => typeof code === 'string' && code.length <= 180
  && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code) && !['constructor', 'prototype'].includes(code);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const codes = value => Array.isArray(value) && value.every(validCode);
const stamp = value => record(value) && value.version === VERSION
  && typeof value.generation === 'string' && /^[0-9a-f]{24}$/.test(value.generation);

export function weekPacketPath(id) {
  return validCode(id) ? `${ROOT}${id}.json${FRESH}` : null;
}

function individual(value, id) {
  if (!stamp(value) || !record(value.program) || value.program.id !== id
    || typeof value.program.name?.ru !== 'string' || !record(value.program.eligibility) || !record(value.details)
    || !Array.isArray(value.conditions) || !value.conditions.every(record)
    || !(value.prepared === null || record(value.prepared) && value.prepared.id === id && codes(value.prepared.tests))
    || !codes(value.examCodes) || !codes(value.documentCodes)
    || !(value.essaySpec === null || record(value.essaySpec) && value.essaySpec.id === id)) return false;
  const same = (a, b) => [...new Set(a)].sort().join(',') === [...new Set(b)].sort().join(',');
  return same(value.examCodes, value.prepared?.tests ?? []) && same(value.documentCodes,
    value.conditions.flatMap(condition => [condition.doc, ...(condition.docExtras ?? []).map(extra => extra.code)].filter(Boolean)));
}

async function jsonResponse(response) {
  const published = await response;
  if (!published?.ok || published.redirected) throw new Error('Пакет недели не открылся');
  return published.json();
}

export async function loadWeekPackets(ids, { fetcher = globalThis.fetch, preloaded, signal } = {}) {
  if (!codes(ids) || !ids.length || ids.length > 8 || typeof fetcher !== 'function') return null;
  const unique = [...new Set(ids)];
  const options = { cache: 'no-store', credentials: 'omit', redirect: 'error', ...(signal ? { signal } : {}) };
  try {
    const packets = await Promise.all(unique.map(async id => {
      const response = preloaded && Object.hasOwn(preloaded, id)
        ? preloaded[id] : fetcher(weekPacketPath(id), options);
      const value = await jsonResponse(response);
      if (!individual(value, id)) throw new Error('Неверный пакет цели');
      return value;
    }));
    const generation = packets[0].generation;
    if (packets.some(value => value.generation !== generation)) return null;
    const shared = async (field, type) => {
      const distinct = [...new Set(packets.flatMap(value => value[field]))];
      const common = COMMON[type].every(code => distinct.includes(code)) ? COMMON[type] : [];
      const path = code => `${ROOT}shared/${type}/${code}.json${FRESH}`;
      const matches = item => stamp(item) && item.generation === generation;
      const valid = (value, code) => record(value) && value.code === code;
      const bundle = common.length ? jsonResponse(fetcher(path('common'), options)).then(item => {
        if (!matches(item) || !record(item.values) || !common.every(code => valid(item.values[code], code))) {
          throw new Error('Неверная версия общей подготовки');
        }
        return common.map(code => [code, item.values[code]]);
      }) : Promise.resolve([]);
      const items = distinct.filter(code => !common.includes(code)).map(async code => {
        const item = await jsonResponse(fetcher(path(code), options));
        if (!matches(item) || !valid(item.value, code)) throw new Error('Неверная версия подготовки');
        return [code, item.value];
      });
      const [group, ...singles] = await Promise.all([bundle, ...items]);
      return Object.fromEntries([...group, ...singles]);
    };
    const [tracks, documents] = await Promise.all([shared('examCodes', 'exam'), shared('documentCodes', 'doc')]);
    if (signal?.aborted) return null;
    return {
      generation,
      programs: packets.map(value => value.program),
      details: Object.fromEntries(packets.map(value => [value.program.id, value.details])),
      conditions: Object.fromEntries(packets.map(value => [value.program.id, value.conditions])),
      route: {
        prepared: packets.flatMap(value => value.prepared ? [value.prepared] : []),
        essayPrograms: packets.filter(value => value.essaySpec && !value.prepared?.hasEssays).map(value => value.program.id),
      },
      tracks, documents,
      essays: Object.fromEntries(packets.flatMap(value => value.essaySpec ? [[value.program.id, value.essaySpec]] : [])),
    };
  } catch { return null; } // Обычный загрузчик остаётся для неподдержанной или неполной публикации.
}
