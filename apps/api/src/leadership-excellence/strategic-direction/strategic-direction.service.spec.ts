// expect.objectContaining() is typed as any, which this rule flags in every matcher.
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { AccessTokenPayload } from 'src/auth/access-token-payload';
import { ROLES_KEY } from 'src/auth/decorators/roles.decorator';
import { Role } from 'src/common/enum/role.enum';
import { Prisma } from 'db';
import { PrismaService } from 'src/prisma/prisma.service';
import { SaveDraftDto } from './dto/strategic-direction.dto';
import { StrategicDirectionController } from './strategic-direction.controller';
import { StrategicDirectionService } from './strategic-direction.service';

const USER = {
  userId: 'user-1',
  organizationId: 'org-1',
  roleLevel: Role.ADMIN,
} as AccessTokenPayload;

const COMPLETE = {
  id: 'dir-1',
  organizationId: 'org-1',
  status: 'DRAFT',
  company: 'Gemba',
  business: 'Manufacturing',
  purpose: 'Purpose',
  vision: 'Vision',
  visionWhy: 'Why vision',
  mission: 'Mission',
  missionWhy: 'Why mission',
  // jsonb returns keys shortest-first, so stored values come back as id, why, name.
  values: [{ id: 'v-1', why: 'We own outcomes', name: 'Ownership' }],
  currentVersion: null,
  updatedAt: new Date('2026-11-07T10:00:00.000Z'),
};

// The updatedAt of the copy a reviewer has on screen.
const TS_SEEN = COMPLETE.updatedAt.toISOString();
// When the submission under review was sent; it names that submission's sign-offs.
const SUBMITTED_AT = new Date('2026-11-07T09:30:00.000Z');

const ACTOR = { id: 'emp-1', firstName: 'Amina', lastName: 'Otieno' };

const SNAPSHOT = {
  company: 'Gemba',
  business: 'Manufacturing',
  purpose: 'Purpose',
  vision: 'Old vision',
  visionWhy: 'Why vision',
  mission: 'Mission',
  missionWhy: 'Why mission',
  values: [{ id: 'v-1', why: 'We own outcomes', name: 'Ownership' }],
};

function setup(
  draft: unknown = null,
  actor: unknown = ACTOR,
  published: unknown = null,
) {
  let written: object | null = null;
  const prisma = {
    employee: {
      findFirst: jest.fn().mockResolvedValue(actor),
      findUnique: jest.fn().mockResolvedValue(actor),
      findMany: jest.fn().mockResolvedValue([]),
    },
    // By default the user is a chosen approver and someone else can review.
    lexStrategicDirectionApprover: {
      findUnique: jest.fn().mockResolvedValue({ id: 'a-1' }),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(1),
      deleteMany: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({}),
    },
    lexStrategicDirection: {
      findUnique: jest.fn().mockResolvedValue(draft),
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: 'dir-1', ...data }),
        ),
      // Like Postgres: writes only while updatedAt still matches the WHERE.
      updateMany: jest.fn().mockImplementation(({ where, data }) => {
        const row = (written ?? draft) as { updatedAt: Date } | null;
        if (!row || row.updatedAt.getTime() !== where.updatedAt.getTime())
          return Promise.resolve({ count: 0 });
        written = { ...row, ...data, updatedAt: new Date() };
        return Promise.resolve({ count: 1 });
      }),
      findUniqueOrThrow: jest
        .fn()
        .mockImplementation(() => Promise.resolve(written)),
    },
    lexStrategicDirectionVersion: {
      findUnique: jest.fn().mockResolvedValue(published),
      create: jest.fn().mockResolvedValue({}),
    },
    lexStrategicDirectionEvent: { create: jest.fn().mockResolvedValue({}) },
    lexStrategicDirectionSignOff: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  const service = new StrategicDirectionService(
    prisma as unknown as PrismaService,
  );
  return { prisma, service };
}

describe('StrategicDirectionService', () => {
  describe('getDraft', () => {
    it('returns an empty draft without creating a row', async () => {
      const { prisma, service } = setup();
      await expect(service.getDraft('org-1')).resolves.toMatchObject({
        id: null,
        status: 'DRAFT',
        values: [],
        pillarWeights: {
          LEX: 10,
          PEX: 20,
          OPX: 30,
          CMX: 20,
          SGEX: 10,
          FPEX: 10,
        },
      });
      expect(prisma.lexStrategicDirection.create).not.toHaveBeenCalled();
    });
  });

  describe('saveDraft', () => {
    it('creates the row and logs only the fields that changed', async () => {
      const { prisma, service } = setup();
      await service.saveDraft(USER, { company: '  Gemba  ' });

      expect(prisma.lexStrategicDirection.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          organizationId: 'org-1',
          company: 'Gemba',
        }),
      });
      expect(prisma.lexStrategicDirectionEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'DRAFT_SAVED',
          actorId: 'emp-1',
          changes: { company: { from: null, to: 'Gemba' } },
        }),
      });
    });

    it('writes nothing when the same text is saved again', async () => {
      const { prisma, service } = setup(COMPLETE);
      await service.saveDraft(USER, { company: 'Gemba' });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('treats unchanged values as unchanged despite jsonb key order', async () => {
      const { prisma, service } = setup(COMPLETE);
      await service.saveDraft(USER, {
        values: [{ id: 'v-1', name: 'Ownership', why: 'We own outcomes' }],
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('clears a field sent as null instead of crashing', async () => {
      const { prisma, service } = setup(COMPLETE);
      await service.saveDraft(USER, { vision: null as unknown as string });
      expect(prisma.lexStrategicDirection.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ vision: null }),
        }),
      );
    });

    it('stamps only the sections that changed', async () => {
      const earlier = {
        at: '2026-11-01T00:00:00.000Z',
        byId: 'x',
        byName: 'X',
      };
      const { prisma, service } = setup({
        ...COMPLETE,
        sectionMeta: { mission: earlier },
      });
      await service.saveDraft(USER, { visionWhy: 'New reason' });

      const [[{ data: update }]] = prisma.lexStrategicDirection.updateMany.mock
        .calls as [[{ data: { sectionMeta: Record<string, unknown> } }]];
      expect(update.sectionMeta).toEqual({
        mission: earlier,
        vision: expect.objectContaining({
          byId: 'emp-1',
          byName: 'Amina Otieno',
        }),
      });
    });

    it('saves changed pillar weights and stamps the pillars section', async () => {
      const { prisma, service } = setup(COMPLETE);
      const weights = {
        LEX: 15,
        PEX: 15,
        OPX: 30,
        CMX: 20,
        SGEX: 10,
        FPEX: 10,
      };
      await service.saveDraft(USER, { pillarWeights: weights });

      const [[{ data: update }]] = prisma.lexStrategicDirection.updateMany.mock
        .calls as [[{ data: { pillarWeights: unknown; sectionMeta: object } }]];
      expect(update.pillarWeights).toEqual(weights);
      expect(Object.keys(update.sectionMeta)).toEqual(['pillars']);
    });

    it('treats the default weights as unchanged on an older row', async () => {
      const { prisma, service } = setup(COMPLETE);
      await service.saveDraft(USER, {
        pillarWeights: {
          LEX: 10,
          PEX: 20,
          OPX: 30,
          CMX: 20,
          SGEX: 10,
          FPEX: 10,
        },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('gives new values an id and rejects duplicate ids', async () => {
      const { prisma, service } = setup(COMPLETE);
      await service.saveDraft(USER, {
        values: [{ name: 'Safety', why: 'Everyone home' }],
      });
      const [[{ data: update }]] = prisma.lexStrategicDirection.updateMany.mock
        .calls as [[{ data: { values: { id: string }[] } }]];
      expect(typeof update.values[0].id).toBe('string');

      await expect(
        service.saveDraft(USER, {
          values: [
            { id: 'v-1', name: 'A', why: 'a' },
            { id: 'v-1', name: 'B', why: 'b' },
          ],
        }),
      ).rejects.toMatchObject({ status: 400 });
    });

    it.each(['IN_REVIEW', 'APPROVED'])(
      'refuses edits while %s',
      async (status) => {
        const { service } = setup({ ...COMPLETE, status });
        await expect(
          service.saveDraft(USER, { company: 'X' }),
        ).rejects.toMatchObject({ status: 409 });
      },
    );

    it('refuses a save made on an older copy', async () => {
      const { prisma, service } = setup(COMPLETE);
      await expect(
        service.saveDraft(USER, {
          company: 'Other',
          expectedUpdatedAt: '2026-11-07T09:00:00.000Z',
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('saves when the loaded copy is current', async () => {
      const { prisma, service } = setup(COMPLETE);
      await service.saveDraft(USER, {
        company: 'Other',
        expectedUpdatedAt: COMPLETE.updatedAt.toISOString(),
      });
      expect(prisma.lexStrategicDirection.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'dir-1', updatedAt: COMPLETE.updatedAt },
        }),
      );
    });

    it('lets only one of two concurrent saves on the same copy through', async () => {
      const { prisma, service } = setup(COMPLETE);
      const expectedUpdatedAt = COMPLETE.updatedAt.toISOString();
      // Both requests read the row before either writes.
      const [first, second] = await Promise.allSettled([
        service.saveDraft(USER, { company: 'First', expectedUpdatedAt }),
        service.saveDraft(USER, { company: 'Second', expectedUpdatedAt }),
      ]);
      expect(first.status).toBe('fulfilled');
      expect(second).toMatchObject({
        status: 'rejected',
        reason: { status: 409 },
      });
      expect(prisma.lexStrategicDirectionEvent.create).toHaveBeenCalledTimes(1);
    });

    it('guards on the copy it read when the client sends no timestamp', async () => {
      const { prisma, service } = setup(COMPLETE);
      await service.saveDraft(USER, { company: 'Other' });
      expect(prisma.lexStrategicDirection.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'dir-1', updatedAt: COMPLETE.updatedAt },
        }),
      );
    });

    it('turns a second concurrent first save into a 409', async () => {
      const { prisma, service } = setup();
      prisma.lexStrategicDirection.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      await expect(
        service.saveDraft(USER, { company: 'Gemba' }),
      ).rejects.toMatchObject({ status: 409 });
    });

    it('logs a null actor when the user has no employee row', async () => {
      const { prisma, service } = setup(null, null);
      await service.saveDraft(USER, { company: 'Gemba' });
      expect(prisma.lexStrategicDirectionEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ actorId: null }),
      });
    });
  });

  describe('submit', () => {
    it('requires a saved draft', async () => {
      const { service } = setup();
      await expect(service.submit(USER)).rejects.toMatchObject({
        status: 400,
      });
    });

    it('lists every missing field with its label', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        vision: '   ',
        missionWhy: null,
        values: [{ id: 'v-1', name: 'Ownership', why: '' }],
      });
      const error = await service.submit(USER).catch((e: unknown) => e);

      expect(error).toMatchObject({ status: 400 });
      expect(
        (error as { getResponse(): { problems: unknown } }).getResponse()
          .problems,
      ).toEqual([
        { field: 'vision', label: 'Vision statement' },
        { field: 'missionWhy', label: 'Why this mission?' },
        { field: 'v-1-why', label: 'Value 1 explanation' },
      ]);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses text saved under the older, longer limits', async () => {
      const { service } = setup({
        ...COMPLETE,
        vision: 'x'.repeat(201),
        values: [{ id: 'v-1', name: 'Ownership', why: 'x'.repeat(251) }],
      });
      const error = await service.submit(USER).catch((e: unknown) => e);
      expect(
        (error as { getResponse(): { problems: unknown } }).getResponse()
          .problems,
      ).toEqual([
        {
          field: 'vision',
          label: 'Vision statement: keep it to 200 characters',
        },
        {
          field: 'v-1-why',
          label: 'Value 1 explanation: keep it to 250 characters',
        },
      ]);
    });

    it('refuses more than eight core values', async () => {
      const values = Array.from({ length: 9 }, (_, i) => ({
        id: `v-${i}`,
        name: 'Value',
        why: 'Why',
      }));
      const { service } = setup({ ...COMPLETE, values });
      const error = await service.submit(USER).catch((e: unknown) => e);
      expect(
        (error as { getResponse(): { problems: unknown } }).getResponse()
          .problems,
      ).toEqual([{ field: 'values', label: 'No more than 8 core values' }]);
    });

    it('requires the pillar weights to total 100%', async () => {
      const { service } = setup({
        ...COMPLETE,
        pillarWeights: {
          LEX: 10,
          PEX: 20,
          OPX: 40,
          CMX: 20,
          SGEX: 10,
          FPEX: 10,
        },
      });
      const error = await service.submit(USER).catch((e: unknown) => e);
      expect(
        (error as { getResponse(): { problems: unknown } }).getResponse()
          .problems,
      ).toEqual([
        {
          field: 'pillarWeights',
          label: 'Pillar weights must add up to 100% (now 110%)',
        },
      ]);
    });

    it('requires at least one core value', async () => {
      const { service } = setup({ ...COMPLETE, values: [] });
      const error = await service.submit(USER).catch((e: unknown) => e);
      expect(
        (error as { getResponse(): { problems: unknown } }).getResponse()
          .problems,
      ).toEqual([{ field: 'values', label: 'At least one core value' }]);
    });

    it('moves a complete draft to IN_REVIEW and logs SUBMITTED', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        returnReason: 'Fix vision',
      });
      const saved = await service.submit(USER);

      expect(saved).toMatchObject({
        status: 'IN_REVIEW',
        submittedById: 'emp-1',
        returnReason: null,
      });
      expect(prisma.lexStrategicDirectionEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'SUBMITTED',
          directionId: 'dir-1',
          version: null,
        }),
      });
    });

    it("records the submitter's approval when they are an approver", async () => {
      const { prisma, service } = setup(COMPLETE);
      const saved = (await service.submit(USER)) as { submittedAt: Date };
      expect(prisma.lexStrategicDirectionSignOff.create).toHaveBeenCalledWith({
        data: {
          directionId: 'dir-1',
          organizationId: 'org-1',
          employeeId: 'emp-1',
          submittedAt: saved.submittedAt,
        },
      });
    });

    it('records no approval for a submitter who is not an approver', async () => {
      const { prisma, service } = setup(COMPLETE);
      prisma.lexStrategicDirectionApprover.findUnique.mockResolvedValue(null);
      await service.submit(USER);
      expect(prisma.lexStrategicDirectionSignOff.create).not.toHaveBeenCalled();
    });

    it('needs an approver other than the submitter', async () => {
      const { prisma, service } = setup(COMPLETE);
      prisma.lexStrategicDirectionApprover.count.mockResolvedValue(0);
      await expect(service.submit(USER)).rejects.toMatchObject({
        status: 400,
      });
      expect(prisma.lexStrategicDirectionApprover.count).toHaveBeenCalledWith({
        where: { organizationId: 'org-1', employeeId: { not: 'emp-1' } },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses to submit twice', async () => {
      const { service } = setup({ ...COMPLETE, status: 'IN_REVIEW' });
      await expect(service.submit(USER)).rejects.toMatchObject({
        status: 409,
      });
    });
  });

  describe('getDraft', () => {
    it('adds the submitter name and the live approved version', async () => {
      const { service } = setup(
        { ...COMPLETE, currentVersion: 2, submittedBy: ACTOR },
        ACTOR,
        { version: 2, approvedAt: new Date('2026-11-01'), approvedBy: ACTOR },
      );
      const draft = await service.getDraft('org-1');
      expect(draft).toMatchObject({
        submittedByName: 'Amina Otieno',
        approved: {
          version: 2,
          approvedByName: 'Amina Otieno',
          approvedByNames: ['Amina Otieno'],
        },
      });
      expect(draft).not.toHaveProperty('submittedBy');
    });

    it('lists everyone who signed off the live version', async () => {
      const SECOND = { id: 'emp-2', firstName: 'Brian', lastName: 'Mwangi' };
      const { prisma, service } = setup(
        { ...COMPLETE, currentVersion: 2, submittedBy: ACTOR },
        ACTOR,
        { version: 2, approvedAt: new Date('2026-11-01'), approvedBy: SECOND },
      );
      prisma.lexStrategicDirectionSignOff.findMany.mockResolvedValue([
        { employee: ACTOR },
        { employee: SECOND },
      ]);
      const draft = await service.getDraft('org-1');
      expect(draft.approved).toMatchObject({
        approvedByName: 'Amina Otieno, Brian Mwangi',
        approvedByNames: ['Amina Otieno', 'Brian Mwangi'],
      });
    });
  });

  describe('withdraw', () => {
    it('returns a submission to DRAFT and clears the submitter', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        status: 'IN_REVIEW',
        submittedById: 'emp-1',
      });
      await expect(service.withdraw(USER)).resolves.toMatchObject({
        status: 'DRAFT',
        submittedById: null,
        submittedAt: null,
      });
      expect(prisma.lexStrategicDirectionEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ action: 'WITHDRAWN' }),
      });
    });

    it('refuses when nothing is under review', async () => {
      const { service } = setup(COMPLETE);
      await expect(service.withdraw(USER)).rejects.toMatchObject({
        status: 409,
      });
    });
  });

  describe('returnForChanges', () => {
    it('requires a reason', async () => {
      const { prisma, service } = setup({ ...COMPLETE, status: 'IN_REVIEW' });
      await expect(
        service.returnForChanges(USER, '   ', COMPLETE.updatedAt.toISOString()),
      ).rejects.toMatchObject({ status: 400 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('stores the trimmed reason on the draft and the event', async () => {
      const { prisma, service } = setup({ ...COMPLETE, status: 'IN_REVIEW' });
      await expect(
        service.returnForChanges(
          USER,
          '  Tighten the vision  ',
          COMPLETE.updatedAt.toISOString(),
        ),
      ).resolves.toMatchObject({
        status: 'DRAFT',
        returnReason: 'Tighten the vision',
      });
      expect(prisma.lexStrategicDirectionEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'RETURNED',
          reason: 'Tighten the vision',
        }),
      });
    });

    it('refuses a draft that was never submitted', async () => {
      const { service } = setup(COMPLETE);
      await expect(
        service.returnForChanges(USER, 'Fix', COMPLETE.updatedAt.toISOString()),
      ).rejects.toMatchObject({ status: 409 });
    });

    it('refuses a submission that changed since the reviewer opened it', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        status: 'IN_REVIEW',
        updatedAt: new Date('2026-11-07T11:00:00.000Z'),
      });
      await expect(
        service.returnForChanges(USER, 'Fix', TS_SEEN),
      ).rejects.toMatchObject({ status: 409 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses someone who is not a chosen approver', async () => {
      const { prisma, service } = setup({ ...COMPLETE, status: 'IN_REVIEW' });
      prisma.lexStrategicDirectionApprover.findUnique.mockResolvedValue(null);
      await expect(
        service.returnForChanges(USER, 'Fix', COMPLETE.updatedAt.toISOString()),
      ).rejects.toMatchObject({ status: 403 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('approve', () => {
    it('publishes a submission as version 1', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        status: 'IN_REVIEW',
        submittedAt: SUBMITTED_AT,
        submittedById: 'emp-2',
        sectionMeta: {},
      });
      await expect(
        service.approve(USER, COMPLETE.updatedAt.toISOString()),
      ).resolves.toMatchObject({
        status: 'APPROVED',
        currentVersion: 1,
      });

      expect(prisma.lexStrategicDirectionVersion.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          version: 1,
          approvedById: 'emp-1',
          snapshot: expect.objectContaining({
            company: 'Gemba',
            values: COMPLETE.values,
          }),
        }),
      });
      // First approval: every field is new.
      const [[{ data }]] = prisma.lexStrategicDirectionEvent.create.mock
        .calls as [[{ data: { action: string; changes: object } }]];
      expect(data.action).toBe('APPROVED');
      expect(Object.keys(data.changes)).toHaveLength(9);
    });

    it('refuses a draft that was not sent for review', async () => {
      const { prisma, service } = setup(COMPLETE);
      await expect(
        service.approve(USER, COMPLETE.updatedAt.toISOString()),
      ).rejects.toMatchObject({
        status: 409,
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses someone who is not a chosen approver', async () => {
      const { prisma, service } = setup({ ...COMPLETE, status: 'IN_REVIEW' });
      prisma.lexStrategicDirectionApprover.findUnique.mockResolvedValue(null);
      await expect(
        service.approve(USER, COMPLETE.updatedAt.toISOString()),
      ).rejects.toMatchObject({
        status: 403,
      });
    });

    it('refuses an approver approving their own submission', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        status: 'IN_REVIEW',
        submittedAt: SUBMITTED_AT,
        submittedById: 'emp-1',
      });
      await expect(
        service.approve(USER, COMPLETE.updatedAt.toISOString()),
      ).rejects.toMatchObject({
        status: 403,
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('increments the version and logs only what changed', async () => {
      const { prisma, service } = setup(
        {
          ...COMPLETE,
          status: 'IN_REVIEW',
          submittedAt: SUBMITTED_AT,
          currentVersion: 1,
          revisionReason: 'New vision',
          sectionMeta: {},
        },
        ACTOR,
        {
          version: 1,
          snapshot: SNAPSHOT,
          approvedAt: new Date(),
          approvedById: 'emp-1',
        },
      );
      await service.approve(USER, COMPLETE.updatedAt.toISOString());

      expect(prisma.lexStrategicDirectionVersion.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ version: 2 }),
      });
      expect(prisma.lexStrategicDirectionEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          version: 2,
          reason: 'New vision',
          changes: { vision: { from: 'Old vision', to: 'Vision' } },
        }),
      });
    });

    it('rejects an incomplete direction', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        status: 'IN_REVIEW',
        submittedAt: SUBMITTED_AT,
        purpose: null,
      });
      await expect(
        service.approve(USER, COMPLETE.updatedAt.toISOString()),
      ).rejects.toMatchObject({
        status: 400,
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses a submission withdrawn and resubmitted since the reviewer opened it', async () => {
      // The reviewer loaded "100 customers"; the author withdrew, edited and resubmitted.
      const { prisma, service } = setup({
        ...COMPLETE,
        status: 'IN_REVIEW',
        submittedAt: SUBMITTED_AT,
        submittedById: 'emp-2',
        vision: 'Target: 1,000 customers',
        updatedAt: new Date('2026-11-07T11:00:00.000Z'),
      });
      await expect(service.approve(USER, TS_SEEN)).rejects.toMatchObject({
        status: 409,
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.lexStrategicDirectionVersion.create).not.toHaveBeenCalled();
    });

    it('publishes nothing when the submission changes during approval', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        status: 'IN_REVIEW',
        submittedAt: SUBMITTED_AT,
        submittedById: 'emp-2',
        sectionMeta: {},
      });
      // A withdraw lands between the read and the write.
      prisma.lexStrategicDirection.updateMany.mockResolvedValueOnce({
        count: 0,
      });
      await expect(service.approve(USER, TS_SEEN)).rejects.toMatchObject({
        status: 409,
      });
      expect(prisma.lexStrategicDirectionVersion.create).not.toHaveBeenCalled();
      expect(prisma.lexStrategicDirectionEvent.create).not.toHaveBeenCalled();
    });

    describe('with several approvers', () => {
      const THREE = [
        { employee: { ...ACTOR, jobTitle: null } },
        {
          employee: {
            id: 'emp-2',
            firstName: 'Amitabh',
            lastName: 'Shah',
            jobTitle: 'GM',
          },
        },
        {
          employee: {
            id: 'emp-3',
            firstName: 'Wanjiru',
            lastName: 'Kamau',
            jobTitle: null,
          },
        },
      ];
      const SUBMISSION = {
        ...COMPLETE,
        status: 'IN_REVIEW',
        submittedAt: SUBMITTED_AT,
        submittedById: 'emp-3',
        sectionMeta: {},
      };

      it('records the approval and waits for the rest', async () => {
        const { prisma, service } = setup(SUBMISSION);
        prisma.lexStrategicDirectionApprover.findMany.mockResolvedValue(THREE);
        // Only this approver's new sign-off; emp-3 approved by sending it.
        prisma.lexStrategicDirectionSignOff.findMany.mockResolvedValue([
          { employeeId: 'emp-1' },
        ]);
        const result = await service.approve(USER, TS_SEEN);

        expect(result).toMatchObject({
          status: 'IN_REVIEW',
          remaining: [{ employeeId: 'emp-2', name: 'Amitabh Shah' }],
        });
        expect(prisma.$queryRaw).toHaveBeenCalled();
        expect(prisma.lexStrategicDirectionSignOff.create).toHaveBeenCalledWith(
          {
            data: {
              directionId: 'dir-1',
              organizationId: 'org-1',
              employeeId: 'emp-1',
              submittedAt: SUBMITTED_AT,
            },
          },
        );
        // Nothing is published, and the row is untouched so other reviewers' copies stay current.
        expect(prisma.lexStrategicDirection.updateMany).not.toHaveBeenCalled();
        expect(
          prisma.lexStrategicDirectionVersion.create,
        ).not.toHaveBeenCalled();
        expect(prisma.lexStrategicDirectionEvent.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            action: 'SIGNED_OFF',
            actorId: 'emp-1',
          }),
        });
      });

      it('publishes on the last approval and ties the sign-offs to the version', async () => {
        const { prisma, service } = setup(SUBMISSION);
        prisma.lexStrategicDirectionApprover.findMany.mockResolvedValue(THREE);
        prisma.lexStrategicDirectionSignOff.findMany.mockResolvedValue([
          { employeeId: 'emp-2' },
          { employeeId: 'emp-1' },
        ]);
        await expect(service.approve(USER, TS_SEEN)).resolves.toMatchObject({
          status: 'APPROVED',
          currentVersion: 1,
          remaining: [],
        });
        expect(prisma.lexStrategicDirectionVersion.create).toHaveBeenCalledWith(
          {
            data: expect.objectContaining({
              version: 1,
              approvedById: 'emp-1',
            }),
          },
        );
        expect(
          prisma.lexStrategicDirectionSignOff.updateMany,
        ).toHaveBeenCalledWith({
          where: { directionId: 'dir-1', submittedAt: SUBMITTED_AT },
          data: { version: 1 },
        });
      });

      it('refuses a second approval from the same person', async () => {
        const { prisma, service } = setup(SUBMISSION);
        prisma.lexStrategicDirectionSignOff.findUnique.mockResolvedValue({
          id: 's-1',
        });
        await expect(service.approve(USER, TS_SEEN)).rejects.toMatchObject({
          status: 409,
        });
        expect(
          prisma.lexStrategicDirectionSignOff.create,
        ).not.toHaveBeenCalled();
      });

      it('refuses when the submission was returned while waiting for the lock', async () => {
        const { prisma, service } = setup(SUBMISSION);
        // Read before the lock as under review; after the lock it has been returned.
        prisma.lexStrategicDirection.findUnique
          .mockResolvedValueOnce(SUBMISSION) // the review checks
          .mockResolvedValueOnce(SUBMISSION) // the previous version lookup
          .mockResolvedValueOnce({ status: 'DRAFT', updatedAt: new Date() });
        await expect(service.approve(USER, TS_SEEN)).rejects.toMatchObject({
          status: 409,
        });
        expect(
          prisma.lexStrategicDirectionSignOff.create,
        ).not.toHaveBeenCalled();
      });
    });

    it('refuses to approve twice', async () => {
      const { service } = setup({ ...COMPLETE, status: 'APPROVED' });
      await expect(
        service.approve(USER, COMPLETE.updatedAt.toISOString()),
      ).rejects.toMatchObject({
        status: 409,
      });
    });
  });

  describe('approvers', () => {
    const MANAGER = {
      id: 'emp-2',
      firstName: 'Amitabh',
      lastName: 'Shah',
      jobTitle: 'GM',
    };

    it('tells the viewer whether they can review', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        status: 'IN_REVIEW',
        submittedById: 'emp-1',
        submittedAt: SUBMITTED_AT,
      });
      prisma.lexStrategicDirectionApprover.findMany.mockResolvedValue([
        { employee: { ...ACTOR, jobTitle: null } },
        { employee: MANAGER },
      ]);
      await expect(service.getDraftFor(USER)).resolves.toMatchObject({
        approvers: [
          // Sending it for review counted as the submitter's approval.
          { employeeId: 'emp-1', name: 'Amina Otieno', approved: true },
          {
            employeeId: 'emp-2',
            name: 'Amitabh Shah',
            jobTitle: 'GM',
            approved: false,
          },
        ],
        viewer: {
          isApprover: true,
          isSubmitter: true,
          hasApproved: true,
          canReview: false,
        },
      });
    });

    it('lets an approver review until they have signed off', async () => {
      const { prisma, service } = setup({
        ...COMPLETE,
        status: 'IN_REVIEW',
        submittedById: 'emp-3',
        submittedAt: SUBMITTED_AT,
      });
      prisma.lexStrategicDirectionApprover.findMany.mockResolvedValue([
        { employee: { ...ACTOR, jobTitle: null } },
        { employee: MANAGER },
      ]);
      prisma.lexStrategicDirectionSignOff.findMany.mockResolvedValue([
        { employeeId: 'emp-2' },
      ]);
      const draft = await service.getDraftFor(USER);
      expect(prisma.lexStrategicDirectionSignOff.findMany).toHaveBeenCalledWith(
        {
          where: { directionId: 'dir-1', submittedAt: SUBMITTED_AT },
          select: { employeeId: true },
        },
      );
      expect(draft.approvers.map((a) => a.approved)).toEqual([false, true]);
      expect(draft.viewer).toMatchObject({
        hasApproved: false,
        canReview: true,
      });
    });

    it('refuses to change approvers while a submission is under review', async () => {
      const { prisma, service } = setup({ ...COMPLETE, status: 'IN_REVIEW' });
      prisma.employee.findMany.mockResolvedValue([MANAGER]);
      await expect(service.setApprovers(USER, ['emp-2'])).rejects.toMatchObject(
        { status: 409 },
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('offers only current management-level staff', async () => {
      const { prisma, service } = setup();
      await service.getApproverCandidates('org-1');
      expect(prisma.employee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: 'org-1',
            employmentStatus: { in: ['ACTIVE', 'PROBATION'] },
            user: {
              organizations: {
                some: {
                  organizationId: 'org-1',
                  role: {
                    name: {
                      in: [Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGEMENT],
                    },
                  },
                },
              },
            },
          }),
        }),
      );
    });

    it('rejects someone who is not a candidate', async () => {
      const { prisma, service } = setup();
      prisma.employee.findMany.mockResolvedValue([MANAGER]);
      await expect(
        service.setApprovers(USER, ['emp-2', 'emp-9']),
      ).rejects.toMatchObject({ status: 400 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('replaces the list, keeping people already on it', async () => {
      const { prisma, service } = setup();
      prisma.employee.findMany.mockResolvedValue([MANAGER]);
      await service.setApprovers(USER, ['emp-2']);
      expect(
        prisma.lexStrategicDirectionApprover.deleteMany,
      ).toHaveBeenCalledWith({
        where: { organizationId: 'org-1', employeeId: { notIn: ['emp-2'] } },
      });
      expect(
        prisma.lexStrategicDirectionApprover.createMany,
      ).toHaveBeenCalledWith({
        data: [
          { organizationId: 'org-1', employeeId: 'emp-2', addedById: 'emp-1' },
        ],
        skipDuplicates: true,
      });
    });
  });

  describe('startRevision', () => {
    it('gives a version approved before weights existed the default weights', async () => {
      const { prisma, service } = setup(
        { ...COMPLETE, status: 'APPROVED', currentVersion: 1 },
        ACTOR,
        { version: 1, snapshot: SNAPSHOT, sectionMeta: {} },
      );
      await service.startRevision(USER, 'Update');
      const [[{ data }]] = prisma.lexStrategicDirection.updateMany.mock
        .calls as [[{ data: { pillarWeights: unknown } }]];
      expect(data.pillarWeights).toEqual({
        LEX: 10,
        PEX: 20,
        OPX: 30,
        CMX: 20,
        SGEX: 10,
        FPEX: 10,
      });
    });

    it('reopens a draft from the approved snapshot', async () => {
      const meta = { vision: { at: 'x', byId: 'emp-1', byName: 'A' } };
      const { prisma, service } = setup(
        { ...COMPLETE, status: 'APPROVED', currentVersion: 1 },
        ACTOR,
        { version: 1, snapshot: SNAPSHOT, sectionMeta: meta },
      );
      const saved = await service.startRevision(USER, ' Update vision ');

      expect(saved).toMatchObject({
        status: 'DRAFT',
        vision: 'Old vision',
        currentVersion: 1,
        sectionMeta: meta,
        revisionReason: 'Update vision',
      });
      expect(prisma.lexStrategicDirectionEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'REVISION_STARTED',
          version: 1,
        }),
      });
    });

    it('only revises an approved direction', async () => {
      const { service } = setup(COMPLETE);
      await expect(service.startRevision(USER, 'Update')).rejects.toMatchObject(
        { status: 409 },
      );
    });

    it('requires a reason', async () => {
      const { service } = setup({
        ...COMPLETE,
        status: 'APPROVED',
        currentVersion: 1,
      });
      await expect(service.startRevision(USER, '')).rejects.toMatchObject({
        status: 400,
      });
    });
  });
});

describe('SaveDraftDto', () => {
  const errors = (body: object) =>
    validate(plainToInstance(SaveDraftDto, body));

  it('rejects text over the prototype limits', async () => {
    expect(await errors({ company: 'x'.repeat(51) })).toHaveLength(1);
    expect(await errors({ company: 'x'.repeat(50) })).toHaveLength(0);
  });

  it('rejects more than eight core values', async () => {
    const value = { name: 'Value', why: 'Why' };
    expect(await errors({ values: Array(9).fill(value) })).toHaveLength(1);
    expect(await errors({ values: Array(8).fill(value) })).toHaveLength(0);
  });

  it('accepts whole-number weights from 0 to 100 only', async () => {
    const ok = { LEX: 0, PEX: 20, OPX: 30, CMX: 20, SGEX: 10, FPEX: 20 };
    expect(await errors({ pillarWeights: ok })).toHaveLength(0);
    expect(await errors({ pillarWeights: { ...ok, LEX: 101 } })).toHaveLength(
      1,
    );
    expect(await errors({ pillarWeights: { ...ok, LEX: 2.5 } })).toHaveLength(
      1,
    );
    expect(
      await errors({ pillarWeights: { ...ok, LEX: undefined } }),
    ).toHaveLength(1);
  });

  it('validates each core value', async () => {
    expect(
      await errors({ values: [{ name: 'x'.repeat(51), why: 'ok' }] }),
    ).toHaveLength(1);
  });
});

describe('StrategicDirectionController roles', () => {
  const roles = (method: keyof StrategicDirectionController) =>
    Reflect.getMetadata(
      ROLES_KEY,
      StrategicDirectionController.prototype[method],
    ) as Role[];

  it('keeps drafts away from employees but shares the approved version', () => {
    expect(roles('getDraft')).not.toContain(Role.EMPLOYEE);
    expect(roles('saveDraft')).not.toContain(Role.EMPLOYEE);
    expect(roles('submit')).not.toContain(Role.EMPLOYEE);
    expect(roles('getApprovedDirection')).toContain(Role.EMPLOYEE);
    expect(roles('getHistory')).not.toContain(Role.EMPLOYEE);
  });

  it('limits writing and review to management-level roles', () => {
    for (const method of [
      'getDraft',
      'getHistory',
      'saveDraft',
      'submit',
      'withdraw',
      'returnForChanges',
      'approve',
      'startRevision',
      'getApprovers',
    ] as const) {
      expect(roles(method)).toEqual(
        expect.arrayContaining([Role.ADMIN, Role.MANAGEMENT]),
      );
      expect(roles(method)).not.toContain(Role.HR);
      expect(roles(method)).not.toContain(Role.HOD);
    }
    expect(roles('getApprovedDirection')).toEqual(
      expect.arrayContaining([Role.HR, Role.HOD]),
    );
  });

  it('lets only admins choose approvers', () => {
    for (const method of ['getApproverCandidates', 'setApprovers'] as const) {
      expect(roles(method)).toEqual([Role.SUPER_ADMIN, Role.ADMIN]);
    }
  });

  it('includes SUPER_ADMIN on every route', () => {
    for (const method of [
      'getDraft',
      'getApprovedDirection',
      'getHistory',
      'saveDraft',
      'submit',
      'withdraw',
      'returnForChanges',
      'approve',
      'startRevision',
      'getApprovers',
      'getApproverCandidates',
      'setApprovers',
    ] as const) {
      expect(roles(method)).toContain(Role.SUPER_ADMIN);
    }
  });
});
