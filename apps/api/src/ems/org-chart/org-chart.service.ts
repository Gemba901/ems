import { Role } from "src/common/enum/role.enum";
import { canReadCompanyEmployment, reportingIssuesScope } from "./chart-visibility";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "src/prisma/prisma.service";
import { tenantTransaction } from "src/prisma/tenant-transaction";
import { personFullName } from "../onboarding-text";
import { everydayName } from "../lifecycle/record-modules";
import { analysePeople, type ChartPerson } from "./org-chart.model";
const bodies = new Set(["BOARD", "COMMITTEE", "MANAGEMENT_COMMITTEE", "OWNER"]);
@Injectable()
export class EmsOrgChartService {
  constructor(private readonly db: PrismaService) {}
  async read(organizationId: string, role?: Role, userId?: string) {
    const employmentDetails = canReadCompanyEmployment(role);
    const issuesScope = reportingIssuesScope(role);
    return tenantTransaction(this.db, organizationId, async (tx) => {
      // Explicit allowlist: no contacts, identity documents, family, access roles or credentials.
      const rows = await tx.employee.findMany({
        where: { organizationId, ...(employmentDetails ? {} : { employmentStatus: { in: ["ACTIVE", "PROBATION"] as ("ACTIVE" | "PROBATION")[] } }) },
        orderBy: [{ firstName: "asc" }, { id: "asc" }],
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          middleName: true,
          lastName: true,
          jobTitle: true,
          departmentId: true,
          plantBranch: true,
          reportingManagerId: true,
          reportsToBoard: true,
          reportingBody: true,
          employmentStatus: true,
          avatarUrl: true,
          emsPersonalDetails: { select: { preferredName: true } },
        },
      });
      const departments = await tx.department.findMany({
        where: { organizationId },
        select: { id: true, name: true },
      });
      const byDepartment = new Map(departments.map((d) => [d.id, d]));
      const ids = new Set(rows.map((p) => p.id));
      const unavailable: string[] = [];
      const people: ChartPerson[] = rows.map((p) => {
        if (p.reportingManagerId && !ids.has(p.reportingManagerId))
          unavailable.push(p.id);
        // Day to day BEES uses the preferred name ("Wanjiku Mwangi"); the legal name stays searchable.
        const legalName = personFullName(p);
        const name = everydayName({ ...p, preferredName: p.emsPersonalDetails?.preferredName });
        return {
          id: p.id,
          employeeCode: p.employeeCode,
          name,
          legalName: name === legalName ? null : legalName,
          jobTitle: p.jobTitle,
          department: p.departmentId
            ? (byDepartment.get(p.departmentId) ?? null)
            : null,
          branch: null,
          branchText: p.plantBranch?.trim() || null,
          managerId:
            p.reportingManagerId && ids.has(p.reportingManagerId)
              ? p.reportingManagerId
              : null,
          reportsToBody: p.reportsToBoard
            ? "BOARD"
            : p.reportingBody && bodies.has(p.reportingBody)
              ? p.reportingBody
              : null,
          status: p.employmentStatus,
          photoUrl: p.avatarUrl,
        };
      });
      const result = analysePeople(people);
      const missing = new Set(unavailable);
      result.issues = result.issues.filter(
        (i) => !(missing.has(i.employeeId) && i.kind === "NO_MANAGER"),
      );
      unavailable.forEach((employeeId) =>
        result.issues.push({ employeeId, kind: "MANAGER_UNAVAILABLE" }),
      );
      // Reporting issues: everyone's for HR, Admin and Executives; a HOD's own department; nobody else's.
      let ownDepartment: string | null = null;
      if (issuesScope === "department" && userId) {
        const own = await tx.employee.findFirst({ where: { organizationId, userId }, select: { departmentId: true } });
        ownDepartment = own?.departmentId ?? null;
      }
      if (issuesScope !== "all") {
        const inDepartment = new Set(rows.filter((p) => ownDepartment && p.departmentId === ownDepartment).map((p) => p.id));
        result.issues = result.issues.filter((issue) => inDepartment.has(issue.employeeId));
      }
      return {
        ...result,
        // Staff see who people are, not their employee code or employment status.
        people: result.people.map(p => ({...p, active: p.status === "ACTIVE" || p.status === "PROBATION", status: employmentDetails ? p.status : null, employeeCode: employmentDetails ? p.employeeCode : null})),
        capabilities: { employmentDetails, inactivePeople: employmentDetails, reportingIssues: ownDepartment || issuesScope === "all" ? issuesScope : "none" },
        source: "EMS registered employees",
        refreshedAt: new Date().toISOString(),
      };
    });
  }
}
