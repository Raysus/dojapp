import { resolveAction } from '../../test/resolve-action';
import { matching } from '../../test/matchers';
import type { PrismaService } from '../prisma/prisma.service';
import { PrivacyService } from './privacy.service';

describe('PrivacyService.purgeRetention', () => {
  it('deletes old leads, resolved ARCO, and expired tokens', async () => {
    const billingInquiry = {
      deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
    };
    const demoLead = { deleteMany: jest.fn().mockResolvedValue({ count: 5 }) };
    const privacyRequest = {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    const refreshToken = {
      deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
    };
    const passwordToken = {
      deleteMany: jest.fn().mockResolvedValue({ count: 4 }),
    };
    const prisma = {
      enrollmentRequest: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      billingInquiry,
      demoLead,
      privacyRequest,
      refreshToken,
      passwordToken,
      $transaction: jest.fn((ops: Promise<unknown>[]) =>
        resolveAction(() => Promise.all(ops)),
      ),
    };

    const service = new PrivacyService(prisma as unknown as PrismaService);
    const result = await service.purgeRetention({
      leadMonths: 24,
      arcoResolvedMonths: 24,
    });

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(billingInquiry.deleteMany).toHaveBeenCalled();
    expect(demoLead.deleteMany).toHaveBeenCalledWith({
      where: { lastVisitAt: { lt: matching.any(Date) } },
    });
    expect(privacyRequest.deleteMany).toHaveBeenCalled();
    expect(refreshToken.deleteMany).toHaveBeenCalled();
    expect(result.deleted).toEqual({
      billingInquiries: 2,
      demoLeads: 5,
      privacyRequestsResolved: 1,
      refreshTokens: 3,
      passwordTokens: 4,
      enrollments: 0,
    });
  });
});
