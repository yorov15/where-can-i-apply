// Не обращается к сети. Один файл фиксирует вход настоящей модели, второй —
// её ответ; этот скрипт только сверяет пары и рендерит принятые утверждения.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildCase, cases } from '../tests/paired-learner-eval.mjs';
import { WEEK_EXPLANATION_SYSTEM, readWeekExplanation, weekExplanationInput } from '../js/nero/week-explanation.js';

const sha = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const plans = cases.map((item) => ({ id: item.id, plan: buildCase(item).plan }));
const input = {
  system: WEEK_EXPLANATION_SYSTEM,
  profiles: plans.map(({ id, plan }) => ({ id, input: weekExplanationInput(plan) })),
};
const inputSha256 = sha(input);

if (process.argv[2] === '--inputs') {
  console.log(JSON.stringify({ inputSha256, ...input }, null, 2));
} else {
  const file = process.argv[2] ?? new URL('../tests/fixtures/week-explanation-public-answers.json', import.meta.url);
  const answers = JSON.parse(readFileSync(file, 'utf8'));
  if (answers.inputSha256 !== inputSha256) throw new Error('Ответы не относятся к этому набору: сначала зафиксируй изменённые входы.');
  if (!Array.isArray(answers.profiles) || answers.profiles.length !== plans.length) throw new Error('Нужен по одному ответу на все профили.');
  const results = plans.map(({ id, plan }, index) => {
    const { id: answerId, reply } = answers.profiles[index];
    if (id !== answerId) throw new Error(`Порядок ответов изменён: ${id} != ${answerId}`);
    const { accepted, text } = readWeekExplanation(plan, reply);
    return { id, accepted, text };
  });
  const rejected = results.filter((result) => !result.accepted).length;
  console.log(JSON.stringify({ inputSha256, model: answers.model, profiles: plans.length, accepted: plans.length - rejected, rejected, results }, null, 2));
  if (rejected) process.exitCode = 1;
}
