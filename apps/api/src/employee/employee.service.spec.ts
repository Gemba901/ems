import 'reflect-metadata';
import { EmployeeService } from './employee.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { ForbiddenException } from '@nestjs/common';
import { Prisma } from 'db';
import { EmailService } from '../notifications/channels/email.service';

// These tests inspect the database boundary as well as rejection behavior.
describe('Employee company isolation', () => {
  const employee = {
    id: 'employee-one',
    userId: 'user-one',
    organizationId: 'org-one',
  };
  let db: any;
  let auth: any;
  let service: EmployeeService;
  beforeEach(() => {
    db = {
      employee: {
        findFirst: jest.fn().mockResolvedValue(employee),
        findMany: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
      department: { findFirst: jest.fn().mockResolvedValue(null) },
      user: {
        update: jest.fn(),
        findUnique: jest
          .fn()
          .mockResolvedValue({ email: 'old@example.com', name: 'Aamir' }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      userOrganization: { count: jest.fn().mockResolvedValue(2) },
      $transaction: jest.fn(),
    };
    auth = { generateTempPassword: jest.fn() };
    service = new EmployeeService(db as PrismaService, auth as AuthService);
  });

  it('scopes record lookup and excludes password hashes and other memberships', async () => {
    await service.getEmployeeById(employee.id, employee.organizationId);
    expect(db.employee.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: employee.id, organizationId: employee.organizationId },
        include: expect.objectContaining({
          user: {
            omit: { password: true },
            include: {
              organizations: {
                where: { organizationId: employee.organizationId },
                include: { role: true },
              },
            },
          },
        }),
      }),
    );
  });

  it('rejects unknown or foreign employee IDs before mutation', async () => {
    db.employee.findFirst.mockResolvedValue(null);
    await expect(
      service.getEmployeeById('foreign', 'org-one'),
    ).rejects.toThrow();
    await expect(
      service.updateEmployee('foreign', { firstName: 'New' }, 'org-one'),
    ).rejects.toThrow();
    await expect(
      service.deleteEmployee('foreign', 'org-one'),
    ).rejects.toThrow();
    await expect(
      service.updateAvatar('foreign', 'url', 'org-one', 'user-one', 'ADMIN'),
    ).rejects.toThrow();
    expect(db.employee.update).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
    for (const [args] of db.employee.findFirst.mock.calls)
      expect(args.where.organizationId).toBe('org-one');
  });

  it('rejects assigning an employee to a foreign department', async () => {
    await expect(
      service.updateEmployee(
        employee.id,
        { departmentId: 'foreign' },
        'org-one',
      ),
    ).rejects.toThrow();
    expect(db.department.findFirst).toHaveBeenCalledWith({
      where: { id: 'foreign', organizationId: 'org-one' },
      select: { id: true },
    });
    expect(db.employee.update).not.toHaveBeenCalled();
  });

  it('updates company contact data without overwriting the shared login identity', async () => {
    await service.updateEmployee(
      employee.id,
      { email: 'new@example.com' },
      'org-one',
    );
    expect(db.employee.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: employee.id, organizationId: 'org-one' },
      }),
    );
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('tells HR when a shared account keeps its sign-in email', async () => {
    const result = await service.updateEmployee(
      employee.id,
      { email: 'new@example.com' },
      'org-one',
    );
    expect(result.signInEmail).toEqual({
      changed: false,
      notice: expect.stringContaining('another company'),
    });
  });

  it('does not let a company administrator reset a shared account', async () => {
    await expect(
      service.resetEmployeePassword(employee.id, 'org-one'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(auth.generateTempPassword).not.toHaveBeenCalled();
  });

  it('does not let an employee change a colleague avatar', async () => {
    await expect(
      service.updateAvatar(
        employee.id,
        'url',
        'org-one',
        'another-user',
        'EMPLOYEE',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.employee.update).not.toHaveBeenCalled();
  });

  it('scopes department list and count to the company', async () => {
    await service.getEmployeesByDepartment('dept-one', 'org-one');
    await service.countEmployeesByDepartment('dept-one', 'org-one');
    expect(db.employee.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { departmentId: 'dept-one', organizationId: 'org-one' },
      }),
    );
    expect(db.employee.count).toHaveBeenCalledWith({
      where: { departmentId: 'dept-one', organizationId: 'org-one' },
    });
  });
});

describe('Employee sign-in email sync', () => {
  const employee = {
    id: 'employee-one',
    userId: 'user-one',
    organizationId: 'org-one',
  };
  let db: any;
  let email: { send: jest.Mock };
  let service: EmployeeService;
  beforeEach(() => {
    db = {
      employee: {
        findFirst: jest.fn().mockResolvedValue(employee),
        update: jest.fn().mockResolvedValue({ id: employee.id }),
      },
      department: { findFirst: jest.fn() },
      user: {
        update: jest.fn(),
        findUnique: jest
          .fn()
          .mockResolvedValue({ email: 'old@example.com', name: 'Aamir' }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      userOrganization: { count: jest.fn().mockResolvedValue(1) },
    };
    email = { send: jest.fn().mockResolvedValue(undefined) };
    service = new EmployeeService(
      db as PrismaService,
      {} as AuthService,
      undefined,
      email as unknown as EmailService,
    );
  });

  it('copies a new email to an account that only this company uses, and tells the old address', async () => {
    const result = await service.updateEmployee(
      employee.id,
      { email: ' New@Example.com ' },
      'org-one',
    );
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: 'user-one' },
      data: { email: 'new@example.com' },
    });
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'old@example.com' }),
    );
    expect(result.signInEmail).toEqual({ changed: true });
  });

  it('keeps the sign-in email when another account already uses the address', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'someone-else' });
    const result = await service.updateEmployee(
      employee.id,
      { email: 'taken@example.com' },
      'org-one',
    );
    expect(db.user.update).not.toHaveBeenCalled();
    expect(email.send).not.toHaveBeenCalled();
    expect(result.signInEmail).toEqual({
      changed: false,
      notice: expect.stringContaining('Another account'),
    });
  });

  it('treats a unique-email clash during the update the same way', async () => {
    db.user.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    const result = await service.updateEmployee(
      employee.id,
      { email: 'race@example.com' },
      'org-one',
    );
    expect(email.send).not.toHaveBeenCalled();
    expect(result.signInEmail).toEqual({
      changed: false,
      notice: expect.stringContaining('Another account'),
    });
  });

  it('does nothing when the email is unchanged, missing or there is no login yet', async () => {
    await service.updateEmployee(
      employee.id,
      { email: 'OLD@example.com' },
      'org-one',
    );
    await service.updateEmployee(
      employee.id,
      { firstName: 'Only name' },
      'org-one',
    );
    db.employee.findFirst.mockResolvedValue({ ...employee, userId: null });
    const result = await service.updateEmployee(
      employee.id,
      { email: 'new@example.com' },
      'org-one',
    );
    expect(db.user.update).not.toHaveBeenCalled();
    expect(email.send).not.toHaveBeenCalled();
    expect(result).toEqual({ id: employee.id });
  });
});
