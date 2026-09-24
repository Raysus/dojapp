import { Test, TestingModule } from '@nestjs/testing'
import { MetricsService } from './metrics.service'
import { PrismaService } from '../prisma/prisma.service'
import { AuthorizationService } from '../authorization/authorization.service'
import { BillingService } from '../billing/billing.service'

describe('MetricsService', () => {
  let service: MetricsService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MetricsService,
        { provide: PrismaService, useValue: {
          dojo: { findUnique: jest.fn() },
          dojoMembership: { findMany: jest.fn() },
          studentGrade: { findUnique: jest.fn(), findMany: jest.fn() },
          content: { findMany: jest.fn() },
          studentContent: { count: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
          attendance: { groupBy: jest.fn() },
          examCall: { findMany: jest.fn() },
        } },
        { provide: AuthorizationService, useValue: { assertInstructorInDojo: jest.fn() } },
        { provide: BillingService, useValue: { hasCapability: jest.fn().mockResolvedValue(false) } },
      ],
    }).compile()

    service = module.get<MetricsService>(MetricsService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })
})
