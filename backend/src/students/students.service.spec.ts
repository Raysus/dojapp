import { Test, TestingModule } from '@nestjs/testing'
import { UserRole } from '@prisma/client'
import { StudentsService } from './students.service'
import { PrismaService } from '../prisma/prisma.service'
import { AuthorizationService } from '../authorization/authorization.service'
import { ExamCallsService } from '../exam-calls/exam-calls.service'
import { GradeProgressionService } from '../grades/grade-progression.service'
import { BillingService } from '../billing/billing.service'
import { PasswordTokensService } from '../auth/password-tokens.service'
import { GradeRulesService } from '../grade-rules/grade-rules.service'

describe('StudentsService', () => {
  let service: StudentsService
  const prisma = {
    dojo: { findUnique: jest.fn() },
    grade: { findUnique: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
    dojoMembership: { upsert: jest.fn() },
  }

  beforeEach(async () => {
    jest.clearAllMocks()
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StudentsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: {
          assertProfessorInDojo: jest.fn(),
          assertDojoRole: jest.fn(),
          assertInstructorInDojo: jest.fn(),
          assertStudentInDojo: jest.fn(),
          getMembership: jest.fn(),
        } },
        { provide: ExamCallsService, useValue: {
          getForStudentInDojo: jest.fn(),
          getPendingByDojos: jest.fn(),
          clearPendingForStudent: jest.fn(),
          listHistory: jest.fn(),
        } },
        { provide: GradeProgressionService, useValue: {
          setCurrentGrade: jest.fn(),
          listHistory: jest.fn(),
        } },
        { provide: BillingService, useValue: {
          assertCanAddStudentSeat: jest.fn(),
          getUsage: jest.fn(),
        } },
        { provide: PasswordTokensService, useValue: {
          mailEnabled: false,
          sendInvite: jest.fn(),
          sendReset: jest.fn(),
        } },
        { provide: GradeRulesService, useValue: { evaluate: jest.fn().mockResolvedValue(new Map()) } },
      ],
    }).compile()

    service = module.get<StudentsService>(StudentsService)
  })

  it('should be defined', () => {
    expect(service).toBeDefined()
  })

  describe('addStudentToDojo', () => {
    beforeEach(() => {
      prisma.dojo.findUnique.mockResolvedValue({ id: 'd1', styleId: 's1', name: 'Centro' })
      prisma.grade.findUnique.mockResolvedValue({ id: 'g1', styleId: 's1' })
    })

    it('turns a guardian-only account into a student account so they keep one profile', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'mom', email: 'm@d.cl', name: 'Carla', role: UserRole.GUARDIAN })
      prisma.user.update.mockResolvedValue({ id: 'mom', email: 'm@d.cl', name: 'Carla', role: UserRole.STUDENT })

      const res = await service.addStudentToDojo('d1', 'sensei', {
        name: 'Carla',
        email: 'm@d.cl',
        gradeId: 'g1',
      } as never)

      expect(prisma.user.create).not.toHaveBeenCalled()
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { name: 'Carla', role: UserRole.STUDENT } }),
      )
      expect(res.role).toBe(UserRole.STUDENT)
    })

    it('keeps the role of a professor who also trains', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'p', email: 'p@d.cl', name: 'Pablo', role: UserRole.PROFESSOR })

      await service.addStudentToDojo('d1', 'sensei', {
        name: 'Pablo',
        email: 'p@d.cl',
        gradeId: 'g1',
      } as never)

      expect(prisma.user.update).not.toHaveBeenCalled()
    })
  })
})
