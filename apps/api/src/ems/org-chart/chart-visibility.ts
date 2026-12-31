import { Role } from 'src/common/enum/role.enum';
/** Company-wide HR detail. Team/self detail is authorised separately by the person-details service. */
export const canReadCompanyEmployment = (role: Role | undefined) =>
  !!role &&
  [Role.SUPER_ADMIN, Role.ADMIN, Role.HR, Role.MANAGEMENT].includes(role);

/**
 * Who sees reporting-line problems on the chart: HR, Admin and Executives see everyone's; a HOD sees their own
 * department's; other staff see none (they're HR's to fix, and point at named colleagues).
 */
export const reportingIssuesScope = (
  role: Role | undefined,
): 'all' | 'department' | 'none' =>
  canReadCompanyEmployment(role)
    ? 'all'
    : role === Role.HOD
      ? 'department'
      : 'none';
