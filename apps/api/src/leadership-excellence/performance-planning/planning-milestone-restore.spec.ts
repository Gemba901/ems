import { PlanningBackupService } from './planning-backup.service';
import type { AccessTokenPayload } from '../../auth/access-token-payload';
import type { PrismaService } from '../../prisma/prisma.service';
import type { PlanningReferencesService } from './planning-references.service';

describe('restoring a plan after milestone execution starts', () => {
  it('protects the weights of an action even when it was added after goal approval', async () => {
    const user = {
      userId: 'admin',
      organizationId: 'org',
    } as AccessTokenPayload;
    const action = {
      id: 'setup',
      milestones: [
        { id: 'trial', title: 'Verify pilot', weight: 40 },
        { id: 'rollout', title: 'Verify rollout', weight: 60 },
      ],
    };
    const state = {
      schema: 1,
      sequence: 1,
      documents: [
        { id: 'plan', data: { actions: [action] }, versions: [], history: [] },
      ],
    };
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const workspace = {
      findUnique: async () => ({ revision: 3, state }),
      updateMany,
    };
    const tx = {
      $queryRaw: jest.fn(),
      lexPlanningWorkspace: workspace,
      lexExecutionWorkspace: {
        findUnique: async () => ({
          state: {
            actionUpdates: [{ actionKey: 'plan/action/setup' }],
          },
        }),
      },
    };
    const db = {
      lexPlanningWorkspace: workspace,
      lexPlanningEvidence: { findMany: async () => [] },
      $transaction: (
        fn: ((tx: unknown) => Promise<unknown>) | Promise<unknown>[],
      ) => (Array.isArray(fn) ? Promise.all(fn) : fn(tx)),
    };
    const service = new PlanningBackupService(
      db as unknown as PrismaService,
      {
        get: async () => ({
          actor: { role: 'SUPER_ADMIN', name: 'Demo admin' },
        }),
      } as unknown as PlanningReferencesService,
    );
    const secret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-only-backup-signature';
    try {
      const buffer = Buffer.from(JSON.stringify(await service.export(user)));
      const file = {
        originalname: 'plan.json',
        mimetype: 'application/json',
        buffer,
        size: buffer.length,
      };
      action.milestones[0].weight = 20;
      action.milestones[1].weight = 80;
      await expect(service.restore(user, 3, file)).rejects.toThrow(
        'milestones',
      );
      expect(updateMany).not.toHaveBeenCalled();
      action.milestones[0].weight = 40;
      action.milestones[1].weight = 60;
      await service.restore(user, 3, file);
      expect(updateMany).toHaveBeenCalledTimes(1);
    } finally {
      if (secret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = secret;
    }
  });
});
