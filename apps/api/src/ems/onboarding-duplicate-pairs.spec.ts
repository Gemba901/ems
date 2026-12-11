import { createDuplicateIndex, DuplicatePerson, DuplicateReviewReceipt } from './onboarding-duplicates';
import { duplicateFindings, refreshedDuplicateRecord } from './onboarding-duplicate-context';
import { blockingFindings } from './onboarding-extra-fields';

const person = (id: string, changes: Partial<DuplicatePerson> = {}): DuplicatePerson => ({
  organizationId: 'org', kind: 'IMPORT', id, batchId: 'batch', firstName: 'Juma', middleName: null,
  lastName: 'Ochieng', employeeCode: `EMP-${id}`, canonicalPhone: null, department: 'Operational Excellence',
  designation: 'Kaizen Facilitator', branch: 'Film Division', gender: 'Male', ...changes,
});
const achieng = (changes: Partial<DuplicatePerson> = {}) => person('other', { lastName: 'Achieng', ...changes });
const receipt = (token: string | null): DuplicateReviewReceipt => ({
  version: 1, token: token!, confirmedByUserId: 'hr-user', confirmedAt: '2026-11-27T12:00:00.000Z',
});

describe('similar names: a note unless the details agree', () => {
  it('only notes a one-letter difference when job, department and branch all differ', () => {
    const subject = person('a');
    const other = achieng({ department: 'Maintenance', designation: 'Utilities Technician', branch: 'Pipes and Profiles' });
    const result = createDuplicateIndex('org', [subject, other]).review(subject);
    expect(result.possibleMatches).toHaveLength(0);
    expect(result.notes.map(n => n.name)).toEqual(['Juma Achieng']);
    expect(result).toMatchObject({ requiresReview: false, blocked: false, token: null });
  });

  it('still asks for a review when the job title is the same', () => {
    const subject = person('a');
    const result = createDuplicateIndex('org', [subject, achieng({ department: 'Maintenance', branch: 'Pipes and Profiles' })]).review(subject);
    expect(result.possibleMatches).toHaveLength(1);
    expect(result.requiresReview).toBe(true);
  });

  it('still asks for a review in the same department and branch', () => {
    const subject = person('a');
    const result = createDuplicateIndex('org', [subject, achieng({ designation: 'Packing Operator' })]).review(subject);
    expect(result.requiresReview).toBe(true);
  });

  it('a different recorded gender makes it a note even with the same job', () => {
    const subject = person('a');
    const result = createDuplicateIndex('org', [subject, achieng({ gender: 'Female' })]).review(subject);
    expect(result.possibleMatches).toHaveLength(0);
    expect(result.notes).toHaveLength(1);
  });

  it('only male/female are compared: an unrecorded gender never clears a match', () => {
    const subject = person('a');
    const result = createDuplicateIndex('org', [subject, achieng({ gender: null })]).review(subject);
    expect(result.requiresReview).toBe(true);
  });

  it('leaves exact and partial names blocking, whatever the details', () => {
    const subject = person('a');
    const same = person('other', { department: 'Maintenance', designation: 'Fitter', branch: 'Roto', gender: 'Female' });
    expect(createDuplicateIndex('org', [subject, same]).review(subject).requiresReview).toBe(true);
  });

  it('turns notes into a warning finding that never blocks the record', () => {
    const subject = person('a');
    const other = achieng({ department: 'Maintenance', designation: 'Utilities Technician', branch: 'Pipes and Profiles' });
    const review = createDuplicateIndex('org', [subject, other]).review(subject);
    const findings = duplicateFindings(review);
    expect(findings).toEqual([expect.objectContaining({ field: 'duplicateReview', severity: 'warning',
      message: expect.stringContaining('Similar name: Juma Achieng (Utilities Technician · Maintenance · Pipes and Profiles)') })]);
    expect(blockingFindings(findings)).toHaveLength(0);
    expect(refreshedDuplicateRecord({ status: 'READY', validationErrors: null }, review).status).toBe('READY');
  });
});

describe('"different people" saved per pair', () => {
  const a = person('a'), b = person('b', { lastName: 'Ochien' });

  it('clears the other record of the pair as well', () => {
    const before = createDuplicateIndex('org', [a, b]);
    expect(before.review(b).requiresReview).toBe(true);
    const decisions = before.pairDecisions(a);
    expect(decisions).toEqual([expect.objectContaining({ firstKey: 'record:a', secondKey: 'record:b', token: expect.stringMatching(/^[a-f0-9]{64}$/) })]);
    const after = createDuplicateIndex('org', [a, b], decisions);
    // The other side shows the confirmed match too (with Undo), rather than "No matches".
    expect(after.review(b)).toMatchObject({ requiresReview: false, blocked: false, reviewed: true, clearedMatches: [] });
    expect(after.review(b).possibleMatches.map(m => m.key)).toEqual(['record:a']);
  });

  it('keeps both confirmations and Undo after A ≠ B (on A) and then A ≠ C (from C)', () => {
    const c = person('c', { lastName: 'Ochiengg' });
    const first = createDuplicateIndex('org', [a, b]);
    const receiptOnA = receipt(first.review(a).token);
    const afterB = first.pairDecisions(a);
    // C arrives later; HR confirms C is a different person from A, on C's record.
    const withC = createDuplicateIndex('org', [a, b, c], afterB);
    const fromC = withC.pairDecisions(c).filter(d => d.firstKey === 'record:a' || d.secondKey === 'record:a');
    const decided = [...afterB, ...fromC.map(d => ({ ...d, confirmedAt: '2026-12-01T09:00:00.000Z' }))];
    const onA = createDuplicateIndex('org', [a, b, c], decided).review(a, receiptOnA);
    expect(onA).toMatchObject({ reviewed: true, requiresReview: false, blocked: false, confirmedAt: '2026-12-01T09:00:00.000Z' });
    expect(onA.token).toMatch(/^[a-f0-9]{64}$/);
    expect(onA.possibleMatches.map(m => m.key)).toEqual(['record:b', 'record:c']);
  });

  it('a record with one confirmed and one open match still asks for review', () => {
    const c = person('c', { lastName: 'Ochiengg' });
    const decisions = createDuplicateIndex('org', [a, b]).pairDecisions(a);
    const result = createDuplicateIndex('org', [a, b, c], decisions).review(a);
    expect(result).toMatchObject({ reviewed: false, requiresReview: true });
    expect(result.possibleMatches.map(m => m.key)).toEqual(['record:c']);
    expect(result.clearedMatches.map(m => m.key)).toEqual(['record:b']);
  });

  it('the confirming record keeps its confirmed matches and a token that undo can use', () => {
    const before = createDuplicateIndex('org', [a, b]);
    const token = before.review(a).token;
    const after = createDuplicateIndex('org', [a, b], before.pairDecisions(a));
    const result = after.review(a, receipt(token));
    expect(result).toMatchObject({ reviewed: true, requiresReview: false, blocked: false, token });
    expect(result.possibleMatches.map(m => m.key)).toEqual(['record:b']);
  });

  it('reopens when either person changes', () => {
    const decisions = createDuplicateIndex('org', [a, b]).pairDecisions(a);
    const changed = { ...b, designation: 'Shift Supervisor' };
    expect(createDuplicateIndex('org', [a, changed], decisions).review(changed).requiresReview).toBe(true);
  });

  it('does not clear a third person who was not part of the decision', () => {
    const c = person('c', { lastName: 'Ochiengg' });
    const decisions = createDuplicateIndex('org', [a, b]).pairDecisions(a);
    const result = createDuplicateIndex('org', [a, b, c], decisions).review(b);
    expect(result.possibleMatches.map(m => m.key)).toEqual(['record:c']);
    expect(result.requiresReview).toBe(true);
  });

  it('ignores decisions from another organisation', () => {
    const decisions = createDuplicateIndex('org', [a, b]).pairDecisions(a);
    const other = (p: DuplicatePerson) => ({ ...p, organizationId: 'org-2' });
    expect(createDuplicateIndex('org-2', [other(a), other(b)], decisions).review(other(b)).requiresReview).toBe(true);
  });
});
