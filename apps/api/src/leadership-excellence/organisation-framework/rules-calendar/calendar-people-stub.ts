// Test helper, never bound by a production module. In the app the calendar reads people from EMS
// (EmsCalendarPeopleSource); spec files have no database, so they hand the calendar this stand-in instead.
// Usage: new RulesCalendarService(db, calendarPeopleStub([{ id: 'emp-1', organizationId: 'org-1', name: 'Asha Patel' }]))
import type { CalendarDirectory } from './calendar-audience.types';
import type { CalendarPeopleSource } from './calendar-people.source';

type DirectoryPerson = CalendarDirectory['people'][number];

/** One person in the stand-in. Only id, company and name are needed; the rest default to empty and active. */
export type StubPerson = Pick<DirectoryPerson, 'id' | 'name'> &
  Partial<Omit<DirectoryPerson, 'id' | 'name'>> & { organizationId: string };

export type StubDepartment = {
  id: string;
  name: string;
  organizationId: string;
};

/** A people source that answers from fixed lists, only ever returning the asked company's people and departments. */
export const calendarPeopleStub = (
  people: StubPerson[],
  departments: StubDepartment[] = [],
): CalendarPeopleSource => ({
  read: (_tx, organizationId) =>
    Promise.resolve({
      source: 'EMS',
      loadedAt: new Date().toISOString(),
      departments: departments
        .filter((department) => department.organizationId === organizationId)
        .map(({ id, name }) => ({ id, name })),
      people: people
        .filter((person) => person.organizationId === organizationId)
        .map((person) => ({
          id: person.id,
          name: person.name,
          code: person.code ?? null,
          jobTitle: person.jobTitle ?? null,
          departmentId: person.departmentId ?? null,
          branch: person.branch ?? null,
          active: person.active ?? true,
        })),
    }),
});
