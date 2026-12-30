import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peekPlace, rememberPlace, rememberProfilePlace, takePlace, takeProfilePlace } from '../lib/profile-place';
import { band, bestMatchFirst, searchRank, conditionText, DEFAULT_LIST, departmentHeadings, haveShare, emptyText, fillQueue, filterPeople, historySummary, listQuery, listStateFrom, profileReturn, returnsToProfile, safeReturn, withPrevious, showsInDraft, withReturn, groupSummary, isNone, nextInQueue, NO_DEPARTMENT, originText, pageOf, placeholderFor, queueHref, sectionChanges, sectionDraft, shownValue, sortPeople, topGaps } from '../components/ems/record-module';
import { employeeModuleHref } from '../components/ems/lifecycle-modules';
import type { ModuleFieldView, ModuleSectionView } from '../services/ems-lifecycle.service';

const field = (key: string, value: string | null, extra: Partial<ModuleFieldView> = {}): ModuleFieldView => ({
  key, label: key, type: 'text', options: null, editable: true, readOnlyReason: null, kind: 'required', noneLabel: null, hint: null,
  appliesWhen: null, applies: true, hrOnly: false,
  value, display: value, origin: null, ...extra,
});
const address: ModuleSectionView = {
  code: '2.3', title: 'Address information', canEdit: true,
  fields: [
    field('currentAddress', 'Kasarani, Nairobi'),
    field('homeAddress', null),
    field('countryOfResidence', 'Kenya'),
    field('phone', '+254 712 345678', { editable: false, readOnlyReason: 'Login' }),
  ],
};

test('the dialog starts from today\'s editable values and sends only what changed, with what HR started from', () => {
  const draft = sectionDraft(address);
  assert.deepEqual(draft, { currentAddress: 'Kasarani, Nairobi', homeAddress: '', countryOfResidence: 'Kenya' });
  // A: address changed; B: home address added; C: country only re-spaced (not a change).
  const changes = sectionChanges(address, { ...draft, currentAddress: 'Ruiru', homeAddress: 'Nyeri', countryOfResidence: ' Kenya ' });
  assert.deepEqual(changes, {
    values: { currentAddress: 'Ruiru', homeAddress: 'Nyeri' },
    expected: { currentAddress: 'Kasarani, Nairobi', homeAddress: null },
    count: 2,
  });
  // Clearing a detail sends null; read-only details are never sent.
  assert.deepEqual(sectionChanges(address, { ...draft, currentAddress: '  ', phone: '+254700000000' }).values, { currentAddress: null });
});

test('badges: HR sees who changed a detail, staff see when only', () => {
  const change = { kind: 'CHANGE' as const, source: 'HR_EDIT', at: '2026-12-03T09:00:00.000Z', by: 'Jane Wambui' };
  assert.equal(originText(change, 'manage'), 'Updated by HR · Jane Wambui · 3 Dec 2026');
  assert.equal(originText({ ...change, by: null }, 'self'), 'Updated by HR · 3 Dec 2026');
  assert.equal(originText({ kind: 'IMPORT', source: 'IMPORT', at: null, by: null }, 'self'), 'From import');
  assert.equal(originText({ kind: 'EARLIER', source: null, at: null, by: null }, 'manage'), 'On record before change history');
  assert.equal(originText({ kind: 'EARLIER', source: null, at: null, by: null }, 'self'), null);
  assert.equal(originText(null, 'manage'), null);
});

test('"none" ticks on N/A; empty optional details aren\'t shown as gaps', () => {
  // A: Wanjiru, no work mobile → ticked. B: a number typed → not ticked. C: N/A on a required detail is just text.
  assert.equal(isNone({ kind: 'none' }, 'n/a'), true);
  assert.equal(isNone({ kind: 'none' }, '+254 722 000111'), false);
  assert.equal(isNone({ kind: 'required' }, 'N/A'), false);
  assert.equal(emptyText({ kind: 'optional' }), 'None given (optional)');
  assert.equal(emptyText({ kind: 'required' }), 'Not provided');
  assert.equal(shownValue({ display: 'No work mobile' }), 'No work mobile');
  assert.equal(placeholderFor({ type: 'phone' }), '+254 712 345 678');
  assert.equal(placeholderFor({ type: 'text' }), undefined);
});

test('HR opens a person\'s module only where the module has a page', () => {
  assert.equal(employeeModuleHref('e 1', 'personal-contact-address'), '/ems/employees/e%201/modules/personal-contact-address');
  assert.equal(employeeModuleHref('e1', 'education-skills'), undefined);
});

test('the most-missed tile shows ties together', () => {
  assert.deepEqual(topGaps([{ label: 'Personal email', missing: 812 }, { label: 'Work mobile', missing: 812 }, { label: 'Address', missing: 430 }])?.text,
    'Personal email, Work mobile (812 each)');
  assert.equal(topGaps([{ label: 'Address', missing: 3 }, { label: 'Gender', missing: 1 }])?.text, 'Address (3)');
  assert.equal(topGaps([{ label: 'Address', missing: 0 }]), null);
});

test('the fill queue goes A to Z, wraps round, and never sends you back to whoever you just skipped', () => {
  const p = (id: string, name: string, department: string | null, missing: string[]) => ({ id, name, department, missing });
  const people = [p('1', 'Brian', 'Moulding', ['Address']), p('2', 'Amina', 'Packing', ['Address']), p('3', 'Carol', 'Moulding', ['Address']), p('4', 'Dan', 'Moulding', [])];
  const queue = fillQueue(people, 'Address');
  assert.deepEqual(queue.map((x) => x.name), ['Amina', 'Brian', 'Carol']);
  // A: on Amina, skip → Brian. B: Brian filled in (gone from the queue) → Carol. C: on Carol → wraps to Amina.
  assert.equal(nextInQueue(queue, { id: '2', name: 'Amina' })?.name, 'Brian');
  assert.equal(nextInQueue(queue.filter((x) => x.id !== '1'), { id: '1', name: 'Brian' })?.name, 'Carol');
  assert.equal(nextInQueue(queue, { id: '3', name: 'Carol' })?.name, 'Amina');
  // Only one person left, and it's you → nobody next.
  assert.equal(nextInQueue([queue[0]], { id: '2', name: 'Amina' }), null);
  // Department filter, and people without one.
  assert.deepEqual(fillQueue(people, 'Address', 'Moulding').map((x) => x.name), ['Brian', 'Carol']);
  assert.deepEqual(fillQueue([p('5', 'Eve', null, ['Address'])], 'Address', NO_DEPARTMENT).map((x) => x.name), ['Eve']);
  assert.equal(queueHref('/ems/employees/1/modules/personal-contact-address', 'Current residential address', 'Moulding'),
    '/ems/employees/1/modules/personal-contact-address?gap=Current+residential+address&department=Moulding');
});

test('people list: filters, sorting without jumps, and pages from the lowest %', () => {
  const p = (id: string, name: string, percent: number, department: string | null, missing: string[]) => ({ id, name, percent, department, missing });
  const people = [p('1', 'Brian', 50, 'Moulding', ['Address']), p('2', 'Amina', 50, 'Packing', ['Email']), p('3', 'Carol', 100, null, []), p('4', 'Dan', 20, 'Moulding', ['Address', 'Email'])];
  assert.deepEqual(sortPeople(people, 'lowest').map((x) => x.name), ['Dan', 'Amina', 'Brian', 'Carol']);
  assert.deepEqual(sortPeople(people, 'highest').map((x) => x.name), ['Carol', 'Amina', 'Brian', 'Dan']);
  assert.deepEqual(sortPeople(people, 'department').map((x) => x.name), ['Dan', 'Brian', 'Amina', 'Carol']);
  assert.deepEqual(filterPeople(people, { gap: 'Address', department: 'Moulding' }).map((x) => x.name), ['Brian', 'Dan']);
  assert.deepEqual(filterPeople(people, { department: NO_DEPARTMENT }).map((x) => x.name), ['Carol']);
  // Search is by name or code only (BEES's people search): a department name doesn't find anyone.
  assert.deepEqual(filterPeople(people, { search: 'dan' }).map((x) => x.name), ['Dan']);
  assert.deepEqual(filterPeople(people, { search: 'moulding' }), []);
  const pages = pageOf(sortPeople(people, 'lowest'), 2, 3);
  assert.deepEqual([pages.rows.map((x) => x.name), pages.page, pages.pages, pages.from, pages.to], [['Carol'], 2, 2, 4, 4]);
  assert.equal(pageOf(people, 9, 3).page, 2);
  assert.deepEqual(pageOf([], 1, 25), { rows: [], page: 1, pages: 1, from: 0, to: 0 });
  const moulding = groupSummary(filterPeople(people, { department: 'Moulding' }));
  assert.deepEqual([moulding.total, moulding.complete, moulding.average, moulding.top?.text], [2, 0, 35, 'Address (2)']);
});

test('conditional details show in the dialog only once their deciding answer is picked', () => {
  const section = {
    fields: [
      field('maritalStatus', 'SINGLE', { label: 'Marital status', type: 'choice', options: [{ value: 'SINGLE', label: 'Single' }, { value: 'MARRIED', label: 'Married' }] }),
      field('spouseName', null, { kind: 'conditional', appliesWhen: { key: 'maritalStatus', in: ['MARRIED'] }, applies: false }),
    ],
  };
  const spouse = section.fields[1];
  // A: Single → hidden. B: HR picks Married → shows straight away. C: decider not in the dialog → as on the record.
  assert.equal(showsInDraft(spouse, section, { maritalStatus: 'SINGLE' }), false);
  assert.equal(showsInDraft(spouse, section, { maritalStatus: 'MARRIED' }), true);
  assert.equal(showsInDraft(spouse, { fields: [spouse] }, {}), false);
  assert.equal(conditionText(spouse, section), 'Only when marital status is Married');
});

test('the list keeps its place in its address, and "Back to the list" only goes to our own pages', () => {
  const state = { gap: 'Personal email address', department: 'Moulding', sort: 'name' as const, page: 3, q: 'ami', open: 'department:2' };
  const query = listQuery(state);
  assert.deepEqual(listStateFrom(new URLSearchParams(query.slice(1))), state);
  assert.equal(listQuery(DEFAULT_LIST), '');
  assert.deepEqual(listStateFrom(new URLSearchParams('sort=bogus&page=-2&open=x')), DEFAULT_LIST);
  const from = `/ems/lifecycle/personal-contact-address${query}`;
  assert.equal(withReturn('/ems/employees/e1/modules/personal-contact-address?gap=A', from, true),
    `/ems/employees/e1/modules/personal-contact-address?gap=A&from=${encodeURIComponent(from)}&edit=1`);
  assert.equal(safeReturn(from), from);
  assert.equal(safeReturn('https://evil.example/ems/lifecycle/x'), null);
  assert.equal(safeReturn('/ems/employees/e1'), null);
});

test('bands: the record bands, and counts coloured by the share who have the detail', () => {
  assert.deepEqual([band(97), band(90), band(75), band(74)].map((b) => b.word), ['Excellent', 'Good', 'Fair', 'Poor']);
  // 80 of 1,300 missing → 94% have it → Good; 812 of 1,240 missing → 35% → Poor.
  assert.equal(band(haveShare(80, 1300)).word, 'Good');
  assert.equal(band(haveShare(812, 1240)).word, 'Poor');
  assert.equal(haveShare(0, 0), 100);
});

test('grouped by department: a heading where each department starts, "continued" at the top of a page', () => {
  const r = (department: string | null) => ({ department });
  const page = [r('Moulding'), r('Moulding'), r('Packing'), r(null)];
  assert.deepEqual(departmentHeadings(page, undefined).map((x) => x.heading), [
    { name: 'Moulding', continued: false }, null, { name: 'Packing', continued: false }, { name: null, continued: false },
  ]);
  // Page 2 starts mid-Moulding.
  assert.deepEqual(departmentHeadings([r('Moulding'), r('Packing')], r('Moulding')).map((x) => x.heading), [
    { name: 'Moulding', continued: true }, { name: 'Packing', continued: false },
  ]);
});

test('modules without conditional details: a detail with no "applies" from the server always shows', () => {
  const plain = { ...field('currentAddress', null), applies: undefined, appliesWhen: undefined };
  assert.equal(showsInDraft(plain, { fields: [plain] }, {}), true);
  const waiting = { ...field('spouseName', null), applies: undefined, appliesWhen: { key: 'maritalStatus', in: ['MARRIED'] } };
  assert.equal(showsInDraft(waiting, { fields: [waiting] }, {}), true);
});

test('people search: name, preferred name or code, every word, best match first', () => {
  const p = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, percent: 50, department: null, missing: [], ...extra });
  const people = [
    p('3', 'Joanne Kamau'), p('2', 'Annette Otieno'), p('1', 'Ann Wanjiru'), p('4', 'Brian Mwangi', { jobTitle: 'Planner' }),
    p('5', 'Amina Kamau', { preferredName: 'Mina', employeeCode: 'GB-0102' }),
  ];
  // A: "ann" → exact, then starts with, then contains; Brian the Planner isn't found (job titles aren't searched).
  assert.deepEqual(bestMatchFirst(filterPeople(people, { search: 'ann' }), 'ann').map((x) => x.name), ['Ann Wanjiru', 'Annette Otieno', 'Joanne Kamau']);
  // B: the preferred name and the code find Amina; words in any order.
  assert.equal(searchRank(people[4], 'mina'), 0);
  assert.equal(searchRank(people[4], 'gb-01'), 1);
  assert.equal(searchRank(people[4], 'kamau amina'), 0);
  assert.equal(searchRank(people[3], 'planner'), null);
  // C: an empty box keeps the list's own order.
  assert.deepEqual(bestMatchFirst(people, '  '), people);
});

test('"Change it in …" on the profile comes back to the same section of Master Data', () => {
  const back = profileReturn('e 1', 'contact');
  assert.equal(back, '/ems/employees/e%201?tab=master-data#contact');
  assert.equal(safeReturn(back), back);
  assert.equal(returnsToProfile(back), true);
  assert.equal(returnsToProfile('/ems/lifecycle/personal-contact-address?page=2'), false);
  assert.equal(withReturn(employeeModuleHref('e1', 'personal-contact-address')!, profileReturn('e1')),
    '/ems/employees/e1/modules/personal-contact-address?from=%2Fems%2Femployees%2Fe1%3Ftab%3Dmaster-data');
  // Only our own profile address, with nothing extra after the section.
  assert.equal(safeReturn('/ems/employees/e1?tab=master-data#contact/../x'), null);
  assert.equal(safeReturn('/ems/employees/e1/modules/x?tab=master-data'), null);
});

test('the folded change history says how many changes, and the latest, in one line', () => {
  const date = (iso: string) => iso.slice(0, 10);
  assert.equal(historySummary([], date), 'No changes yet');
  assert.equal(historySummary([{ changedByName: 'Jane Wanjiru', createdAt: '2026-12-03T09:00:00Z' }], date), '1 change · last 2026-12-03 by Jane Wanjiru');
  assert.equal(historySummary([{ changedByName: null, createdAt: '2026-12-04T09:00:00Z' }, { changedByName: 'Jane', createdAt: '2026-12-03T09:00:00Z' }], date),
    '2 changes · last 2026-12-04');
});

test('"Back to the list" lands on the People section, and a fill queue remembers who came before', () => {
  assert.equal(safeReturn('/ems/lifecycle/personal-contact-address?page=2&q=ama#people'), '/ems/lifecycle/personal-contact-address?page=2&q=ama#people');
  assert.equal(safeReturn('/ems/lifecycle/personal-contact-address#people'), '/ems/lifecycle/personal-contact-address#people');
  assert.equal(safeReturn('/ems/lifecycle/x#people/../../evil'), null);
  assert.equal(withPrevious('/ems/employees/e2/modules/m?gap=Spouse+name&from=%2Fems%2Flifecycle%2Fm', 'e1'),
    '/ems/employees/e2/modules/m?gap=Spouse+name&from=%2Fems%2Flifecycle%2Fm&prev=e1');
});

test('the profile remembers its scroll spot for "Back to the profile", once and only for a while', () => {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  rememberProfilePlace('e1', 1234.6, store, 1_000);
  assert.equal(takeProfilePlace('e1', store, 2_000), 1235);
  assert.equal(takeProfilePlace('e1', store, 2_000), null); // used once
  rememberProfilePlace('e1', 500, store, 0);
  assert.equal(takeProfilePlace('e1', store, 31 * 60 * 1000), null); // too old
  assert.equal(takeProfilePlace('e2', null), null); // no storage: nothing remembered
});

test('My profile remembers its tab as well as the spot, so "Back to my profile" reopens the same tab', () => {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  rememberPlace('my-profile', 640, 'modules', store, 1_000);
  assert.deepEqual(peekPlace('my-profile', store, 2_000), { y: 640, at: 1_000, tab: 'modules' }); // peeking keeps it
  assert.deepEqual(takePlace('my-profile', store, 2_000), { y: 640, at: 1_000, tab: 'modules' });
  assert.equal(peekPlace('my-profile', store, 2_000), null);
});
