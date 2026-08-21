import test from 'node:test';
import assert from 'node:assert/strict';
import { extractDateFromText, findIssueDateNearLabel, resolveDateOfIssue } from '../src/services/passportDateExtract.js';

test('extractDateFromText parses Korean passport print format (15 8월/AUG 2020)', () => {
  assert.equal(extractDateFromText('15 8월/AUG 2020'), '2020-08-15');
});

test('extractDateFromText parses DD-MON-YYYY', () => {
  assert.equal(extractDateFromText('15-AUG-2020'), '2020-08-15');
});

test('extractDateFromText parses ISO-like YYYY.MM.DD', () => {
  assert.equal(extractDateFromText('2020.08.15'), '2020-08-15');
});

test('extractDateFromText rejects impossible dates', () => {
  assert.equal(extractDateFromText('2020.13.40'), null);
});

test('extractDateFromText returns null for non-date text', () => {
  assert.equal(extractDateFromText('REPUBLIC OF KOREA'), null);
});

test('findIssueDateNearLabel finds the date token to the right of the 발급일 label on the same line', () => {
  const fields = [
    { inferText: '발급일', boundingPoly: { vertices: [{ x: 100, y: 400 }, { x: 150, y: 400 }, { x: 150, y: 416 }, { x: 100, y: 416 }] } },
    { inferText: '15', boundingPoly: { vertices: [{ x: 160, y: 400 }, { x: 175, y: 400 }, { x: 175, y: 416 }, { x: 160, y: 416 }] } },
    { inferText: '8월/AUG', boundingPoly: { vertices: [{ x: 180, y: 400 }, { x: 230, y: 400 }, { x: 230, y: 416 }, { x: 180, y: 416 }] } },
    { inferText: '2020', boundingPoly: { vertices: [{ x: 235, y: 400 }, { x: 270, y: 400 }, { x: 270, y: 416 }, { x: 235, y: 416 }] } },
    // 다른 줄의 노이즈 (만료일 등) — 무시되어야 함
    { inferText: '기간만료일 15 8월/AUG 2030', boundingPoly: { vertices: [{ x: 100, y: 440 }, { x: 300, y: 440 }, { x: 300, y: 456 }, { x: 100, y: 456 }] } },
  ];
  assert.equal(findIssueDateNearLabel(fields), '2020-08-15');
});

test('findIssueDateNearLabel returns null when no label token exists', () => {
  const fields = [{ inferText: 'REPUBLIC OF KOREA', boundingPoly: { vertices: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] } }];
  assert.equal(findIssueDateNearLabel(fields), null);
});

test('resolveDateOfIssue prefers the named field over anchor fallback', () => {
  const result = resolveDateOfIssue({ namedFieldValue: '2020-08-15', flatFields: [] });
  assert.deepEqual(result, { value: '2020-08-15', source: 'template' });
});

test('resolveDateOfIssue falls back to anchor search when the named field is missing', () => {
  const flatFields = [
    { inferText: 'Date of issue', boundingPoly: { vertices: [{ x: 100, y: 400 }, { x: 200, y: 400 }, { x: 200, y: 416 }, { x: 100, y: 416 }] } },
    { inferText: '15 AUG 2020', boundingPoly: { vertices: [{ x: 210, y: 400 }, { x: 300, y: 400 }, { x: 300, y: 416 }, { x: 210, y: 416 }] } },
  ];
  const result = resolveDateOfIssue({ namedFieldValue: null, flatFields });
  assert.deepEqual(result, { value: '2020-08-15', source: 'anchor-fallback' });
});

test('resolveDateOfIssue reports not-found when nothing can be resolved', () => {
  const result = resolveDateOfIssue({ namedFieldValue: null, flatFields: [] });
  assert.deepEqual(result, { value: null, source: 'not-found' });
});
