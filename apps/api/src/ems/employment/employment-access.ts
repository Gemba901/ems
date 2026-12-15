// Who may see or change what: HR everything; HOD reporting, level, grade and JD for their own department only; employee views own record and acknowledges own JD.
import { ForbiddenException } from '@nestjs/common';
import { Role } from 'src/common/enum/role.enum';

/** The signed-in person, with their own employee record when one is linked. */
export type EmploymentViewer = {
  organizationId: string;
  userId: string;
  role: Role | undefined;
  employeeId: string | null;
  departmentId: string | null;
};

/** The employee being looked at or changed. */
export type EmploymentSubject = { id: string; departmentId: string | null };

export const HR_ROLES: readonly Role[] = [Role.SUPER_ADMIN, Role.ADMIN, Role.HR];

export const isHr = (viewer: EmploymentViewer) =>
  !!viewer.role && HR_ROLES.includes(viewer.role);

/** A HOD with a department of their own. */
export const isHodOf = (viewer: EmploymentViewer, departmentId: string | null) =>
  viewer.role === Role.HOD && !!viewer.departmentId && viewer.departmentId === departmentId;

export const isSelf = (viewer: EmploymentViewer, subject: EmploymentSubject) =>
  !!viewer.employeeId && viewer.employeeId === subject.id;

/** What the viewer may do on one person's Module 4 record. */
export function employmentPermissions(viewer: EmploymentViewer, subject: EmploymentSubject) {
  const hr = isHr(viewer);
  const hod = isHodOf(viewer, subject.departmentId);
  return {
    view: hr || hod || isSelf(viewer, subject),
    editContract: hr,
    /** HODs change the manager within their department; moving someone to another department is HR's. */
    changeManager: hr || hod,
    changeDepartment: hr,
    editJobTitle: hr,
    editLevelGrade: hr || hod,
    manageJobDescription: hr || hod,
  };
}

export type EmploymentPermissions = ReturnType<typeof employmentPermissions>;

export function requirePermission(
  allowed: boolean,
  message = 'You do not have access to this part of the record.',
) {
  if (!allowed) throw new ForbiddenException(message);
}

/** JD library scope: HR sees every department; a HOD sees their own; anyone else nothing. */
export function jobDescriptionScope(viewer: EmploymentViewer): { departmentId?: string } {
  if (isHr(viewer)) return {};
  if (viewer.role === Role.HOD && viewer.departmentId) return { departmentId: viewer.departmentId };
  throw new ForbiddenException('Only HR or a HOD can manage job descriptions.');
}

/** Publishing or issuing a JD for a position in this department. */
export function canManageJobDescriptionsFor(viewer: EmploymentViewer, departmentId: string) {
  return isHr(viewer) || isHodOf(viewer, departmentId);
}
