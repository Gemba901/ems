import { normaliseKey } from '../onboarding-text';
import type {
  EmsDepartmentHod,
  EmsDirectoryPerson,
} from './ems-directory.contract';

/** Directory identity preserves qualifiers: Factory (East) is not Factory (West).
 * This is deliberately separate from the legacy onboarding/HOD storage key.
 * Neither key is a permanent location ID. Never infer aliases from bracketed text.
 */
export function directoryBranchKey(value: string | null): string {
  return (value ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** One stable display spelling for both structure and Calendar branch choices. */
export function directoryBranchLabels(
  people: readonly Pick<EmsDirectoryPerson, 'branch' | 'branchKey'>[],
) {
  const labels = new Map<string, string>();
  for (const p of people) {
    const label = p.branch?.trim().replace(/\s+/g, ' ');
    if (!label || !p.branchKey) continue;
    const previous = labels.get(p.branchKey);
    // Independent of employee order, activity or department filtering.
    if (!previous || label < previous) labels.set(p.branchKey, label);
  }
  return labels;
}

/** Adapt saved legacy HOD scopes without rewriting assignments or guessing which
 * qualified branch they meant. Ambiguous scopes require review, never fan out authority.
 */
export function directoryHodScopes(
  rows: readonly EmsDepartmentHod[],
  people: readonly EmsDirectoryPerson[],
): EmsDepartmentHod[] {
  const scopes = new Map<string, Map<string, string>>();
  const scope = (department: string, legacy: string) =>
    JSON.stringify([department, legacy]);
  for (const p of people) {
    if (!p.departmentId) continue;
    const id = scope(p.departmentId, normaliseKey(p.branch));
    const branches = scopes.get(id) ?? new Map<string, string>();
    branches.set(p.branchKey, p.branch ?? '');
    scopes.set(id, branches);
  }
  const result = new Map<string, EmsDepartmentHod>();
  for (const row of rows) {
    const candidates = new Map(
      scopes.get(scope(row.departmentId, row.branchKey)),
    );
    const labelKey = directoryBranchKey(row.branchLabel);
    const labelMatches = normaliseKey(row.branchLabel) === row.branchKey;
    if (labelMatches) candidates.set(labelKey, row.branchLabel);
    // Preserve a scope without employees; a corrupt/missing label cannot assert a HOD.
    if (!candidates.size) {
      // Keep an unusable saved label visible as Needs attention. Its key must
      // still match the displayed fallback or the chart loses that state.
      const fallbackLabel = row.branchLabel.trim() || row.branchKey;
      candidates.set(directoryBranchKey(fallbackLabel), fallbackLabel);
    }
    for (const [branchKey, branchLabel] of candidates) {
      const id = scope(row.departmentId, branchKey);
      const ambiguous =
        candidates.size !== 1 || !labelMatches || result.has(id);
      result.set(id, {
        ...row,
        branchKey,
        branchLabel,
        ...(ambiguous
          ? { state: 'NEEDS_ATTENTION' as const, person: null }
          : {}),
      });
    }
  }
  return [...result.values()];
}
