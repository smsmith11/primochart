import assert from 'node:assert/strict';
import test from 'node:test';
import { readStepResult, stepShortcutUrl, stepWindow } from '../src/healthSteps.ts';

process.env.TZ = 'America/Chicago';

const startLocal = '2026-10-08T08:30';
const endLocal = '2026-10-08T09:10';
const now = Date.parse('2026-10-08T16:00:00.000Z');
const window = {
  start: '2026-10-08T13:30:00.000Z',
  end: '2026-10-08T14:10:00.000Z',
};

test('the Shortcut gets the selected local time window in UTC without account data', () => {
  const selected = stepWindow(startLocal, endLocal, now);
  assert.deepEqual(selected, window);
  const shortcut = new URL(stepShortcutUrl(selected));
  assert.equal(shortcut.protocol, 'shortcuts:');
  assert.equal(shortcut.hostname, 'run-shortcut');
  assert.equal(shortcut.searchParams.get('name'), 'Liftfolio Import Steps');
  assert.equal(shortcut.searchParams.get('input'), 'text');
  assert.deepEqual(JSON.parse(shortcut.searchParams.get('text')), window);
});

test('invalid or future workout windows are rejected', () => {
  for (const [start, end] of [
    ['', endLocal],
    ['2026-10-08T08:30Z', endLocal],
    ['2026-09-31T08:30', endLocal],
    ['2026-03-08T02:19', '2026-03-08T04:00'],
    [endLocal, startLocal],
    [startLocal, startLocal],
    [startLocal, '2026-10-08T11:40'],
  ]) {
    assert.throws(() => stepWindow(start, end, now));
  }
});

test('a recorded or zero step count for the selected window can be reviewed', () => {
  assert.equal(readStepResult(JSON.stringify({ ...window, steps: 1729 }) + '\n', window), 1729);
  assert.equal(readStepResult(JSON.stringify({ ...window, steps: 0 }), window), 0);
});

test('the import refuses other windows, unsafe step counts, and unexpected fields', () => {
  const serialize = changes => JSON.stringify({ ...window, steps: 1729, ...changes });
  for (const value of [
    '',
    '1729',
    '{ not JSON }',
    '[]',
    serialize({ end: window.start }),
    serialize({ steps: null }),
    serialize({ steps: '1729' }),
    serialize({ steps: -1 }),
    serialize({ steps: 1.25 }),
    serialize({ steps: Number.MAX_SAFE_INTEGER + 1 }),
    serialize({ steps: undefined }),
    serialize({ extra: [{ start: window.start, steps: 20 }] }),
  ]) {
    assert.throws(() => readStepResult(value, window));
  }
});
