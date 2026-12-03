import test from 'node:test';
import assert from 'node:assert/strict';
import { RECORD_BANDS, departmentKey, inDepartment, matchesPerson, mostOftenMissing } from '../components/ems/completeness-people';

const person = (id: string, overall: number, departmentId: string | null, requiredMissing: string[] = []) =>
  ({ id, name: id, jobTitle: null, departmentId, department: departmentId, overall, requiredMissing });
const people = [person('a', 40, 'd1', ['WhatsApp number']), person('b', 74, 'd1'), person('c', 75, null), person('d', 100, 'd2')];

test('bands cover 0–100 with no gaps or overlaps', () => {
  for (let percent = 0; percent <= 100; percent += 1)
    assert.equal(RECORD_BANDS.filter((band) => percent >= band.min && percent <= band.max).length, 1, String(percent));
});

test('a department row narrows the people; people with no department share one row', () => {
  assert.deepEqual(inDepartment(people, 'd1').map((p) => p.id), ['a', 'b']);
  assert.deepEqual(inDepartment(people, departmentKey(null)).map((p) => p.id), ['c']);
  assert.equal(inDepartment(people, null).length, 4);
});

test('required details and record band filters', () => {
  const ids = (filters: Record<string, string>) => people.filter((p) => matchesPerson(p, filters)).map((p) => p.id);
  assert.deepEqual(ids({ required: 'missing' }), ['a']);
  assert.deepEqual(ids({ required: 'complete' }), ['b', 'c', 'd']);
  assert.deepEqual(ids({ band: '50-74' }), ['b']);
  assert.deepEqual(ids({ band: '75-89' }), ['c']);
  assert.deepEqual(ids({ band: 'under-50', required: 'missing' }), ['a']);
  assert.deepEqual(ids({}), ['a', 'b', 'c', 'd']);
});

test('most often missing names the top detail and the next two', () => {
  assert.equal(mostOftenMissing([]), null);
  assert.deepEqual(mostOftenMissing([{ label: 'A', people: 5 }, { label: 'B', people: 3 }, { label: 'C', people: 2 }, { label: 'D', people: 1 }]),
    { label: 'A', people: 5, next: ['B', 'C'] });
});
