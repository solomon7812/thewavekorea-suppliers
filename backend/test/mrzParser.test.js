import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTD3, checkDigit, validateIssueDate } from '../src/services/mrzParser.js';

// ICAO Doc 9303 Part 3 공식 예시 MRZ
const LINE1 = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<';
const LINE2 = 'L898902C36UTO7408122F1204159ZE184226B<<<<<10';

test('checkDigit computes ICAO weighted checksum', () => {
  assert.equal(checkDigit('L898902C3'), 6);
  assert.equal(checkDigit('740812'), 2);
  assert.equal(checkDigit('120415'), 9);
});

test('parseTD3 parses and validates the official ICAO sample MRZ', () => {
  const result = parseTD3(LINE1, LINE2);
  assert.equal(result.surname, 'ERIKSSON');
  assert.equal(result.givenNames, 'ANNA MARIA');
  assert.equal(result.passportNumber, 'L898902C3');
  assert.equal(result.nationality, 'UTO');
  assert.equal(result.sex, 'F');
  assert.equal(result.checks.passportNumberValid, true);
  assert.equal(result.checks.dobValid, true);
  assert.equal(result.checks.expiryValid, true);
  assert.equal(result.checks.compositeValid, true);
  assert.equal(result.checks.allValid, true);
});

test('parseTD3 flags a tampered/misread passport number', () => {
  const badLine2 = 'L898902C46UTO7408122F1204159ZE184226B<<<<<10'; // 마지막 자릿수 위조
  const result = parseTD3(LINE1, badLine2);
  assert.equal(result.checks.passportNumberValid, false);
  assert.equal(result.checks.allValid, false);
});

test('validateIssueDate rejects issue date after expiry date', () => {
  const res = validateIssueDate('2026-01-01', '2025-01-01');
  assert.equal(res.valid, false);
});

test('validateIssueDate accepts a plausible date pair', () => {
  const res = validateIssueDate('2020-01-01', '2030-01-01');
  assert.equal(res.valid, true);
});
