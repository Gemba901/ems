import { createHash } from 'node:crypto';
import { normaliseKey, personFullName } from './onboarding-text';

/** The caller supplies phones normalised by the existing onboarding phone helper. */
export interface DuplicatePerson {
  organizationId: string;
  kind: 'EMPLOYEE' | 'IMPORT';
  id: string;
  /** Keeps the same candidate identity when an import row becomes an employee. */
  originRecordId?: string | null;
  batchId?: string | null;
  batchLabel?: string | null;
  sourceFileName?: string | null;
  rowNumber?: number | null;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  employeeCode?: string | null;
  canonicalPhone?: string | null;
  department?: string | null;
  designation?: string | null;
  branch?: string | null;
  /** Recorded gender, if any. Two different recorded genders mean a similar name is not the same person. */
  gender?: string | null;
  excluded?: boolean;
  cancelled?: boolean;
}

export type DuplicateReason = 'EMPLOYEE_CODE' | 'PERSONAL_MOBILE' | 'SAME_NAME' | 'NAME_FORMAT' | 'PARTIAL_NAME' | 'SIMILAR_NAME';
export interface DuplicateMatch {
  key: string;
  kind: DuplicatePerson['kind'];
  employeeId: string | null;
  recordId: string | null;
  batchId: string | null;
  batchLabel: string | null;
  sourceFileName: string | null;
  rowNumber: number | null;
  name: string;
  employeeCode: string | null;
  personalMobile: string | null;
  department: string | null;
  designation: string | null;
  branch: string | null;
  reasons: DuplicateReason[];
  supportingDetails: ('DEPARTMENT' | 'DESIGNATION' | 'BRANCH')[];
}
export interface DuplicateReviewReceipt {
  version: 1;
  token: string;
  confirmedByUserId: string;
  confirmedAt: string;
}
/** HR's saved "these are different people" decision for one pair, bound to both people's details. */
export interface DuplicatePairDecision {
  firstKey: string;
  secondKey: string;
  token: string;
  /** When HR saved it (read back from the database; not needed when saving). */
  confirmedAt?: Date | string | null;
}
export interface DuplicateReview {
  token: string | null;
  hardConflicts: DuplicateMatch[];
  possibleMatches: DuplicateMatch[];
  /** Names one or two letters apart whose other details differ: shown as a note, never blocking. */
  notes: DuplicateMatch[];
  /** Possible matches already confirmed as different people, for either record of the pair. */
  clearedMatches: DuplicateMatch[];
  reviewed: boolean;
  requiresReview: boolean;
  blocked: boolean;
  confirmedAt: string | null;
}

const text = (value?: string | null) => String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
const keyText = (value?: string | null) => text(value).toLocaleLowerCase('en').replace(/[^\p{L}\p{N}]/gu, '');
const phoneKey = (value?: string | null) => String(value ?? '').replace(/\D/g, '');
const personKey = (person: DuplicatePerson) => person.kind === 'IMPORT'
  ? `record:${person.id}` : person.originRecordId ? `record:${person.originRecordId}` : `employee:${person.id}`;

function nameTokens(person: DuplicatePerson): string[] {
  return personFullName(person)
    .normalize('NFKD').toLocaleLowerCase('en').replace(/\p{M}/gu, '')
    .replace(/['’‘`]/gu, '').split(/[^\p{L}\p{N}]+/gu).filter(Boolean).sort();
}

/** Damerau-Levenshtein with adjacent transpositions, bounded to short name tokens. */
function closeToken(left: string, right: string): boolean {
  if (left === right) return true;
  const a = [...left], b = [...right], longer = Math.max(a.length, b.length);
  if (Math.min(a.length, b.length) < 4 || longer > 24) return false;
  const limit = longer >= 6 ? 2 : 1;
  if (Math.abs(a.length - b.length) > limit) return false;
  let previousPrevious: number[] | undefined;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (previousPrevious && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        current[j] = Math.min(current[j], previousPrevious[j - 2] + 1);
    }
    previousPrevious = previous;
    previous = current;
  }
  return previous[b.length] <= limit && previous[b.length] / longer <= 0.3;
}

function nameReason(a: string[], b: string[]): DuplicateReason | null {
  // A shared surname or initials alone are not enough for a possible-person match.
  if (a.filter(token => [...token].length >= 2).length < 2 || b.filter(token => [...token].length >= 2).length < 2) return null;
  if (a.join(' ') === b.join(' ')) return 'SAME_NAME';
  if (a.join('') === b.join('')) return 'NAME_FORMAT';
  const remaining = [...b];
  const missing = a.filter(token => {
    const index = remaining.indexOf(token);
    if (index < 0) return true;
    remaining.splice(index, 1);
    return false;
  });
  // Compound names may be entered together or separated by a space/hyphen.
  // Consume complete parts in either order; this is still only a review hint.
  const joinedParts = (whole: string[], parts: string[]) => {
    if (!whole.length || parts.length !== whole.length * 2 || whole.length > 2) return false;
    const consume = (index: number, rest: string[]): boolean => {
      if (index === whole.length) return !rest.length;
      for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) {
        if (rest[i] + rest[j] !== whole[index] && rest[j] + rest[i] !== whole[index]) continue;
        if (consume(index + 1, rest.filter((_, k) => k !== i && k !== j))) return true;
      }
      return false;
    };
    return consume(0, parts);
  };
  if (joinedParts(missing, remaining) || joinedParts(remaining, missing)) return 'NAME_FORMAT';
  if (!missing.length || !remaining.length) return 'PARTIAL_NAME';
  const small = missing.length <= remaining.length ? missing : remaining;
  const large = small === missing ? remaining : missing;
  // Require the shorter full name to match, permitting omitted middle names.
  // More than two independently changed name tokens is too weak for this matcher.
  if (small.length > 2 || Math.abs(a.length - b.length) > 2) return null;
  const matched = new Map<number, number>();
  const visit = (index: number, seen: Set<number>): boolean => {
    for (let candidate = 0; candidate < large.length; candidate++) {
      if (seen.has(candidate) || !closeToken(small[index], large[candidate])) continue;
      seen.add(candidate);
      const assigned = matched.get(candidate);
      if (assigned === undefined || visit(assigned, seen)) { matched.set(candidate, index); return true; }
    }
    return false;
  };
  return small.every((_, index) => visit(index, new Set())) ? 'SIMILAR_NAME' : null;
}

/** Symmetric-deletion lookup avoids comparing every pair of names in an import. */
function lookupTokens(token: string): string[] {
  const chars = [...token];
  if (chars.length < 4 || chars.length > 24) return [token];
  const keys = new Set([token]);
  for (let i = 0; i < chars.length; i++) {
    keys.add(chars.filter((_, index) => index !== i).join(''));
    if (chars.length >= 6) for (let j = i + 1; j < chars.length; j++)
      keys.add(chars.filter((_, index) => index !== i && index !== j).join(''));
  }
  return [...keys];
}

interface IndexedPerson {
  person: DuplicatePerson;
  key: string;
  names: string[];
  code: string;
  phone: string;
}

function fingerprint(person: IndexedPerson) {
  // Location/label/status are omitted so registering an unchanged candidate does
  // not erase a valid HR decision. Identity and supporting details ARE bound.
  return [person.key, person.names, person.code, person.phone,
    keyText(person.person.department), keyText(person.person.designation), keyText(person.person.branch)];
}

function matchDetails(candidate: IndexedPerson, reasons: DuplicateReason[], subject: DuplicatePerson): DuplicateMatch {
  const person = candidate.person;
  const supportingDetails: DuplicateMatch['supportingDetails'] = [];
  for (const [field, label] of [['department', 'DEPARTMENT'], ['designation', 'DESIGNATION'], ['branch', 'BRANCH']] as const)
    if (keyText(subject[field]) && keyText(subject[field]) === keyText(person[field])) supportingDetails.push(label);
  return {
    key: candidate.key, kind: person.kind,
    employeeId: person.kind === 'EMPLOYEE' ? person.id : null,
    recordId: person.kind === 'IMPORT' ? person.id : person.originRecordId ?? null,
    batchId: person.batchId ?? null, batchLabel: person.batchLabel ?? null,
    sourceFileName: person.sourceFileName ?? null, rowNumber: person.rowNumber ?? null,
    name: text(personFullName(person)) || 'Unnamed record',
    employeeCode: text(person.employeeCode) || null, personalMobile: person.canonicalPhone || null,
    department: text(person.department) || null, designation: text(person.designation) || null, branch: text(person.branch) || null,
    reasons, supportingDetails,
  };
}

/** Normalised recorded gender: only male/female are compared; anything else never conflicts. */
function genderKey(value?: string | null) {
  const key = keyText(value);
  return key === 'm' || key === 'male' ? 'male' : key === 'f' || key === 'female' ? 'female' : '';
}

/** A one- or two-letter name difference only needs review when the other details agree:
 * the same job title, or the same department and branch, and no conflicting recorded gender. */
function detailsAgree(subject: DuplicatePerson, other: DuplicatePerson) {
  const a = genderKey(subject.gender), b = genderKey(other.gender);
  if (a && b && a !== b) return false;
  const same = (field: 'department' | 'designation' | 'branch') => keyText(subject[field]) === keyText(other[field]);
  return (!!keyText(subject.designation) && same('designation'))
    || (!!keyText(subject.department) && same('department') && same('branch'));
}

const pairKey = (first: string, second: string) => `${first}\n${second}`;

/** Bound to both people's identity and supporting details: any change reopens the pair. */
function pairToken(organizationId: string, a: IndexedPerson, b: IndexedPerson) {
  const [first, second] = a.key < b.key ? [a, b] : [b, a];
  return { firstKey: first.key, secondKey: second.key, token: createHash('sha256')
    .update(JSON.stringify(['ems-duplicate-pair-v1', organizationId, fingerprint(first), fingerprint(second)])).digest('hex') };
}

export function createDuplicateIndex(organizationId: string, people: DuplicatePerson[], decisions: readonly DuplicatePairDecision[] = []) {
  const decided = new Map(decisions.map(d => [pairKey(d.firstKey, d.secondKey), d]));
  const byKey = new Map<string, IndexedPerson>();
  for (const person of people) {
    if (person.organizationId !== organizationId || person.excluded || person.cancelled) continue;
    const key = personKey(person), existing = byKey.get(key);
    // Prefer the employee's current profile over its historical imported text.
    if (existing?.person.kind === 'EMPLOYEE' && person.kind === 'IMPORT') continue;
    byKey.set(key, { person, key, names: nameTokens(person), code: normaliseKey(person.employeeCode ?? null), phone: phoneKey(person.canonicalPhone) });
  }
  const names = new Map<string, Set<string>>(), tokens = new Map<string, Set<string>>();
  const codes = new Map<string, Set<string>>(), phones = new Map<string, Set<string>>();
  const add = (index: Map<string, Set<string>>, value: string, key: string) => {
    if (!value) return;
    const set = index.get(value) ?? new Set<string>(); set.add(key); index.set(value, set);
  };
  for (const person of byKey.values()) {
    add(codes, person.code, person.key); add(phones, person.phone, person.key);
    add(names, person.names.join(''), person.key);
    for (const token of new Set(person.names)) for (const lookup of lookupTokens(token)) add(tokens, lookup, person.key);
  }

  const inspect = (subject: DuplicatePerson) => {
    if (subject.organizationId !== organizationId) throw new Error('Duplicate review organisation mismatch');
    const current: IndexedPerson = {
      person: subject, key: personKey(subject), names: nameTokens(subject),
      code: normaliseKey(subject.employeeCode ?? null), phone: phoneKey(subject.canonicalPhone),
    };
    const candidates = new Set<string>();
    const include = (index: Map<string, Set<string>>, value: string) => { for (const key of index.get(value) ?? []) candidates.add(key); };
    include(codes, current.code); include(phones, current.phone); include(names, current.names.join(''));
    for (const token of new Set(current.names)) for (const lookup of lookupTokens(token)) include(tokens, lookup);
    candidates.delete(current.key);
    const hardConflicts: DuplicateMatch[] = [], possibleMatches: DuplicateMatch[] = [];
    const notes: DuplicateMatch[] = [], clearedMatches: DuplicateMatch[] = [], clearedAt: (Date | string | null)[] = [];
    const matchedPeople: IndexedPerson[] = [], openPairs: IndexedPerson[] = [], allPeople: IndexedPerson[] = [];
    for (const key of [...candidates].sort()) {
      const candidate = byKey.get(key)!;
      const reasons: DuplicateReason[] = [];
      if (current.code && current.code === candidate.code) reasons.push('EMPLOYEE_CODE');
      if (current.phone && current.phone === candidate.phone) reasons.push('PERSONAL_MOBILE');
      const name = nameReason(current.names, candidate.names);
      if (name) reasons.push(name);
      if (!reasons.length) continue;
      const hard = reasons.includes('EMPLOYEE_CODE') || reasons.includes('PERSONAL_MOBILE');
      const details = matchDetails(candidate, reasons, subject);
      if (hard) { hardConflicts.push(details); matchedPeople.push(candidate); allPeople.push(candidate); continue; }
      // A spelling one or two letters away, with different details, is a note only.
      if (reasons.length === 1 && reasons[0] === 'SIMILAR_NAME' && !detailsAgree(subject, candidate.person)) { notes.push(details); continue; }
      const pair = pairToken(organizationId, current, candidate);
      allPeople.push(candidate);
      const decision = decided.get(pairKey(pair.firstKey, pair.secondKey));
      if (decision?.token === pair.token) { clearedMatches.push(details); clearedAt.push(decision.confirmedAt ?? null); continue; }
      possibleMatches.push(details); matchedPeople.push(candidate); openPairs.push(candidate);
    }
    return { current, hardConflicts, possibleMatches, notes, clearedMatches, clearedAt, matchedPeople, openPairs, allPeople };
  };

  return {
    review(subject: DuplicatePerson, receipt?: unknown): DuplicateReview {
      const { current, hardConflicts, possibleMatches: open, notes, clearedMatches, clearedAt, matchedPeople, allPeople } = inspect(subject);
      const tokenOf = (people: IndexedPerson[]) => people.length ? createHash('sha256')
        .update(JSON.stringify(['ems-duplicate-review-v1', organizationId, fingerprint(current), people.map(fingerprint)]))
        .digest('hex') : null;
      const stored = receipt && typeof receipt === 'object' ? receipt as Partial<DuplicateReviewReceipt> : null;
      const valid = (token: string | null) => !!(token && stored?.version === 1 && stored.token === token &&
        typeof stored.confirmedByUserId === 'string' && stored.confirmedByUserId.trim() &&
        typeof stored.confirmedAt === 'string' && Number.isFinite(Date.parse(stored.confirmedAt)));
      // A record whose matches are all confirmed as different people shows them, with Undo: whether HR confirmed
      // them on this record (its receipt) or pair by pair from the other people's records (saved decisions). So a
      // record confirmed against A, then against B from B's record, still shows both and can be undone.
      const allToken = tokenOf(allPeople);
      const receiptValid = valid(allToken);
      const allPairsDecided = !open.length && clearedMatches.length > 0;
      const reviewed = !hardConflicts.length && open.length + clearedMatches.length > 0 && (receiptValid || allPairsDecided);
      const latestDecision = clearedAt.map(at => at ? new Date(at).toISOString() : null).filter((at): at is string => !!at).sort().at(-1) ?? null;
      const possibleMatches = reviewed ? [...open, ...clearedMatches].sort((a, b) => a.key.localeCompare(b.key)) : open;
      const token = reviewed ? allToken : tokenOf(matchedPeople);
      const requiresReview = possibleMatches.length > 0 && !reviewed;
      return { token, hardConflicts, possibleMatches, notes, clearedMatches: reviewed ? [] : clearedMatches, reviewed, requiresReview,
        blocked: hardConflicts.length > 0 || requiresReview,
        confirmedAt: !reviewed ? null : receiptValid ? stored!.confirmedAt! : latestDecision };
    },
    /** The pair decisions to save when HR confirms this record is a different person from its open matches. */
    pairDecisions(subject: DuplicatePerson): DuplicatePairDecision[] {
      const { current, openPairs } = inspect(subject);
      return openPairs.map(candidate => pairToken(organizationId, current, candidate));
    },
    /** The stable key used for this person in pair decisions. */
    keyOf: (subject: DuplicatePerson) => personKey(subject),
  };
}
