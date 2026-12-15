import 'reflect-metadata';
import type { Prisma } from 'db';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '../../common/enum/role.enum';
import type { PrismaService } from '../../prisma/prisma.service';
import {
  ListIdentityCorrectionsDto,
  SubmitIdentityCorrectionDto,
} from './identity-correction.dto';
import { EmsIdentityCorrectionsService } from './identity-corrections.service';

const me = { organizationId: 'a', userId: 'u1', role: Role.EMPLOYEE };
const hr = { ...me, userId: 'u2', role: Role.HR };
const employee = {
  id: 'e1',
  firstName: 'Demo',
  lastName: 'Staff',
  middleName: null,
  employeeCode: 'D1',
  nationalId: 'original-1234',
  avatarUrl: null,
  identityStatutory: null,
};
const proof = '00000000-0000-4000-8000-000000000001';
const draft = { changes: { nationalId: 'new-5678' }, proofAssetId: proof };
const pending = {
  id: 'r1',
  employeeId: 'e1',
  employee,
  submittedBy: me.userId,
  status: 'PENDING',
  createdAt: new Date('2026-01-01T12:00:00.000Z'),
  acknowledgedAt: null,
  acknowledgementSeconds: null,
  acknowledgerName: null,
  fields: ['nationalId'],
  before: { nationalId: employee.nationalId },
  changes: draft.changes,
  proofAssetId: proof,
};

function fixture() {
  const tx = {
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ id: employee.id }]),
    employee: {
      findFirst: jest.fn().mockResolvedValue(employee),
      findFirstOrThrow: jest.fn().mockResolvedValue(employee),
      update: jest.fn(),
    },
    user: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ name: 'Demo HR' }),
    },
    fileAsset: {
      findFirst: jest
        .fn<Promise<unknown>, [Prisma.FileAssetFindFirstArgs]>()
        .mockResolvedValue({ id: proof }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    emsIdentityCorrection: {
      findFirst: jest.fn<
        Promise<unknown>,
        [Prisma.EmsIdentityCorrectionFindFirstArgs]
      >(),
      create: jest
        .fn<Promise<unknown>, [Prisma.EmsIdentityCorrectionCreateArgs]>()
        .mockResolvedValue(pending),
      updateMany: jest
        .fn<Promise<unknown>, [Prisma.EmsIdentityCorrectionUpdateManyArgs]>()
        .mockResolvedValue({ count: 1 }),
      findFirstOrThrow: jest.fn().mockResolvedValue(pending),
      count: jest
        .fn<Promise<unknown>, [Prisma.EmsIdentityCorrectionCountArgs]>()
        .mockResolvedValue(0),
      findMany: jest.fn<
        Promise<unknown>,
        [Prisma.EmsIdentityCorrectionFindManyArgs]
      >(),
    },
  };
  const db = {
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
  };
  return {
    tx,
    service: new EmsIdentityCorrectionsService(db as unknown as PrismaService),
  };
}

describe('EMS identity corrections', () => {
  it('keeps an applicability request pending until HR approves the flag alone', async () => {
    const { service, tx } = fixture();
    const changes = { passportRequired: false };
    const request = { ...pending, fields: ['passportRequired'], before: { passportRequired: null }, changes };
    await service.submit(me, { changes, proofAssetId: proof });
    expect(tx.emsIdentityCorrection.create.mock.calls[0][0].data).toMatchObject({
      fields: request.fields, before: request.before, changes,
    });
    expect(tx.employee.update).not.toHaveBeenCalled();
    tx.emsIdentityCorrection.findFirst.mockResolvedValue(request);
    await service.review(hr, request.id, { decision: 'APPROVE' });
    expect(tx.employee.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { identityStatutory: { upsert: { create: changes, update: changes } } },
    }));
  });

  it('rechecks an earlier correction if HR has since excluded the document', async () => {
    const { service, tx } = fixture();
    tx.emsIdentityCorrection.findFirst.mockResolvedValue({
      ...pending, fields: ['passportNumber'], before: { passportNumber: null }, changes: { passportNumber: 'P456' },
    });
    tx.employee.findFirstOrThrow.mockResolvedValue({
      ...employee, identityStatutory: { passportRequired: false },
    });
    await expect(service.review(hr, pending.id, { decision: 'APPROVE' })).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.employee.update).not.toHaveBeenCalled();
  });

  it.each([
    { changes: [], proofAssetId: proof },
    { changes: { drivingLicenceRequired: 'yes' }, proofAssetId: proof },
    { changes: { passportExpiryDate: '2025-02-30' }, proofAssetId: proof },
    { changes: draft.changes },
    { ...draft, changeReason: 123 },
    { ...draft, changeReason: 'x'.repeat(501) },
  ])('validates nested form inputs and proof before submission', (body) => {
    expect(
      validateSync(plainToInstance(SubmitIdentityCorrectionDto, body)).length,
    ).toBeGreaterThan(0);
  });

  it('submits an employee-owned private proof and changed fields without altering the live profile', async () => {
    const { tx, service } = fixture();
    await service.submit(me, {
      ...draft,
      changes: { nationalId: '  new-5678  ', taxPinNumber: null },
      changeReason: '  My ID was renewed.  ',
    });
    expect(tx.fileAsset.findFirst.mock.calls[0][0].where).toMatchObject({
      id: proof,
      organizationId: me.organizationId,
      uploadedBy: me.userId,
      status: 'READY',
      folder: 'ems-identity-proof',
    });
    expect(tx.emsIdentityCorrection.create.mock.calls[0][0].data).toMatchObject(
      {
        before: { nationalId: employee.nationalId },
        changes: { ...draft.changes, changeReason: 'My ID was renewed.' },
        fields: ['nationalId'],
        submittedBy: me.userId,
        createdAt: expect.any(Date),
        employeeId: employee.id,
      },
    );
    expect(tx.employee.update).not.toHaveBeenCalled();
  });

  it.each([undefined, '  '])(
    'accepts corrections without an employee explanation (%p)',
    async (changeReason) => {
      const { tx, service } = fixture();
      await service.submit(me, { ...draft, changeReason });
      expect(
        tx.emsIdentityCorrection.create.mock.calls[0][0].data.changes,
      ).toEqual(draft.changes);
    },
  );

  it('rejects a missing proof, a no-change request, and pending overlap', async () => {
    const { tx, service } = fixture();
    tx.fileAsset.findFirst.mockResolvedValueOnce(null);
    await expect(service.submit(me, draft)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.submit(me, {
        ...draft,
        changes: { nationalId: employee.nationalId },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    tx.emsIdentityCorrection.findFirst.mockResolvedValueOnce(pending);
    await expect(service.submit(me, draft)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.emsIdentityCorrection.create).not.toHaveBeenCalled();
  });

  it('lists only employee-owned requests for a self view and restricts the tenant queue to HR', async () => {
    const { tx, service } = fixture();
    const query = new ListIdentityCorrectionsDto();
    await expect(
      Promise.resolve().then(() => service.list(me, query, false)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await service.list(me, query, true);
    expect(tx.emsIdentityCorrection.count.mock.calls[0][0].where).toMatchObject(
      {
        organizationId: 'a',
        employee: { organizationId: 'a', userId: 'u1' },
      },
    );
    tx.emsIdentityCorrection.count.mockResolvedValueOnce(1);
    tx.emsIdentityCorrection.findMany.mockResolvedValueOnce([pending]);
    await service.list(hr, { ...query, status: 'PENDING' }, false);
    expect(
      tx.emsIdentityCorrection.findMany.mock.calls[0][0].select,
    ).not.toHaveProperty('changes');
    expect(tx.emsIdentityCorrection.count.mock.calls[1][0].where).toMatchObject(
      { organizationId: 'a', status: 'PENDING' },
    );
  });

  it('masks old/new identifiers and scopes details to the tenant and self or HR', async () => {
    const { tx, service } = fixture();
    const changeReason = 'I received a replacement ID.';
    tx.emsIdentityCorrection.findFirst.mockResolvedValue({
      ...pending,
      changes: { ...draft.changes, changeReason },
    });
    const result = await service.detail(me, pending.id, false);
    expect(result.changeReason).toBe(changeReason);
    expect(result.changes).not.toHaveProperty('changeReason');
    expect(JSON.stringify(result)).not.toContain('original-1234');
    expect(JSON.stringify(result)).not.toContain('new-5678');
    expect(result.canReview).toBe(false);
    expect(result.canAcknowledge).toBe(false);
    expect(
      tx.emsIdentityCorrection.findFirst.mock.calls[0][0].where?.employee,
    ).toEqual({ organizationId: 'a', userId: 'u1' });
    expect(await service.detail(hr, pending.id, true)).toMatchObject({
      changes: draft.changes,
      changeReason,
      canReview: true,
      canAcknowledge: true,
    });
    expect(tx.emsIdentityCorrection.updateMany).not.toHaveBeenCalled();
    tx.emsIdentityCorrection.findFirst.mockResolvedValueOnce(pending);
    expect((await service.detail(hr, pending.id, false)).changeReason).toBeNull();
    tx.emsIdentityCorrection.findFirst.mockResolvedValueOnce(null);
    await expect(service.detail(me, 'other', true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it.each([0, 68_999, 90_000_500])('records the first HR receipt after %i ms without deciding the request', async (elapsed) => {
    const { tx, service } = fixture();
    const at = new Date(pending.createdAt.getTime() + elapsed);
    const first = {
      acknowledgedAt: at, acknowledgerName: 'Demo HR',
      acknowledgementSeconds: Math.floor(elapsed / 1000),
    };
    tx.emsIdentityCorrection.findFirst.mockResolvedValue(pending);
    tx.emsIdentityCorrection.findFirstOrThrow.mockResolvedValue({ ...pending, ...first });
    jest.useFakeTimers({ now: at.getTime() });
    try {
      await expect(service.acknowledge(hr, pending.id)).resolves.toMatchObject({ ...first, status: 'PENDING' });
      expect(tx.emsIdentityCorrection.findFirst.mock.calls[0][0].where).toMatchObject({
        id: pending.id, organizationId: hr.organizationId, employee: { organizationId: hr.organizationId },
      });
      expect(tx.emsIdentityCorrection.updateMany).toHaveBeenCalledWith({
        where: { id: pending.id, organizationId: hr.organizationId, status: 'PENDING', acknowledgedAt: null },
        data: { ...first, acknowledgedBy: hr.userId },
      });
      tx.emsIdentityCorrection.findFirst.mockResolvedValue({ ...pending, ...first });
      jest.advanceTimersByTime(10_000);
      const anotherHr = { ...hr, userId: 'u3' };
      await expect(service.acknowledge(anotherHr, pending.id)).resolves.toMatchObject(first);
      await expect(service.detail(anotherHr, pending.id, false)).resolves.toMatchObject({
        ...first, canAcknowledge: false, canReview: true,
      });
      await expect(service.detail(me, pending.id, false)).resolves.toMatchObject({
        ...first, canAcknowledge: false, canReview: false,
      });
      expect(tx.emsIdentityCorrection.updateMany).toHaveBeenCalledTimes(1);
      expect(tx.employee.update).not.toHaveBeenCalled();
      await service.review(anotherHr, pending.id, { decision: 'APPROVE' });
      expect(tx.emsIdentityCorrection.updateMany).toHaveBeenCalledTimes(2);
      expect(tx.emsIdentityCorrection.updateMany.mock.calls[1][0].data).not.toHaveProperty('acknowledgedAt');
    } finally {
      jest.useRealTimers();
    }
  });

  it('returns the first receiver when another HR user wins the acknowledgement race', async () => {
    const { tx, service } = fixture();
    tx.emsIdentityCorrection.findFirst.mockResolvedValue(pending);
    tx.emsIdentityCorrection.updateMany.mockResolvedValue({ count: 0 });
    tx.emsIdentityCorrection.findFirstOrThrow.mockResolvedValue({
      ...pending, acknowledgedAt: new Date('2026-01-01T12:00:45Z'),
      acknowledgerName: 'First HR', acknowledgementSeconds: 45,
    });
    await expect(service.acknowledge(hr, pending.id)).resolves.toMatchObject({
      acknowledgerName: 'First HR', acknowledgementSeconds: 45,
    });
    expect(tx.emsIdentityCorrection.updateMany).toHaveBeenCalledTimes(1);
  });

  it('blocks employees, self acknowledgement, out-of-scope requests and closed requests', async () => {
    const { tx, service } = fixture();
    expect(() => service.acknowledge(me, pending.id)).toThrow(ForbiddenException);
    tx.emsIdentityCorrection.findFirst.mockResolvedValueOnce(pending);
    await expect(service.acknowledge({ ...me, role: Role.HR }, pending.id)).rejects.toBeInstanceOf(ForbiddenException);
    tx.emsIdentityCorrection.findFirst.mockResolvedValueOnce(null);
    await expect(service.acknowledge(hr, 'other')).rejects.toBeInstanceOf(NotFoundException);
    for (const status of ['APPROVED', 'RETURNED']) {
      tx.emsIdentityCorrection.findFirst.mockResolvedValueOnce({ ...pending, status });
      await expect(service.acknowledge(hr, pending.id)).rejects.toBeInstanceOf(ConflictException);
    }
    expect(tx.emsIdentityCorrection.updateMany).not.toHaveBeenCalled();
  });

  it('requires a separate HR reviewer and a reason for returns', async () => {
    const { tx, service } = fixture();
    tx.emsIdentityCorrection.findFirst.mockResolvedValue(pending);
    await expect(
      Promise.resolve().then(() =>
        service.review(me, pending.id, { decision: 'APPROVE' }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.review({ ...me, role: Role.HR }, pending.id, {
        decision: 'APPROVE',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      Promise.resolve().then(() =>
        service.review(hr, pending.id, { decision: 'RETURN', reason: ' ' }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await service.review(hr, pending.id, {
      decision: 'RETURN',
      reason: ' Please attach a clearer scan. ',
    });
    expect(tx.emsIdentityCorrection.updateMany.mock.calls[0][0]).toMatchObject({
      where: { status: 'PENDING' },
      data: {
        status: 'RETURNED',
        reason: 'Please attach a clearer scan.',
        reviewedBy: 'u2',
      },
    });
    expect(tx.employee.update).not.toHaveBeenCalled();
    expect(
      tx.emsIdentityCorrection.updateMany.mock.calls[0][0].data,
    ).not.toHaveProperty('changes');
    expect(tx.emsIdentityCorrection.updateMany.mock.calls[1][0]).toMatchObject({
      where: { id: pending.id, organizationId: hr.organizationId, acknowledgedAt: null },
      data: {
        acknowledgedAt: tx.emsIdentityCorrection.updateMany.mock.calls[0][0].data.reviewedAt,
        acknowledgedBy: hr.userId,
      },
    });
  });

  it('applies only approved changes and detects pre-existing decisions and stale data', async () => {
    const { tx, service } = fixture();
    tx.emsIdentityCorrection.findFirst.mockResolvedValue({
      ...pending,
      changes: { ...draft.changes, changeReason: 'I received a replacement ID.' },
    });
    tx.emsIdentityCorrection.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.review(hr, 'r1', { decision: 'APPROVE' }),
    ).rejects.toBeInstanceOf(ConflictException);
    tx.employee.findFirstOrThrow.mockResolvedValueOnce({
      ...employee,
      nationalId: 'more-recent-value',
    });
    await expect(
      service.review(hr, 'r1', { decision: 'APPROVE' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.employee.update).not.toHaveBeenCalled();
    await service.review(hr, 'r1', { decision: 'APPROVE' });
    expect(tx.employee.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'e1', organizationId: 'a' },
        data: draft.changes,
      }),
    );
  });
});
