import test from 'node:test';
import assert from 'node:assert/strict';
import { clearEssayDrafts, essayDraft } from '../js/application/essay.js';

test('черновик и отметки хранятся отдельно для каждой программы и исчезают при сбросе', () => {
  clearEssayDrafts();
  const draft = essayDraft('first', 'essay');
  draft.text = 'Черновик';
  draft.checks[0] = true;
  assert.equal(essayDraft('first', 'essay').text, 'Черновик');
  assert.deepEqual(essayDraft('second', 'essay'), { text: '', checks: [] });
  assert.deepEqual(essayDraft('first', 'another'), { text: '', checks: [] });
  clearEssayDrafts();
  assert.deepEqual(essayDraft('first', 'essay'), { text: '', checks: [] });
});
