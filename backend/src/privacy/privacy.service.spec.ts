import { PrivacyService } from './privacy.service'

describe('PrivacyService.purgeRetention', () => {
  it('deletes old leads, resolved ARCO, and expired tokens', async () => {
    const billingInquiry = { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) }
    const privacyRequest = { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) }
    const refreshToken = { deleteMany: jest.fn().mockResolvedValue({ count: 3 }) }
    const passwordToken = { deleteMany: jest.fn().mockResolvedValue({ count: 4 }) }
    const prisma = {
      billingInquiry,
      privacyRequest,
      refreshToken,
      passwordToken,
      $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
    }

    const service = new PrivacyService(prisma as any)
    const result = await service.purgeRetention({ leadMonths: 24, arcoResolvedMonths: 24 })

    expect(prisma.$transaction).toHaveBeenCalled()
    expect(billingInquiry.deleteMany).toHaveBeenCalled()
    expect(privacyRequest.deleteMany).toHaveBeenCalled()
    expect(refreshToken.deleteMany).toHaveBeenCalled()
    expect(result.deleted).toEqual({
      billingInquiries: 2,
      privacyRequestsResolved: 1,
      refreshTokens: 3,
      passwordTokens: 4,
    })
  })
})
