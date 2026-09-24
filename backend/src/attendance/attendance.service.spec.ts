import { Test, TestingModule } from '@nestjs/testing'
import { AttendanceService } from './attendance.service'
import { PrismaService } from '../prisma/prisma.service'
import { AuthorizationService } from '../authorization/authorization.service'

describe('AttendanceService', () => {
  let service: AttendanceService
  const prisma = {
    attendance: { upsert: jest.fn(), findMany: jest.fn(), count: jest.fn(), groupBy: jest.fn() },
    dojoMembership: { findMany: jest.fn() },
    dojo: { findUnique: jest.fn() },
    $transaction: jest.fn(async (ops: unknown[]) => Promise.all(ops as Promise<unknown>[])),
  }

  beforeEach(async () => {
    jest.resetAllMocks()
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AttendanceService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: {
          assertInstructorInDojo: jest.fn(),
          assertStudentInDojo: jest.fn(),
        } },
      ],
    }).compile()

    service = module.get<AttendanceService>(AttendanceService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  it('counts late as present', async () => {
    prisma.attendance.upsert.mockResolvedValue({ present: true, late: true })

    await service.markAttendance({
      dojoId: 'dojo-1',
      userId: 'student-1',
      present: false,
      late: true,
      takenById: 'prof-1',
    })

    expect(prisma.attendance.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ present: true, late: true }),
        update: expect.objectContaining({ present: true, late: true }),
      }),
    )
  })
})
