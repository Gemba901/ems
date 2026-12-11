// Position = department + job title, matched ignoring case and spacing. Used to find the JD for a person and everyone in a position.

/** "Sales  Manager", "sales manager" and "SalesManager" are the same position title. */
export function positionKey(jobTitle: string | null | undefined): string {
  return (jobTitle ?? '').toLowerCase().replace(/\s+/g, '');
}

/** The title as HR typed it, tidied for display: trimmed, single spaces. */
export function displayJobTitle(jobTitle: string | null | undefined): string {
  return (jobTitle ?? '').trim().replace(/\s+/g, ' ');
}

/** True when the person holds the position: same department and the same title once case and spacing are ignored. */
export function holdsPosition(
  person: { departmentId: string | null; jobTitle: string | null },
  position: { departmentId: string; positionKey: string },
): boolean {
  return (
    !!person.departmentId &&
    person.departmentId === position.departmentId &&
    !!positionKey(person.jobTitle) &&
    positionKey(person.jobTitle) === position.positionKey
  );
}
