import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMatchStatus } from '../src/services/passengerMatch.js';

test('evaluateMatchStatus returns "extra" when no roster item was selected', () => {
  const status = evaluateMatchStatus({ rosterId: null, rosterKoreanName: null, submittedKoreanName: '이바다' });
  assert.equal(status, 'extra');
});

test('evaluateMatchStatus returns "matched" when names align exactly', () => {
  const status = evaluateMatchStatus({
    rosterId: 'roster-1',
    rosterKoreanName: '이바다',
    submittedKoreanName: '이바다',
  });
  assert.equal(status, 'matched');
});

test('evaluateMatchStatus ignores whitespace differences', () => {
  const status = evaluateMatchStatus({
    rosterId: 'roster-1',
    rosterKoreanName: '이 바다',
    submittedKoreanName: '이바다',
  });
  assert.equal(status, 'matched');
});

test('evaluateMatchStatus flags a mismatch as "unmatched" for staff review', () => {
  const status = evaluateMatchStatus({
    rosterId: 'roster-1',
    rosterKoreanName: '이바다',
    submittedKoreanName: '김소라',
  });
  assert.equal(status, 'unmatched');
});
