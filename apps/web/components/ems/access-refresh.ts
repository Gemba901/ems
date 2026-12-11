/**
 * Every screen that shows someone's access: the Employees list (role and "suggestion waiting"), the profile and its
 * Access card, and Access suggestions. After any access change, decision or suggestion, all of them reload, so no
 * list keeps showing the old role or a suggestion that's already been decided.
 */
export const ACCESS_QUERY_KEYS = [
  ["ems-employees"], ["ems-employees-list"], ["ems-employee"], ["employee"], ["ems-access"], ["ems-access-suggestions"],
] as const;

export function refreshAccessViews(client: { invalidateQueries: (filters: { queryKey: readonly string[] }) => Promise<unknown> }) {
  return Promise.all(ACCESS_QUERY_KEYS.map(queryKey => client.invalidateQueries({ queryKey })));
}
