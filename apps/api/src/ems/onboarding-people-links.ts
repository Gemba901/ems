import { createPersonSuggester, PersonSuggestion } from './onboarding-person-suggestions';
import { completeNameKey, isNotApplicable, normaliseKey, reportingKey, personFullName } from './onboarding-text';

export interface LinkPerson {
  target: string; name: string; designation: string; employeeCode: string; department: string; branch: string;
  employeeId?: string | null; recordId?: string; batchId?: string; unavailable?: boolean;
}
export interface LinkRecord {
  id: string; batchId: string; status: string; rowNumber?: number | null; employeeId?: string | null;
  firstName?: string | null; middleName?: string | null; lastName?: string | null;
  jobDesignation?: string | null; employeeCode?: string | null; currentDepartment?: string | null; plantBranchCode?: string | null;
  hodName?: string | null; hodDesignation?: string | null; hodReviewKey?: string | null;
  reliever1Name?: string | null; reliever1Designation?: string | null; reliever1RecordId?: string | null; reliever1EmployeeId?: string | null;
  reliever2Name?: string | null; reliever2Designation?: string | null; reliever2RecordId?: string | null; reliever2EmployeeId?: string | null;
  batch?: { status: string };
}
export interface HodAssignment {
  id: string; departmentId: string; branchKey: string; branchLabel: string; revision: number;
  employeeId: string | null; pendingRecordId: string | null; isUnassigned: boolean;
}
export interface LinkResolution {
  target: string | null; state: 'UNASSIGNED' | 'ASSIGNED' | 'PENDING' | 'NEEDS_ATTENTION';
  person: LinkPerson | null; error: string | null; warning: string | null;
  suggestions?: PersonSuggestion<LinkPerson>[];
}
export interface HodEvidence {
  total: number; blank: number;
  groups: {name: string; designation: string; count: number; records: {id: string; name: string; employeeCode: string; rowNumber: number | null}[]}[];
}
export interface HodDirectoryEntry {
  key: string; source: 'CONFIRMED' | 'IMPORTED'; department: string; branch: string;
  departmentId?: string | null; branchKey?: string;
  target: string | null; person: LinkPerson | null; selectable: boolean; note: string | null;
}
export interface HodResolution extends LinkResolution {
  recordedSuggestions?: PersonSuggestion<LinkPerson>[];
  evidenceKey?: string;
  departmentId: string | null; departmentName: string; branchKey: string; branchLabel: string;
  version: string; reviewKey: string | null; suggestedTarget: string | null; affectedRecords: number;
}
export interface RecordPeopleLinks { hod: HodResolution; first: LinkResolution; second: LinkResolution; }
/** A person's name for matching and display; an N/A middle name is left out. */
export const personName = personFullName;
export const branchKey = (value?: string | null) => normaliseKey(value ?? null);
export const scopeKey = (departmentId: string, branch: string) => JSON.stringify([departmentId, branch]);
export const noLink = (): LinkResolution => ({ target: null, state: 'UNASSIGNED', person: null, error: null, warning: null });
export const failedLink = (error: string, target: string | null = null, person: LinkPerson | null = null): LinkResolution =>
  ({ target, state: 'NEEDS_ATTENTION', person, error, warning: null });

/** No reporting-tree traversal: HOD may be the subject, and reciprocal relievers are valid. */
export function peopleIndex(options: readonly LinkPerson[], records: readonly LinkRecord[] = []) {
  const byTarget = new Map(options.map(p => [p.target, p]));
  for (const record of records) {
    if (record.status === 'REGISTERED' && record.employeeId) {
      const employee = byTarget.get(`employee:${record.employeeId}`);
      if (employee) byTarget.set(`record:${record.id}`, employee);
    }
  }
  const canonical = (target: string | null | undefined) => target ? byTarget.get(target)?.target ?? target : null;
  const resolve = (target: string | null, label: string): LinkResolution => {
    if (!target || target === 'NONE') return noLink();
    const person = byTarget.get(target);
    if (!person || person.unavailable) return failedLink(`${label} is unavailable or excluded. Choose another person.`, target, person ?? null);
    if (!person.name.trim() || !person.designation.trim() || isNotApplicable(person.designation))
      return failedLink(`${label} needs a recorded name and job title.`, person.target, person);
    const pending = person.target.startsWith('record:');
    return { target: person.target, person, state: pending ? 'PENDING' : 'ASSIGNED', error: null,
      warning: pending ? `${label} link will be completed when ${person.name} registers.` : null };
  };
  // Each candidate scope gets one exact name/designation index for this resolution.
  // Store candidates, not mutable LinkResolution objects (second-slot errors are local).
  const suggesters = new WeakMap<readonly LinkPerson[], ReturnType<typeof createPersonSuggester<LinkPerson>>>();
  const suggest = (name: string | null | undefined, title: string | null | undefined, candidates: readonly LinkPerson[]) => {
    let run = suggesters.get(candidates);
    if (!run) { run = createPersonSuggester(candidates); suggesters.set(candidates, run); }
    return run(name, title);
  };
  const matchIndexes = new WeakMap<readonly LinkPerson[], Map<string, LinkPerson[]>>();
  const nameIndexes = new WeakMap<readonly LinkPerson[], Map<string, LinkPerson[]>>();
  const matchKey = (name: string, title: string) => JSON.stringify([completeNameKey(name), reportingKey(title)]);
  const match = (name: string | null | undefined, title: string | null | undefined, candidates: readonly LinkPerson[], label: string,
    options: { nameOnly?: boolean } = {}): LinkResolution => {
    const hasName = !!name?.trim() && !isNotApplicable(name), hasTitle = !!title?.trim() && !isNotApplicable(title);
    if (!hasName && !hasTitle) return noLink();
    // HOD suggestions only (HR always confirms a department HOD): a name with no job title is enough
    // when exactly one available person has that complete name. Relievers still need both.
    if (options.nameOnly && hasName && !hasTitle) {
      let byName = nameIndexes.get(candidates);
      if (!byName) {
        const grouped = new Map<string, Map<string | null, LinkPerson>>();
        for (const person of candidates) {
          if (person.unavailable) continue;
          const key = completeNameKey(person.name);
          const group = grouped.get(key) ?? new Map<string | null, LinkPerson>();
          group.set(canonical(person.target), person);
          grouped.set(key, group);
        }
        byName = new Map([...grouped].map(([key, group]) => [key, [...group.values()]]));
        nameIndexes.set(candidates, byName);
      }
      const found = byName.get(completeNameKey(name!)) ?? [];
      if (found.length === 1) {
        const linked = resolve(found[0].target, label);
        if (linked.error) return linked;
        const byNameOnly = `Matched by name only (no job title in the sheet): ${found[0].name}${found[0].designation ? ` · ${found[0].designation}` : ''}.`;
        return { ...linked, warning: [byNameOnly, linked.warning].filter(Boolean).join(' ') };
      }
      return {...failedLink(found.length
        ? `Several people are named ${name!.trim()}. Choose the correct ${label.toLowerCase()}, or add their job title.`
        : `Choose ${label.toLowerCase()} to confirm both name and job title, or clear both fields.`), suggestions: suggest(name, title, candidates)};
    }
    if (!hasName || !hasTitle) return {...failedLink(`Choose ${label.toLowerCase()} to confirm both name and job title, or clear both fields.`), suggestions: suggest(name, title, candidates)};
    let matches = matchIndexes.get(candidates);
    if (!matches) {
      const grouped = new Map<string, Map<string | null, LinkPerson>>();
      for (const person of candidates) {
        if (person.unavailable) continue;
        const key = matchKey(person.name, person.designation);
        const group = grouped.get(key) ?? new Map<string | null, LinkPerson>();
        group.set(canonical(person.target), person);
        grouped.set(key, group);
      }
      matches = new Map([...grouped].map(([key, group]) => [key, [...group.values()]]));
      matchIndexes.set(candidates, matches);
    }
    const unique = matches.get(matchKey(name!, title!)) ?? [];
    return unique.length === 1 ? resolve(unique[0].target, label)
      : {...failedLink(unique.length ? `Several people match ${label.toLowerCase()}. Choose the correct person.`
        : `${label} could not be matched. Choose the person or correct the imported name and job title.`), suggestions: suggest(name, title, candidates)};
  };
  return { byTarget, canonical, resolve, match };
}

interface RelieverContext {
  index: ReturnType<typeof peopleIndex>;
  candidates: readonly LinkPerson[];
  recordsById: ReadonlyMap<string, LinkRecord>;
}

export function resolveRecordRelievers(record: LinkRecord, options: readonly LinkPerson[], allRecords: readonly LinkRecord[] = [], prepared?: RelieverContext) {
  const index = prepared?.index ?? peopleIndex(options, allRecords);
  const candidates = prepared?.candidates ?? options.filter(p => p.target.startsWith('employee:') || p.batchId === record.batchId);
  const resolve = (slot: 1 | 2) => {
    const label = slot === 1 ? 'First reliever' : 'Second reliever';
    const employeeId = record[`reliever${slot}EmployeeId`], recordId = record[`reliever${slot}RecordId`];
    if (employeeId && recordId) return failedLink(`Choose only one ${label.toLowerCase()}.`);
    const target = employeeId ? `employee:${employeeId}` : recordId ? `record:${recordId}` : null;
    let result = target ? index.resolve(target, label) : index.match(record[`reliever${slot}Name`], record[`reliever${slot}Designation`], candidates, label);
    if (recordId) {
      const source = prepared ? prepared.recordsById.get(recordId) : allRecords.find(r => r.id === recordId);
      if (!source || source.batchId !== record.batchId) result = failedLink(`${label} must belong to this import or be an existing employee.`, target);
    }
    if (result.target && (index.canonical(result.target) === index.canonical(`record:${record.id}`)
      || (record.employeeId && result.target === `employee:${record.employeeId}`)))
      return failedLink('A person cannot be their own reliever.', result.target, result.person);
    if (result.suggestions) result = {...result, suggestions: result.suggestions.filter(person =>
      index.canonical(person.target) !== index.canonical(`record:${record.id}`)
      && (!record.employeeId || person.target !== `employee:${record.employeeId}`))};
    return result;
  };
  const first = resolve(1), second = resolve(2);
  if (first.target && second.suggestions) second.suggestions = second.suggestions.filter(p => index.canonical(p.target) !== index.canonical(first.target));
  if (second.target && first.suggestions) first.suggestions = first.suggestions.filter(p => index.canonical(p.target) !== index.canonical(second.target));
  if (first.target && second.target && index.canonical(first.target) === index.canonical(second.target)) {
    second.error = 'Choose a different person for the second reliever, or leave it unassigned.';
    second.state = 'NEEDS_ATTENTION'; second.warning = null;
  }
  return { first, second };
}

/** Department + branch is the scope; a blank branch is explicitly "branch not specified", never a wildcard. */
export function resolveBatchPeopleLinks(records: readonly LinkRecord[], options: readonly LinkPerson[],
  departments: readonly { id: string; name: string }[], assignments: readonly HodAssignment[], contextRecords: readonly LinkRecord[] = []) {
  const allRecords = [...new Map([...contextRecords, ...records].map(r => [r.id, r])).values()];
  const index = peopleIndex(options, allRecords);
  const currentIds = new Set(records.map(record => record.id));
  const currentOptions = options.filter(p => p.target.startsWith('employee:') || (p.recordId !== undefined && currentIds.has(p.recordId)));
  const recordsById = new Map(allRecords.map(record => [record.id, record]));
  const candidatesByBatch = new Map<string, readonly LinkPerson[]>();
  const departmentsByName = new Map<string, { id: string; name: string }[]>();
  for (const department of departments) {
    const key = normaliseKey(department.name);
    const group = departmentsByName.get(key) ?? [];
    group.push(department); departmentsByName.set(key, group);
  }
  const affectedByScope = new Map<string, number>();
  for (const record of records) {
    if (['REGISTERED', 'EXCLUDED'].includes(record.status)) continue;
    const key = scopeKey(normaliseKey(record.currentDepartment ?? null), branchKey(record.plantBranchCode));
    affectedByScope.set(key, (affectedByScope.get(key) ?? 0) + 1);
  }
  // Evidence describes saved HOD fields in this import, not verified identity agreement.
  const evidenceByScope = new Map<string, HodEvidence>();
  const evidenceGroups = new Map<string, Map<string, HodEvidence['groups'][number]>>();
  const hodDirectory: HodDirectoryEntry[] = [];
  const eligible = new Set(currentOptions.filter(p => !p.unavailable).map(p => index.canonical(p.target)));
  const departmentNamesById = new Map(departments.map(d => [d.id, d.name]));
  for (const assignment of assignments) {
    const target = assignment.employeeId ? `employee:${assignment.employeeId}` : assignment.pendingRecordId ? `record:${assignment.pendingRecordId}` : null;
    const resolution = index.resolve(target, 'Department HOD');
    hodDirectory.push({key: `confirmed:${assignment.id}`, source:'CONFIRMED', departmentId: assignment.departmentId, branchKey: assignment.branchKey,
      department: departmentNamesById.get(assignment.departmentId) ?? 'Department unavailable', branch: assignment.branchLabel || 'Branch not specified',
      target: resolution.target, person: resolution.person, selectable: !!resolution.target && !resolution.error && eligible.has(resolution.target),
      note: assignment.isUnassigned ? 'Not assigned' : resolution.error ? 'Person unavailable — review assignment' : resolution.target && !eligible.has(resolution.target) ? 'Pending in another import — register there before selecting here' : resolution.warning});
  }
  const importedDirectory = new Set<string>();
  for (const record of records) {
    if (record.status === 'EXCLUDED' || record.batch?.status === 'CANCELLED') continue;
    const scope = scopeKey(normaliseKey(record.currentDepartment ?? null), branchKey(record.plantBranchCode));
    const evidence = evidenceByScope.get(scope) ?? {total:0, blank:0, groups:[]};
    evidenceByScope.set(scope,evidence); evidence.total++;
    const name = reportingKey(record.hodName) && !isNotApplicable(record.hodName) ? (record.hodName ?? '').trim() : '';
    const title = reportingKey(record.hodDesignation) && !isNotApplicable(record.hodDesignation) ? (record.hodDesignation ?? '').trim() : '';
    if (!name && !title) { evidence.blank++; continue; }
    const groups = evidenceGroups.get(scope) ?? new Map<string, HodEvidence['groups'][number]>(); evidenceGroups.set(scope,groups);
    const key = JSON.stringify([completeNameKey(name),reportingKey(title)]);
    let group = groups.get(key);
    if (!group) {group={name,designation:title,count:0,records:[]};groups.set(key,group);evidence.groups.push(group);}
    group.count++;group.records.push({id:record.id,name:personName(record),employeeCode:record.employeeCode ?? '',rowNumber:record.rowNumber ?? null});
    const imported = index.match(name,title,currentOptions,'HOD',{nameOnly:true});
    if (!imported.error && imported.person && imported.target) {
      const entryKey = JSON.stringify([scope,imported.target]);
      if (!importedDirectory.has(entryKey)) {importedDirectory.add(entryKey);hodDirectory.push({key:`imported:${entryKey}`,source:'IMPORTED',departmentId:departmentsByName.get(normaliseKey(record.currentDepartment ?? null))?.length === 1 ? departmentsByName.get(normaliseKey(record.currentDepartment ?? null))![0].id : null,branchKey:branchKey(record.plantBranchCode),department:record.currentDepartment ?? 'Department not set',branch:record.plantBranchCode?.trim() || 'Branch not specified',target:imported.target,person:imported.person,selectable:eligible.has(imported.target),note:'Named in this import — not confirmation of the department HOD'});}
    }
  }
  for (const evidence of evidenceByScope.values()) evidence.groups.sort((a,b)=>b.count-a.count || a.name.localeCompare(b.name) || a.designation.localeCompare(b.designation));
  hodDirectory.sort((a,b)=>a.department.localeCompare(b.department) || a.branch.localeCompare(b.branch) || (a.person?.name ?? '').localeCompare(b.person?.name ?? ''));
  const byScope = new Map(assignments.map(a => [scopeKey(a.departmentId, a.branchKey), a]));
  const byRecord: Record<string, RecordPeopleLinks> = {};
  for (const record of records) {
    const matches = departmentsByName.get(normaliseKey(record.currentDepartment ?? null)) ?? [];
    const department = matches.length === 1 ? matches[0] : null;
    const branch = branchKey(record.plantBranchCode), key = scopeKey(department?.id ?? '', branch);
    const assignment = byScope.get(key);
    const reviewKey = assignment ? `${assignment.id}:${assignment.revision}` : null;
    const imported = index.match(record.hodName, record.hodDesignation, currentOptions, 'HOD', { nameOnly: true });
    const importedFilled = [record.hodName, record.hodDesignation].some(s => !!s?.trim() && !isNotApplicable(s));
    let resolved = assignment ? assignment.isUnassigned ? noLink()
      : index.resolve(assignment.employeeId ? `employee:${assignment.employeeId}` : assignment.pendingRecordId ? `record:${assignment.pendingRecordId}` : '__missing__', 'Department HOD')
      : noLink();
    if (!department && importedFilled) resolved = failedLink('Choose a recognised, unique department before choosing its HOD.');
    else if (!assignment && importedFilled) resolved = failedLink('Review the imported HOD and save the department HOD choice.');
    else if (assignment && !resolved.error && importedFilled && record.hodReviewKey !== reviewKey
      && (imported.error || index.canonical(imported.target) !== index.canonical(resolved.target)))
      resolved = { ...resolved, state: 'NEEDS_ATTENTION', error: 'The imported HOD differs from the department choice. Review and confirm the HOD for this department and branch.', warning: null };
    const hod: HodResolution = { ...resolved, departmentId: department?.id ?? null, departmentName: department?.name ?? record.currentDepartment ?? '',
      branchKey: branch, branchLabel: record.plantBranchCode?.trim() || 'Branch not specified',
      evidenceKey: scopeKey(normaliseKey(record.currentDepartment ?? null), branch),
      suggestions: imported.suggestions,
      version: JSON.stringify([key, reviewKey]), reviewKey, suggestedTarget: imported.error ? null : imported.target,
      affectedRecords: affectedByScope.get(scopeKey(normaliseKey(record.currentDepartment ?? null), branch)) ?? 0 };
    let candidates = candidatesByBatch.get(record.batchId);
    if (!candidates) {
      candidates = options.filter(p => p.target.startsWith('employee:') || p.batchId === record.batchId);
      candidatesByBatch.set(record.batchId, candidates);
    }
    byRecord[record.id] = { hod, ...resolveRecordRelievers(record, options, allRecords, { index, candidates, recordsById }) };
  }
  return { options: currentOptions.filter(p => !p.unavailable), byRecord, hodDirectory, hodEvidence: Object.fromEntries(evidenceByScope) };
}

/**
 * HOD problems block. Relievers are optional: a reliever that can't be linked is a warning, and
 * registration leaves that reliever empty (see registrationPeopleData).
 */
export function peopleLinkFindings(links: RecordPeopleLinks) {
  return ([['hodName', links.hod], ['reliever1Name', links.first], ['reliever2Name', links.second]] as const)
    .filter(([, result]) => result.error).map(([field, result]) => ({ field, message: result.error!, code: 'PEOPLE_LINK',
      ...(field === 'hodName' ? {} : { severity: 'warning' as const }) }));
}
