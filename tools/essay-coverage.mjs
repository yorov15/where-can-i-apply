// Usage: node tools/essay-coverage.mjs [--tsv] (public local catalogue only).
import { readFileSync, existsSync } from 'node:fs';
import { essayRequirement, essayScope } from '../js/application/essay.js';

const url = path => new URL(`../data/${path}`, import.meta.url);
const read = path => JSON.parse(readFileSync(url(path), 'utf8'));
const published = read('index.json').programs;
const old = /essay|мотивационно[её] письм|personal statement|эссе|statement of purpose/iu;
const other = /эссе (?:на экзамен|во время собеседован)|short video|эссе (?:на вступительном|в дуолинго)/iu;

function relevance(conditions) {
  const classes = conditions.map(({ kind, ru, evidence }) => {
    const content = `${ru ?? ''} ${evidence ?? ''}`;
    const text = ru ?? '';
    if (other.test(content) || !essayRequirement(text)) return 'mention';
    const scope = essayScope(text);
    if (scope !== 'required') return scope;
    if (kind === 'documents' || kind === 'must'
      || kind === 'steps' && /^(?:подготовь|напиши|заполни|подай|приложи|нуж[н]|требу|заявк)/iu.test(text)) return 'required';
    return 'unconfirmed';
  });
  // Programme-level results do not suppress optional fields within a programme.
  return ['required', 'conditional', 'optional-or-none', 'historical', 'unconfirmed', 'mention']
    .find(item => classes.includes(item)) ?? 'mention';
}

const rows = published.flatMap(({ id }) => {
  const program = read(`programs/${id}.json`);
  const matches = (program.textConditions ?? []).filter(({ ru, evidence }) => old.test(`${ru ?? ''} ${evidence ?? ''}`));
  const spec = existsSync(url(`prep/${id}.json`)) ? read(`prep/${id}.json`) : null;
  if (!matches.length && !spec?.essays) return [];
  const state = spec?.essayCycle ? 'verified-intake' : spec?.essays?.length ? 'legacy-intake-unknown'
    : spec?.essayPolicy?.review === 'blocked' ? 'policy-only' : 'no-exact-course';
  return [{ id, class: relevance(matches), state,
    prompt: spec?.essayCycle ? spec.essays.some(item => item.worksheet !== false && (!item.guidanceOnly && item.prompt || item.excerpt)) : false,
    blocked: spec?.essayPolicy?.review === 'blocked',
    source: spec?.essayCycle?.source?.url ?? spec?.essayPolicy?.source?.url ?? program.source.url }];
});

if (process.argv.includes('--tsv')) {
  console.log('program\tclass\tcourse\texact_prompt_or_excerpt\tai_block\tofficial_source');
  for (const row of rows) console.log(Object.values(row).join('\t'));
} else {
  const counts = (items, key) => Object.fromEntries([...new Set(items.map(row => row[key]))].sort()
    .map(value => [value, items.filter(row => row[key] === value).length]));
  const relevant = rows.filter(row => ['required', 'conditional'].includes(row.class));
  console.log(JSON.stringify({ catalogue: published.length, audited: rows.length, classes: counts(rows, 'class'),
    courses: counts(rows, 'state'), requiredOrConditional: counts(relevant, 'state'),
    prompts: rows.filter(row => row.prompt).length, blocked: rows.filter(row => row.blocked).map(({ id }) => id) }, null, 2));
}
