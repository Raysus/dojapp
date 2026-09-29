import { NotFoundException } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { ExamCallStatus } from '@prisma/client'
import { AuthorizationService } from '../authorization/authorization.service'
import { GradeProgressionService } from '../grades/grade-progression.service'
import { PrismaService } from '../prisma/prisma.service'
import { PushService } from '../push/push.service'
import { ExamCallsService } from './exam-calls.service'

describe('ExamCallsService', () => {
  let service: ExamCallsService
  const prisma = {
    examCall: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    grade: { findUnique: jest.fn(), findFirst: jest.fn() },
    studentGrade: { findMany: jest.fn(), findUnique: jest.fn() },
    dojo: { findUnique: jest.fn() },
  }
  const grades = { setCurrentGrade: jest.fn(), listHistory: jest.fn() }

  beforeEach(async () => {
    jest.resetAllMocks()
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExamCallsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: {
          assertInstructorInDojo: jest.fn(),
          assertStudentInDojo: jest.fn(),
        } },
        { provide: GradeProgressionService, useValue: grades },
        { provide: PushService, useValue: { notifyExamCalled: jest.fn() } },
      ],
    }).compile()

    service = module.get(ExamCallsService)
  })

  it('promotes and marks the pending call as passed', async () => {
    prisma.examCall.findFirst.mockResolvedValue({
      id: 'call-1',
      targetGradeId: 'grade-2',
      notes: null,
    })
    prisma.examCall.update.mockResolvedValue({
      id: 'call-1',
      status: ExamCallStatus.PASSED,
    })

    await service.resolveResult('dojo-1', 'student-1', 'prof-1', 'PASSED')

    expect(grades.setCurrentGrade).toHaveBeenCalledWith({
      userId: 'student-1',
      dojoId: 'dojo-1',
      toGradeId: 'grade-2',
      promotedById: 'prof-1',
      examCallId: 'call-1',
      notes: 'Aprobado en examen',
    })
    expect(prisma.examCall.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ExamCallStatus.PASSED }),
      }),
    )
  })

  it('does not change grade when the exam is failed', async () => {
    prisma.examCall.findFirst.mockResolvedValue({
      id: 'call-1',
      targetGradeId: 'grade-2',
      notes: null,
    })
    prisma.examCall.update.mockResolvedValue({ id: 'call-1', status: ExamCallStatus.FAILED })

    await service.resolveResult('dojo-1', 'student-1', 'prof-1', 'FAILED')

    expect(grades.setCurrentGrade).not.toHaveBeenCalled()
    expect(prisma.examCall.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ExamCallStatus.FAILED }),
      }),
    )
  })

  it('rejects resolve when there is no pending call', async () => {
    prisma.examCall.findFirst.mockResolvedValue(null)
    await expect(
      service.resolveResult('dojo-1', 'student-1', 'prof-1', 'PASSED'),
    ).rejects.toBeInstanceOf(NotFoundException)
  })
})
