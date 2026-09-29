import { Test, TestingModule } from '@nestjs/testing'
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

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StudentsService,
        { provide: PrismaService, useValue: {} },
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
})
