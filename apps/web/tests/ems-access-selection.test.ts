import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCESS_BATCH, batches, checkPicked, sendInBatches, togglePicked } from '../components/ems/access-selection';
import { ACCESS_QUERY_KEYS, refreshAccessViews } from '../components/ems/access-refresh';

const row = (employeeId: string, revision: number) => ({ employeeId, revision });

test('a selection keeps the revision seen when selected; people changed since are flagged, not sent', () => {
  let picked = togglePicked(new Map(), row('a', 1), true);
  picked = togglePicked(picked, row('b', 4), true);
  picked = togglePicked(picked, row('gone', 2), true);
  // After a refresh, b's suggestion changed (revision 5) and "gone" was decided elsewhere.
  const { ready, changed } = checkPicked(picked, [row('a', 1), row('b', 5)]);
  assert.deepEqual([...ready], [['a', 1]]);
  assert.deepEqual([...changed], ['b']);
  // Selecting b again takes the new revision.
  const again = checkPicked(togglePicked(picked, row('b', 5), true), [row('a', 1), row('b', 5)]);
  assert.deepEqual([...again.ready].sort(), [['a', 1], ['b', 5]]);
  assert.equal(again.changed.size, 0);
});

test('selections over 200 go in batches of 200, with the reviewed revisions', async () => {
  assert.equal(ACCESS_BATCH, 200);
  assert.deepEqual(batches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  const picked = new Map(Array.from({ length: 450 }, (_, i) => [`p${i}`, i % 3] as [string, number]));
  const calls: { ids: string[]; revisions: Record<string, number> }[] = [];
  const progress: number[] = [];
  const { result, error } = await sendInBatches(picked, async (ids, revisions) => {
    calls.push({ ids, revisions });
    return { changed: ids.length - 1, changedIds: ids.slice(1), skipped: [{ employeeId: ids[0], name: ids[0], reason: 'Changed since you opened it. Reload and try again.' }] };
  }, sent => progress.push(sent));
  assert.equal(error, null);
  assert.deepEqual(calls.map(c => c.ids.length), [200, 200, 50]);
  assert.equal(calls[1].revisions.p201, 201 % 3);
  assert.deepEqual(progress, [200, 400, 450]);
  assert.equal(result.changed, 447);
  assert.equal(result.skipped.length, 3);
});

test('a failed batch stops there and says how many were not sent', async () => {
  const picked = new Map(Array.from({ length: 401 }, (_, i) => [`p${i}`, 0] as [string, number]));
  let call = 0;
  const outcome = await sendInBatches(picked, async ids => {
    if (++call === 2) throw new Error('Network down');
    return { changed: ids.length, changedIds: ids, skipped: [] };
  });
  assert.equal(outcome.result.changed, 200);
  assert.equal(outcome.error, 'Network down');
  assert.equal(outcome.notSent, 201);
});

test('an access change reloads every screen that shows access, the Employees list included', async () => {
  const keys: string[] = [];
  await refreshAccessViews({ invalidateQueries: async ({ queryKey }) => { keys.push(queryKey.join('/')); } });
  for (const key of ['ems-employees', 'ems-employee', 'ems-access', 'ems-access-suggestions']) assert.ok(keys.includes(key), key);
  assert.equal(keys.length, ACCESS_QUERY_KEYS.length);
});
