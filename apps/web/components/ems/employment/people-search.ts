// People search for Module 4: name or employee code only. Every word must match, in any order.
// Same ranking as the EMS employee list: whole words, then word starts, then anywhere.

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
/** The words typed: split on spaces only, so "EMP-0042" or "Mary-Anne" stay whole. */
const words = (s: string) => fold(s).split(/\s+/).filter(Boolean);
/** A name's words, plus their parts and apostrophe-free form ("mary-anne" → "mary", "anne"; "o'brien" → "obrien"). */
const nameParts = (s: string) =>
  [...new Set(words(s).flatMap((w) => [w, w.replace(/['’]/g, ""), ...w.split(/[-'’]+/)]))].filter(Boolean);

export const PERSON_MATCH = { EXACT: 0, PREFIX: 1, CONTAINS: 2 } as const;

/** Lower is better; null means the person doesn't match. An empty query matches everyone equally. */
export function personSearchRank(query: string, person: { name: string; employeeCode?: string | null }): number | null {
  const wanted = words(query);
  if (!wanted.length) return PERSON_MATCH.EXACT;
  const code = fold(person.employeeCode ?? "").trim();
  const parts = [...nameParts(person.name), ...(code ? [code] : [])];
  const haystacks = [fold(person.name), code].filter(Boolean);
  let rank: number = PERSON_MATCH.EXACT;
  for (const word of wanted) {
    const best = parts.includes(word) ? PERSON_MATCH.EXACT
      : parts.some((p) => p.startsWith(word)) ? PERSON_MATCH.PREFIX
      : haystacks.some((h) => h.includes(word)) ? PERSON_MATCH.CONTAINS
      : null;
    if (best === null) return null;
    rank = Math.max(rank, best);
  }
  return rank;
}
