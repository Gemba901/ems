import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERSON_MATCH, personSearchRank } from '../components/ems/employment/people-search';

const jane = { name: 'Jane Wanjiru Kamau', employeeCode: 'EMP-0042' };

test('every word must match, in any order', () => {
  assert.equal(personSearchRank('kamau jane', jane), PERSON_MATCH.EXACT);
  assert.equal(personSearchRank('jane otieno', jane), null);
});

test('only name and code count, not title, department or manager', () => {
  assert.equal(personSearchRank('supervisor', { ...jane, jobTitle: 'Supervisor', department: 'Sales' } as typeof jane), null);
  assert.equal(personSearchRank('emp-0042', jane), PERSON_MATCH.EXACT);
  assert.equal(personSearchRank('0042', jane), PERSON_MATCH.CONTAINS);
});

test('whole words rank above word starts, which rank above anywhere', () => {
  assert.equal(personSearchRank('jane', jane), PERSON_MATCH.EXACT);
  assert.equal(personSearchRank('wanj kam', jane), PERSON_MATCH.PREFIX);
  assert.equal(personSearchRank('jane anjir', jane), PERSON_MATCH.CONTAINS);
});

test('hyphenated names match whole or by part', () => {
  const mary = { name: "Mary-Anne O'Brien" };
  assert.equal(personSearchRank('mary-anne', mary), PERSON_MATCH.EXACT);
  assert.equal(personSearchRank('anne brien', mary), PERSON_MATCH.EXACT);
  assert.equal(personSearchRank('obri', mary), PERSON_MATCH.PREFIX);
});

test('ignores case and accents; an empty query matches everyone', () => {
  assert.equal(personSearchRank('JOSÉ', { name: 'Jose Mwangi' }), PERSON_MATCH.EXACT);
  assert.equal(personSearchRank('jose', { name: 'José Mwangi', employeeCode: null }), PERSON_MATCH.EXACT);
  assert.equal(personSearchRank('   ', jane), PERSON_MATCH.EXACT);
});
