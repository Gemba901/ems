import { BadRequestException, ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AuthService } from 'src/auth/auth.service';
import * as XLSX from 'xlsx';
import { Prisma, RoleName } from 'db';
import { DwmsService } from 'src/dwms/dwms.service';
import { EmailService } from 'src/notifications/channels/email.service';
import { EmployeeImportMapping, IMPORT_FIELD_ALIASES, ImportField, splitFullName } from './employee-import-mapping';

type EmployeeImportRow = {
    rowNumber: number;
    employeeCode?: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    fullName?: string;
    email?: string;
    personalEmail?: string;
    phone?: string;
    department?: string;
    plantBranch?: string;
    section?: string;
    workStation?: string;
    jobTitle?: string;
    gender?: string;
    dateOfBirth?: Date;
    nationalId?: string;
    employmentStatus?: string;
    employmentType?: string;
    dateJoined?: Date;
    skillLevel?: string;
    trainingNeeded?: boolean;
    jobDescription?: string;
    homeAddress?: string;
    roleName?: RoleName;
};

type ImportIssue = { row: number; message: string };

const EMPTY_VALUES = new Set(['', 'no information available', 'not applicable', 'n/a', 'na', 'none', '-']);

@Injectable()
export class EmployeeService {
    constructor (
        private prisma: PrismaService,
        private authService: AuthService,
        @Optional() private dwmsService?: DwmsService,
        @Optional() private emailService?: EmailService,
    ) {}

    private normalizePhoneForStorage(raw: string | undefined): string | undefined {
        if (!raw) return undefined;
        const digits = raw.replace(/\D/g, '');
        if (digits.startsWith('0')) return '254' + digits.slice(1);
        return digits;
    }

    private async assertDepartment(departmentId: string | null | undefined, organizationId: string) {
        if (!departmentId) return;
        const department = await this.prisma.department.findFirst({ where: { id: departmentId, organizationId }, select: { id: true } });
        if (!department) throw new BadRequestException('Department not found in this organization');
    }

    async onboardEmployee(data: any, organizationId: string) {
        await this.assertDepartment(data.departmentId, organizationId);
        const role = await this.prisma.role.findUnique({ where: { id: Number(data.roleId) } });
        if (!role || role.name === 'SUPER_ADMIN') throw new ForbiddenException('Cannot assign this role');
        const email = String(data.email ?? '').trim().toLowerCase();
        const phone = this.normalizePhoneForStorage(data.phone);

        // Reject if this email or phone already belongs to an employee in THIS org
        const orConditions: any[] = [{ email, organizationId }];
        if (phone) orConditions.push({ phone, organizationId });

        const existingInOrg = await this.prisma.employee.findFirst({
            where: { OR: orConditions },
        });
        if (existingInOrg) throw new BadRequestException('An employee with this email or phone already exists in this organization');

        // Check if a user account already exists (in any org) by email or phone
        const userConditions: any[] = [{ email }];
        if (phone) userConditions.push({ phone });

        const existingUser = await this.prisma.user.findFirst({
            where: { OR: userConditions },
        });

        const result = await this.prisma.$transaction(async (tx) => {
            let userId: string;

            if (existingUser) {
                // Reuse the existing user account — just add a new org membership
                userId = existingUser.id;

                const alreadyMember = await tx.userOrganization.findUnique({
                    where: { userId_organizationId: { userId, organizationId } },
                });
                if (alreadyMember) throw new BadRequestException('This user is already a member of this organization');

                await tx.userOrganization.create({
                    data: { userId, organizationId, roleId: Number(data.roleId) },
                });
            } else {
                // Brand-new user
                const newUser = await tx.user.create({
                    data: {
                        email,
                        phone: phone ?? `no-phone-${Date.now()}`,
                        name: `${data.firstName} ${data.lastName}`,
                    },
                });
                userId = newUser.id;

                await tx.userOrganization.create({
                    data: { userId, organizationId, roleId: Number(data.roleId) },
                });
            }

            return tx.employee.create({
                data: {
                    firstName: data.firstName,
                    lastName: data.lastName,
                    email,
                    phone: phone ?? null,
                    departmentId: data.departmentId ?? null,
                    organizationId,
                    userId,
                },
                include: {
                    department: true,
                    user: {
                        omit: { password: true },
                        include: {
                            organizations: {
                                where: { organizationId },
                                include: { role: true },
                            },
                        },
                    },
                },
            });
        });

        await this.dwmsService?.synchronizeEmployeeActivities(
            organizationId,
            result.id,
            { isNewEmployee: true },
        );
        return result;
    }

    async getDepartmentsByOrganization(organizationId: string) {
        return this.prisma.department.findMany({
            where: { organizationId },
            orderBy: { name: 'asc' },
            include: { _count: { select: { employees: true } } },
        });
    }

    // Every HOD in the org, for the suggestion routing dropdown. Departments aren't
    // plant-scoped, so a generic department name (e.g. "Production") can have several
    // HODs — one per plant/branch. Listing HODs individually (name + plant + department +
    // designation) lets the picker disambiguate which one a suggestion should go to.
    async getDepartmentHODs(organizationId: string) {
        const hods = await this.prisma.employee.findMany({
            where: {
                organizationId,
                departmentId: { not: null },
                user: {
                    organizations: {
                        some: { organizationId, role: { name: RoleName.HOD } },
                    },
                },
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                jobTitle: true,
                plantBranch: true,
                department: { select: { id: true, name: true } },
            },
            orderBy: [{ department: { name: 'asc' } }, { firstName: 'asc' }],
        });

        return hods
            .filter((h) => h.department)
            .map((h) => ({
                id: h.id,
                name: `${h.firstName} ${h.lastName}`,
                plantBranch: h.plantBranch,
                jobTitle: h.jobTitle,
                department: h.department!,
                label: [
                    `${h.firstName} ${h.lastName}`,
                    h.plantBranch,
                    h.department!.name,
                    h.jobTitle,
                ].filter(Boolean).join(' - '),
            }));
    }

    // get the employee record that belongs to the logged-in user within their current org
    async getMyEmployeeProfile(userId: string, organizationId: string) {
        const employee = await this.prisma.employee.findFirst({
            where: { userId, organizationId },
            include: {
                department: true,
                user: {
                    omit: { password: true },
                    include: {
                        organizations: {
                            where: { organizationId },
                            include: { role: true },
                        },
                    },
                },
            },
        });
        if (!employee) throw new BadRequestException('Employee profile not found for this user');
        return employee;
    }

    // get the logged-in user's department colleagues (for team-member pickers)
    async getMyColleagues(userId: string, organizationId: string) {
        const me = await this.prisma.employee.findFirst({
            where: { userId, organizationId },
            select: { id: true, departmentId: true },
        });
        if (!me) throw new BadRequestException('Employee profile not found for this user');
        if (!me.departmentId) return [];

        return this.prisma.employee.findMany({
            where: {
                departmentId: me.departmentId,
                organizationId,
                id: { not: me.id },
            },
            select: { id: true, firstName: true, lastName: true, jobTitle: true },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        });
    }

    // get employee details by id
    async getEmployeeById(id: string, organizationId: string) {
        const employee = await this.prisma.employee.findFirst({
            where: { id, organizationId },
            include: {
                department: true,
                user: {
                    omit: { password: true },
                    include: {
                        organizations: { where: { organizationId }, include: { role: true } },
                    },
                },
                committeeMembers: {
                    include: { committee: true },
                },
            },
        });
        if (!employee) throw new BadRequestException('Employee not found');
        return employee;
    }

    // get all employees in an organization with pagination, optional search and department filter
    async getEmployeesByOrganization(
        organizationId: string,
        skip: number = 0,
        take: number = 10,
        search?: string,
        departmentId?: string,
    ) {
        const where: any = { organizationId };
        if (departmentId) where.departmentId = departmentId;
        if (search) {
            where.OR = [
                { firstName: { contains: search, mode: 'insensitive' } },
                { lastName:  { contains: search, mode: 'insensitive' } },
                { email:     { contains: search, mode: 'insensitive' } },
            ];
        }
        return this.prisma.employee.findMany({
            where,
            include: {
                department: true,
                user: {
                    omit: { password: true },
                    include: {
                        organizations: {
                            where: { organizationId },
                            include: { role: true },
                        },
                    },
                },
            },
            orderBy: { firstName: 'asc' },
            skip,
            take,
        });
    }

    // count employees in an organization, respecting the same filters as getEmployeesByOrganization
    async countEmployeesByOrganization(
        organizationId: string,
        search?: string,
        departmentId?: string,
    ): Promise<number> {
        const where: any = { organizationId };
        if (departmentId) where.departmentId = departmentId;
        if (search) {
            where.OR = [
                { firstName: { contains: search, mode: 'insensitive' } },
                { lastName:  { contains: search, mode: 'insensitive' } },
                { email:     { contains: search, mode: 'insensitive' } },
            ];
        }
        return this.prisma.employee.count({ where });
    }

    // get employees in a specific department with pagination
    async getEmployeesByDepartment(departmentId: string, organizationId: string, skip: number = 0, take: number = 10) {
        const query = { departmentId, organizationId };

        return this.prisma.employee.findMany({
            where: query,
            include: {
                department: true,
                user: { omit: { password: true } },
            },
            skip,
            take,
        });
    }

    // count total employees in a department
    async countEmployeesByDepartment(departmentId: string, organizationId: string): Promise<number> {
        return this.prisma.employee.count({
            where: { departmentId, organizationId }
        });
    }

    // update employee details
    async updateEmployee(id: string, data: any, organizationId: string) {
        await this.assertDepartment(data.departmentId, organizationId);
        const employee = await this.prisma.employee.findFirst({ where: { id, organizationId } });
        if (!employee) throw new BadRequestException('Employee not found');

        const updatedEmployee = await this.prisma.employee.update({
            where: { id, organizationId },
            data: {
                firstName: data.firstName,
                lastName: data.lastName,
                email: data.email,
                phone: data.phone,
                departmentId: data.departmentId,
            }
        });

        await this.dwmsService?.synchronizeEmployeeActivities(organizationId, id, {
            previousDepartmentId: employee.departmentId,
            previousJobTitle: employee.jobTitle,
            previousEmploymentStatus: employee.employmentStatus,
        });

        const signInEmail = await this.syncSignInEmail(employee.userId, data.email);
        return signInEmail ? { ...updatedEmployee, signInEmail } : updatedEmployee;
    }

    // The employee record's email is company contact data; sign-in and password reset read the
    // login account's email. Copy a changed email across only when the account belongs to this
    // company alone (the same rule resetEmployeePassword uses), so one company can't change how a
    // shared account signs in. The old address is told about the change.
    private async syncSignInEmail(
        userId: string | null,
        rawEmail: unknown,
    ): Promise<{ changed: boolean; notice?: string } | undefined> {
        if (!userId || typeof rawEmail !== 'string' || !rawEmail.trim()) return undefined;
        const email = rawEmail.trim().toLowerCase();

        const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } });
        if (!user || user.email === email) return undefined;

        const memberships = await this.prisma.userOrganization.count({ where: { userId } });
        if (memberships !== 1) {
            return { changed: false, notice: 'Saved. This person also signs in to another company, so their sign-in email did not change.' };
        }

        const taken = { changed: false, notice: 'Saved. Another account already uses this email, so the sign-in email did not change.' };
        const other = await this.prisma.user.findFirst({ where: { email, NOT: { id: userId } }, select: { id: true } });
        if (other) return taken;

        try {
            await this.prisma.user.update({ where: { id: userId }, data: { email } });
        } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return taken;
            throw err;
        }

        if (user.email) {
            await this.emailService?.send({
                to: user.email,
                subject: 'Your Gemba PMS sign-in email was changed',
                title: 'Sign-in email changed',
                message: `Your company's administrator changed the email you use to sign in to Gemba PMS, ${user.name}, to ${email}. If you did not expect this, contact your administrator.`,
            });
        }
        return { changed: true };
    }

    // aggregate workforce stats for the HR reports page
    async getOrganizationStats(organizationId: string) {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const [total, withActiveAccounts, recentlyAdded, departments, roleGroups, recentEmployees] = await Promise.all([
            this.prisma.employee.count({ where: { organizationId } }),
            // Only count employees whose linked user has actually set a password
            this.prisma.employee.count({
                where: { organizationId, user: { password: { not: null } } },
            }),
            this.prisma.employee.count({ where: { organizationId, createdAt: { gte: thirtyDaysAgo } } }),
            this.prisma.department.findMany({
                where: { organizationId },
                include: { _count: { select: { employees: true } } },
                orderBy: { name: 'asc' },
            }),
            this.prisma.userOrganization.groupBy({
                by: ['roleId'],
                where: { organizationId },
                _count: { roleId: true },
            }),
            this.prisma.employee.findMany({
                where: { organizationId },
                orderBy: { createdAt: 'desc' },
                take: 10,
                include: {
                    department: { select: { name: true } },
                    user: { select: { password: true } },
                },
            }),
        ]);

        const roles = roleGroups.length
            ? await this.prisma.role.findMany({ where: { id: { in: roleGroups.map(r => r.roleId) } } })
            : [];

        return {
            total,
            withAccounts: withActiveAccounts,
            withoutAccounts: total - withActiveAccounts,
            recentlyAdded,
            byDepartment: departments
                .map(d => ({ name: d.name, count: d._count.employees }))
                .filter(d => d.count > 0)
                .sort((a, b) => b.count - a.count),
            byRole: roleGroups
                .map(r => ({
                    name: roles.find(role => role.id === r.roleId)?.name ?? 'Unknown',
                    count: r._count.roleId,
                }))
                .sort((a, b) => b.count - a.count),
            recentEmployees: recentEmployees.map(e => ({
                id: e.id,
                firstName: e.firstName,
                lastName: e.lastName,
                email: e.email,
                department: e.department?.name ?? null,
                createdAt: e.createdAt.toISOString(),
                hasActiveAccount: e.user?.password != null,
            })),
        };
    }

    // update an employee's role within their organization
    async updateEmployeeRole(id: string, roleId: number, organizationId: string) {
        const employee = await this.prisma.employee.findFirst({ where: { id, organizationId } });
        if (!employee) throw new BadRequestException('Employee not found');
        if (employee.organizationId !== organizationId) throw new ForbiddenException('Cannot manage employees from another organization');
        if (!employee.userId) throw new BadRequestException('Employee has no linked user account');

        // Prevent assigning SUPER_ADMIN (id=1)
        if (roleId === 1) throw new ForbiddenException('Cannot assign SUPER_ADMIN role');

        const role = await this.prisma.role.findUnique({ where: { id: roleId } });
        if (!role) throw new BadRequestException('Invalid role');

        await this.prisma.userOrganization.update({
            where: { userId_organizationId: { userId: employee.userId, organizationId } },
            data: { roleId },
        });

        return { message: `Role updated to ${role.name}` };
    }

    // admin generates a short-lived, single-use password for an employee to recover their
    // account — the plaintext is returned here (once) for the admin to relay to the employee
    // out-of-band; the employee redeems it via the "forgot password" flow (auth/verify-temp-password),
    // which is what actually clears their real password and kills their sessions.
    async resetEmployeePassword(id: string, organizationId: string) {
        const employee = await this.prisma.employee.findFirst({ where: { id, organizationId } });
        if (!employee) throw new BadRequestException('Employee not found');
        if (employee.organizationId !== organizationId) throw new ForbiddenException('Cannot manage employees from another organization');
        if (!employee.userId) throw new BadRequestException('Employee has no linked user account');

        // A company administrator must not take over a shared account.
        const memberships = await this.prisma.userOrganization.count({ where: { userId: employee.userId } });
        if (memberships !== 1) throw new ForbiddenException('Shared accounts must use email password recovery');
        const { tempPassword, expiresInMinutes } = await this.authService.generateTempPassword(employee.userId);

        return {
            tempPassword,
            expiresInMinutes,
            message: `Share this temporary password with the employee directly. It expires in ${expiresInMinutes} minutes and can only be used once.`,
        };
    }

    // update employee avatar URL
    async updateAvatar(id: string, avatarUrl: string, organizationId: string, userId: string, roleLevel: string) {
        const employee = await this.prisma.employee.findFirst({ where: { id, organizationId } });
        if (!employee) throw new BadRequestException('Employee not found');

        if (employee.userId !== userId && !['ADMIN', 'SUPER_ADMIN'].includes(roleLevel)) {
            throw new ForbiddenException('You can only update your own avatar');
        }
        return this.prisma.employee.update({
            where: { id, organizationId },
            data: { avatarUrl },
            include: { department: true, user: { omit: { password: true }, include: { organizations: { where: { organizationId }, include: { role: true } } } } },
        });
    }

    async importEmployeesFromWorkbook(
        buffer: Buffer,
        organizationId: string,
        currentUserId?: string,
        dryRun = false,
        mapping?: EmployeeImportMapping,
    ) {
        const org = await this.prisma.organization.findUnique({ where: { id: organizationId } });
        if (!org) throw new BadRequestException('Organization not found');

        const rows = this.parseEmployeeWorkbook(buffer, mapping);
        if (rows.rows.length === 0) {
            throw new BadRequestException('No employee rows were found in the workbook');
        }

        const employeeRole = await this.prisma.role.findUnique({ where: { name: 'EMPLOYEE' } });
        if (!employeeRole) throw new BadRequestException('EMPLOYEE role is not configured');

        const roles = await this.prisma.role.findMany();
        const roleIdByName = new Map(roles.map((r) => [r.name, r.id]));

        const currentEmployee = currentUserId
            ? await this.prisma.employee.findFirst({ where: { userId: currentUserId, organizationId } })
            : null;

        const existingEmployees = await this.prisma.employee.findMany({
            where: { organizationId },
            include: { user: { omit: { password: true }, include: { organizations: { where: { organizationId } } } } },
        });

        const matchedExistingIds = new Set<string>();
        const seenKeys = new Set<string>();
        const issues: ImportIssue[] = [...rows.issues];
        const normalizedRows: EmployeeImportRow[] = [];

        for (const row of rows.rows) {
            const key = this.importRowKey(row);
            if (!key) {
                issues.push({ row: row.rowNumber, message: 'A company email, personal email, phone, or employee code is required' });
                continue;
            }
            if (seenKeys.has(key)) {
                issues.push({ row: row.rowNumber, message: `Duplicate employee key in workbook: ${key}` });
                continue;
            }
            seenKeys.add(key);
            normalizedRows.push(row);
        }

        for (const row of normalizedRows) {
            const match = this.findEmployeeImportMatch(row, existingEmployees, matchedExistingIds);
            if (match) matchedExistingIds.add(match.id);
        }

        const toDelete = existingEmployees.filter((employee) => {
            if (matchedExistingIds.has(employee.id)) return false;
            if (currentEmployee?.id === employee.id) return false;
            return true;
        });

        const summary = {
            organizationId,
            organizationName: org.name,
            rowsRead: rows.rows.length,
            validRows: normalizedRows.length,
            invalidRows: issues.length,
            created: normalizedRows.length - matchedExistingIds.size,
            updated: matchedExistingIds.size,
            deleted: toDelete.length,
            preserved: currentEmployee && !matchedExistingIds.has(currentEmployee.id) ? 1 : 0,
            dryRun,
            issues,
        };

        if (dryRun) return summary;
        if (issues.length > 0) {
            throw new BadRequestException({ message: 'Import has validation issues. Run a dry run to review them.', summary });
        }

        // Pre-fetch users and departments outside the transaction to keep writes fast
        const rowEmails = normalizedRows.map((r) => r.email).filter(Boolean) as string[];
        const rowPhones = normalizedRows.map((r) => r.phone).filter(Boolean) as string[];
        const preloadedUsers =
            rowEmails.length > 0 || rowPhones.length > 0
                ? await this.prisma.user.findMany({
                      where: {
                          OR: [
                              ...(rowEmails.length ? [{ email: { in: rowEmails } }] : []),
                              ...(rowPhones.length ? [{ phone: { in: rowPhones } }] : []),
                          ],
                      },
                  })
                : [];

        const existingDepartments = await this.prisma.department.findMany({ where: { organizationId } });
        const departmentMap = new Map<string, string>();
        for (const dept of existingDepartments) {
            departmentMap.set(this.normalizeKey(dept.name), dept.id);
        }

        // Process each row directly — no wrapping transaction so large imports never time out.
        // The import is idempotent: re-running it will reconcile any partially-applied state.
        const db = this.prisma;

        for (const row of normalizedRows) {
            const departmentId = row.department
                ? await this.getOrCreateDepartment(db, organizationId, row.department, departmentMap)
                : null;

            const existing = this.findEmployeeImportMatch(row, existingEmployees, matchedExistingIds, true);

            const preloadedUser =
                preloadedUsers.find(
                    (u) =>
                        (u.email && row.email && this.normalizeEmail(u.email) === this.normalizeEmail(row.email)) ||
                        (u.phone && row.phone && this.normalizePhone(u.phone) === this.normalizePhone(row.phone)),
                ) ?? null;

            // A recognized Role/Access Level cell always wins (including demotions from a manual
            // change in Settings > Members). A blank/unrecognized cell leaves an existing member's
            // role untouched rather than silently resetting them to EMPLOYEE.
            if (currentUserId && row.roleName === 'SUPER_ADMIN') throw new ForbiddenException('Company imports cannot assign SUPER_ADMIN');
            const resolvedRoleId = row.roleName ? roleIdByName.get(row.roleName) : undefined;

            const user = await this.getOrCreateImportUser(db, row, organizationId, employeeRole.id, resolvedRoleId, preloadedUser);

            const employeeData = {
                firstName: row.firstName,
                lastName: row.lastName,
                email: row.email,
                phone: row.phone ?? null,
                departmentId,
                organizationId,
                userId: user.id,
                employeeCode: row.employeeCode ?? null,
                gender: this.toGender(row.gender) as any,
                dateOfBirth: row.dateOfBirth ?? null,
                nationalId: row.nationalId ?? null,
                employmentStatus: this.toEmploymentStatus(row.employmentStatus) as any,
                employmentType: this.toEmploymentType(row.employmentType) as any,
                jobTitle: row.jobTitle ?? null,
                dateJoined: row.dateJoined ?? null,
                plantBranch: row.plantBranch ?? null,
                workStation: row.workStation ?? row.section ?? null,
                jobDescription: row.jobDescription ?? null,
                homeAddress: row.homeAddress ?? null,
                skillLevel: this.toSkillLevel(row.skillLevel) as any,
                trainingNeeded: row.trainingNeeded ?? null,
            };

            const savedEmployee = existing
                ? await db.employee.update({ where: { id: existing.id }, data: employeeData })
                : await db.employee.create({ data: employeeData });
            await this.dwmsService?.synchronizeEmployeeActivities(
                organizationId,
                savedEmployee.id,
                existing
                    ? {
                          previousDepartmentId: existing.departmentId,
                          previousJobTitle: existing.jobTitle,
                          previousEmploymentStatus: existing.employmentStatus,
                      }
                    : { isNewEmployee: true },
            );
        }

        for (const employee of toDelete) {
            await this.deleteEmployeeInTransaction(db, employee.id, employee);
        }

        return summary;
    }

    // delete employee — removes org membership; deletes user only if they have no remaining memberships
    async deleteEmployee(id: string, organizationId: string) {
        const employee = await this.prisma.employee.findFirst({ where: { id, organizationId } });
        if (!employee) throw new BadRequestException('Employee not found');

        await this.prisma.$transaction(async (tx) => {
            await this.deleteEmployeeInTransaction(tx, id);
        });

        return { message: 'Employee deleted successfully' };
    }

    private parseEmployeeWorkbook(buffer: Buffer, mapping?: EmployeeImportMapping): { rows: EmployeeImportRow[]; issues: ImportIssue[] } {
        const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
        const sheetName = mapping
            ? mapping.sheetName
            : workbook.SheetNames.find((name) => this.normalizeKey(name) === 'employee master') ??
              workbook.SheetNames.find((name) => this.normalizeKey(name) === 'employee data') ??
              workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) throw new BadRequestException(mapping ? `Sheet "${mapping.sheetName}" was not found in the workbook` : 'Workbook does not contain a readable sheet');

        const matrix = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: null, raw: true });
        const headerIndex = mapping
            ? mapping.headerRow - 1
            : matrix.findIndex((row) =>
                  row.some((cell) => ['first name', 'employee full name'].includes(this.normalizeKey(cell))) &&
                  row.some((cell) => ['employee code', 'email address', 'company email', 'email id'].includes(this.normalizeKey(cell))),
              );
        if (headerIndex < 0 || headerIndex >= matrix.length) {
            throw new BadRequestException(mapping ? `Header row ${mapping.headerRow} is outside the sheet` : 'Could not find the employee header row in the workbook');
        }

        const headerMap = new Map<string, number>();
        matrix[headerIndex].forEach((cell, index) => {
            const key = this.normalizeKey(cell);
            if (key) headerMap.set(key, index);
        });

        // Resolve every field to a column index — from the user's explicit mapping when one was
        // sent, otherwise by guessing from the known header aliases.
        const columns: Partial<Record<ImportField, number>> = {};
        for (const field of Object.keys(IMPORT_FIELD_ALIASES) as ImportField[]) {
            if (mapping) {
                const index = mapping.columns[field];
                if (index !== undefined && index !== null) columns[field] = index;
            } else {
                for (const alias of IMPORT_FIELD_ALIASES[field]) {
                    const index = headerMap.get(this.normalizeKey(alias));
                    if (index !== undefined) { columns[field] = index; break; }
                }
            }
        }
        const serialIndex = headerMap.get('sr no') ?? headerMap.get('#');
        const nameMode = mapping?.nameMode ?? 'auto';
        if (nameMode === 'full' && columns.fullName === undefined) {
            throw new BadRequestException('Map the Full Name column, or switch to separate first and last name columns');
        }
        if (nameMode === 'separate' && (columns.firstName === undefined || columns.lastName === undefined)) {
            throw new BadRequestException('Map both the First Name and Last Name columns');
        }

        const issues: ImportIssue[] = [];
        const rows: EmployeeImportRow[] = [];

        for (let i = headerIndex + 1; i < matrix.length; i++) {
            const source = matrix[i];
            if (!source?.some((value) => !this.isBlank(value))) continue;
            const serial = this.normalizeKey(serialIndex !== undefined ? source[serialIndex] : null);
            if (serial === 'auto serial number for this employee row' || serial === 'example') continue;
            // Templates ship a sample row marked "EXAMPLE" in its first cell — never import it.
            if (this.normalizeKey(source.find((value) => !this.isBlank(value))) === 'example') continue;

            const cell = (field: ImportField) => (columns[field] === undefined ? null : source[columns[field]!]);
            const str = (field: ImportField) => this.cleanString(cell(field));

            const firstName = nameMode === 'full' ? undefined : str('firstName');
            const middleName = nameMode === 'full' ? undefined : str('middleName');
            const lastName = nameMode === 'full' ? undefined : str('lastName');
            const fullName = nameMode === 'separate' ? undefined : str('fullName');
            const companyEmail = this.cleanEmail(cell('email'));
            const personalEmail = this.cleanEmail(cell('personalEmail'));
            const phone = this.cleanPhone(cell('phone'));
            const employeeCode = str('employeeCode');
            const rowNumber = i + 1;

            // Template rows with no identifying data (e.g. a leftover formula fill-down in an
            // unused row) aren't real employees — skip them silently instead of reporting an issue.
            if (!firstName && !middleName && !lastName && !fullName && !companyEmail && !personalEmail && !phone && !employeeCode) {
                continue;
            }

            const names = nameMode === 'full'
                ? splitFullName(fullName, mapping?.nameSplit ?? 'first-rest')
                : this.resolveNames(firstName, middleName, lastName, fullName);
            const email = companyEmail || personalEmail || undefined;
            const roleName = this.toImportRoleName(str('role'));

            if (!names.firstName || !names.lastName) {
                issues.push({
                    row: rowNumber,
                    message: nameMode === 'full' && fullName
                        ? `Full name "${fullName}" has only one word, so it can't be split into first and last name`
                        : 'First name and last name are required',
                });
                continue;
            }

            rows.push({
                rowNumber,
                employeeCode,
                firstName: names.firstName,
                middleName: middleName ?? names.middleName,
                lastName: names.lastName,
                fullName,
                email,
                personalEmail,
                phone,
                department: str('department'),
                plantBranch: str('plantBranch'),
                section: str('section'),
                workStation: str('workStation'),
                jobTitle: str('jobTitle'),
                gender: str('gender'),
                dateOfBirth: this.toDate(cell('dateOfBirth')),
                nationalId: str('nationalId'),
                employmentStatus: str('employmentStatus'),
                employmentType: str('employmentType'),
                dateJoined: this.toDate(cell('dateJoined')),
                skillLevel: str('skillLevel'),
                trainingNeeded: this.toBoolean(cell('trainingNeeded')),
                jobDescription: str('jobDescription'),
                homeAddress: str('homeAddress'),
                roleName: roleName ?? undefined,
            });
        }

        return { rows, issues };
    }

    private async getOrCreateImportUser(
        tx: Prisma.TransactionClient,
        row: EmployeeImportRow,
        organizationId: string,
        defaultRoleId: number,
        resolvedRoleId: number | undefined,
        existingUser: any | null,
    ) {
        let user = existingUser;

        if (!user) {
            user = await tx.user.create({
                data: {
                    email: row.email,
                    phone: row.phone ?? `no-phone-${row.employeeCode ?? row.rowNumber}-${Date.now()}`,
                    name: `${row.firstName} ${row.lastName}`,
                },
            });
        }

        await tx.userOrganization.upsert({
            where: { userId_organizationId: { userId: user.id, organizationId } },
            update: resolvedRoleId ? { roleId: resolvedRoleId } : {},
            create: { userId: user.id, organizationId, roleId: resolvedRoleId ?? defaultRoleId },
        });

        return user;
    }

    private async getOrCreateDepartment(tx: Prisma.TransactionClient, organizationId: string, name: string, departmentMap: Map<string, string>) {
        const key = this.normalizeKey(name);
        const existing = departmentMap.get(key);
        if (existing) return existing;
        const department = await tx.department.create({ data: { name: name.trim(), organizationId } });
        departmentMap.set(key, department.id);
        return department.id;
    }

    private async deleteEmployeeInTransaction(
        tx: Prisma.TransactionClient,
        id: string,
        preloaded?: { id: string; userId: string | null; organizationId: string },
    ) {
        const employee = preloaded ?? await tx.employee.findUnique({ where: { id } });
        if (!employee) return;

        await tx.notification.deleteMany({ where: { employeeId: id } });
        await tx.steeringCommitteeMember.deleteMany({ where: { employeeId: id } });
        await tx.suggestionReview.deleteMany({ where: { reviewerId: id } });
        await tx.suggestionReview.deleteMany({ where: { suggestion: { employeeId: id } } });
        await tx.suggestion.deleteMany({ where: { employeeId: id } });
        await tx.suggestion.updateMany({ where: { hodId: id }, data: { hodId: null } });

        if (employee.userId) {
            await tx.userOrganization.deleteMany({
                where: { userId: employee.userId, organizationId: employee.organizationId },
            });
        }

        await tx.employee.delete({ where: { id } });

        if (employee.userId) {
            const remaining = await tx.userOrganization.count({ where: { userId: employee.userId } });
            if (remaining === 0) {
                await tx.refreshToken.deleteMany({ where: { userId: employee.userId } });
                await tx.calendarBlock.deleteMany({ where: { createdById: employee.userId } });
                await tx.visitRequest.deleteMany({ where: { createdById: employee.userId } });
                await tx.consultancyVisit.deleteMany({ where: { createdById: employee.userId } });
                await tx.user.delete({ where: { id: employee.userId } });
            }
        }
    }

    private findEmployeeImportMatch(
        row: EmployeeImportRow,
        employees: any[],
        matchedIds: Set<string>,
        allowMatched = false,
    ) {
        const candidates = employees.filter((employee) => allowMatched || !matchedIds.has(employee.id));
        return candidates.find((employee) => row.employeeCode && employee.employeeCode === row.employeeCode)
            ?? candidates.find((employee) => row.email && employee.email && this.normalizeEmail(employee.email) === this.normalizeEmail(row.email))
            ?? candidates.find((employee) => row.phone && this.normalizePhone(employee.phone) === this.normalizePhone(row.phone));
    }

    private importRowKey(row: EmployeeImportRow) {
        return row.employeeCode
            ? `code:${this.normalizeKey(row.employeeCode)}`
            : row.email
                ? `email:${this.normalizeEmail(row.email)}`
                : row.phone
                    ? `phone:${this.normalizePhone(row.phone)}`
                    : '';
    }

    private resolveNames(firstName?: string, middleName?: string, lastName?: string, fullName?: string) {
        if (firstName && lastName) return { firstName, lastName, middleName: undefined as string | undefined };
        const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
        if (!firstName && parts.length > 0) firstName = parts[0];
        if (!lastName && parts.length > 1) lastName = parts.slice(1).join(' ');
        if (!lastName && middleName) lastName = middleName;
        return { firstName: firstName ?? '', lastName: lastName ?? '', middleName: undefined as string | undefined };
    }

    // maps the workbook's "Role" / "Access Level" column to a system RoleName.
    // SUPER_ADMIN is intentionally never a target here — it can't be assigned via import.
    private toImportRoleName(value?: string): RoleName | null {
        const key = this.normalizeKey(value);
        if (!key) return null;
        const map: Record<string, RoleName> = {
            admin: RoleName.ADMIN,
            administrator: RoleName.ADMIN,
            'admin it': RoleName.ADMIN,
            'admin coordinator': RoleName.ADMIN,
            management: RoleName.MANAGEMENT,
            manager: RoleName.MANAGEMENT,
            hr: RoleName.HR,
            'human resources': RoleName.HR,
            hod: RoleName.HOD,
            'head of department': RoleName.HOD,
            employee: RoleName.EMPLOYEE,
        };
        return map[key] ?? null;
    }

    private cleanString(value: any): string | undefined {
        if (this.isBlank(value)) return undefined;
        const text = String(value).trim();
        if (EMPTY_VALUES.has(text.toLowerCase())) return undefined;
        return text;
    }

    private cleanEmail(value: any): string | undefined {
        const text = this.cleanString(value);
        if (!text) return undefined;
        const normalized = text.toLowerCase();
        if (!normalized.includes('@')) return undefined;
        return normalized;
    }

    private cleanPhone(value: any): string | undefined {
        const text = this.cleanString(value);
        if (!text) return undefined;
        const normalized = text.replace(/[^\d]/g, ''); // strip everything except digits (no +)
        return normalized || undefined;
    }

    private normalizeEmail(value: any) {
        return String(value ?? '').trim().toLowerCase();
    }

    private normalizePhone(value: any) {
        return String(value ?? '').replace(/[^\d]/g, '');
    }

    private normalizeKey(value: any) {
        return String(value ?? '')
            .replace(/★/g, '')
            .replace(/\s*\/\s*/g, ' ')
            .replace(/[\n\r]+/g, ' ')
            .replace(/\([^)]*\)/g, '')
            .replace(/[^a-zA-Z0-9]+/g, ' ')
            .trim()
            .toLowerCase();
    }

    private isBlank(value: any) {
        return value === null || value === undefined || String(value).trim() === '';
    }

    private toDate(value: any): Date | undefined {
        if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
        const text = this.cleanString(value);
        if (!text) return undefined;
        const parsed = new Date(text);
        return Number.isNaN(parsed.getTime()) ? undefined : parsed;
    }

    private toBoolean(value: any): boolean | undefined {
        const text = this.cleanString(value)?.toLowerCase();
        if (!text) return undefined;
        if (['yes', 'true', '1'].includes(text)) return true;
        if (['no', 'false', '0'].includes(text)) return false;
        return undefined;
    }

    private toGender(value?: string) {
        const key = this.normalizeKey(value);
        if (key === 'male') return 'MALE';
        if (key === 'female') return 'FEMALE';
        if (key) return 'OTHER';
        return null;
    }

    private toEmploymentStatus(value?: string) {
        const key = this.normalizeKey(value);
        const map: Record<string, string> = {
            active: 'ACTIVE',
            probation: 'PROBATION',
            resigned: 'RESIGNED',
            terminated: 'TERMINATED',
            retired: 'RETIRED',
            suspended: 'SUSPENDED',
            absconded: 'ABSCONDED',
            'contract ended': 'CONTRACT_ENDED',
        };
        return map[key] ?? 'ACTIVE';
    }

    private toEmploymentType(value?: string) {
        const key = this.normalizeKey(value);
        const map: Record<string, string> = {
            'full time': 'FULL_TIME',
            'part time': 'PART_TIME',
            contract: 'CONTRACT',
            intern: 'INTERN',
            internship: 'INTERN',
            casual: 'CASUAL',
        };
        return map[key] ?? null;
    }

    private toSkillLevel(value?: string) {
        const key = this.normalizeKey(value);
        if (key.includes('level 1')) return 'LEVEL_1';
        if (key.includes('level 2')) return 'LEVEL_2';
        if (key.includes('level 3')) return 'LEVEL_3';
        if (key.includes('level 4')) return 'LEVEL_4';
        return null;
    }
}
