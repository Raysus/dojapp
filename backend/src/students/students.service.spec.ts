import { matching } from '../../test/matchers';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DojoRole, UserRole } from '@prisma/client';
import { StudentsService } from './students.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { ExamCallsService } from '../exam-calls/exam-calls.service';
import { GradeProgressionService } from '../grades/grade-progression.service';
import { BillingService } from '../billing/billing.service';
import { PasswordTokensService } from '../auth/password-tokens.service';
import { GradeRulesService } from '../grade-rules/grade-rules.service';

describe('StudentsService', () => {
  let service: StudentsService;
  const prisma = {
    dojo: { findUnique: jest.fn() },
    grade: { findUnique: jest.fn() },
    user: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
    dojoMembership: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      count: jest.fn(),
    },
    guardianLink: { findMany: jest.fn() },
    refreshToken: { count: jest.fn() },
  };
  let authz: { assertStudentInDojo: jest.Mock };
  const passwordTokens = {
    mailEnabled: false,
    sendInvite: jest.fn(),
    sendReset: jest.fn(),
    assertSchoolCanInvite: jest.fn(),
  };

  /** Prisma lookups by email and by RUT. */
  const users = (byEmail: unknown, byRut: unknown = null) =>
    prisma.user.findUnique.mockImplementation(
      ({ where }: { where: { email?: string; rut?: string } }) =>
        Promise.resolve(where.rut ? byRut : byEmail),
    );

  beforeEach(async () => {
    jest.clearAllMocks();
    passwordTokens.mailEnabled = false;
    prisma.dojoMembership.findUnique.mockResolvedValue(null);
    prisma.dojoMembership.count.mockResolvedValue(0);
    prisma.guardianLink.findMany.mockResolvedValue([]);
    authz = {
      assertProfessorInDojo: jest.fn(),
      assertDojoRole: jest.fn(),
      assertInstructorInDojo: jest.fn(),
      assertStudentInDojo: jest.fn(),
      getMembership: jest.fn(),
    } as never;
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StudentsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: authz },
        {
          provide: ExamCallsService,
          useValue: {
            getForStudentInDojo: jest.fn(),
            getPendingByDojos: jest.fn(),
            clearPendingForStudent: jest.fn(),
            listHistory: jest.fn(),
          },
        },
        {
          provide: GradeProgressionService,
          useValue: {
            setCurrentGrade: jest.fn(),
            listHistory: jest.fn(),
          },
        },
        {
          provide: BillingService,
          useValue: {
            assertCanAddStudentSeat: jest.fn(),
            getUsage: jest.fn(),
          },
        },
        { provide: PasswordTokensService, useValue: passwordTokens },
        {
          provide: GradeRulesService,
          useValue: { evaluate: jest.fn().mockResolvedValue(new Map()) },
        },
      ],
    }).compile();

    service = module.get<StudentsService>(StudentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('addStudentToDojo', () => {
    beforeEach(() => {
      prisma.dojo.findUnique.mockResolvedValue({
        id: 'd1',
        styleId: 's1',
        name: 'Centro',
      });
      prisma.grade.findUnique.mockResolvedValue({ id: 'g1', styleId: 's1' });
    });

    it('rejects independent access without email before creating an account', async () => {
      await expect(
        service.addStudentToDojo('d1', 'sensei', {
          name: 'Adulto QA',
          rut: '11.111.111-1',
          gradeId: 'g1',
        }),
      ).rejects.toThrow('Indica un correo personal válido');
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
    });

    it('turns a guardian-only account into a student account so they keep one profile', async () => {
      users({
        id: 'mom',
        email: 'm@d.cl',
        name: 'Carla',
        role: UserRole.GUARDIAN,
        rut: '11111111-1',
      });
      prisma.user.update.mockResolvedValue({
        id: 'mom',
        email: 'm@d.cl',
        name: 'Carla',
        role: UserRole.STUDENT,
      });

      const res = await service.addStudentToDojo('d1', 'sensei', {
        name: 'Carla',
        email: 'm@d.cl',
        rut: '11.111.111-1',
        gradeId: 'g1',
      } as never);

      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.user.update).toHaveBeenCalledWith(
        matching.objectContaining({ data: { role: UserRole.STUDENT } }),
      );
      expect(res.role).toBe(UserRole.STUDENT);
    });

    it('keeps the role of a professor who also trains', async () => {
      users({
        id: 'p',
        email: 'p@d.cl',
        name: 'Pablo',
        role: UserRole.PROFESSOR,
        rut: '18194675-K',
      });

      await service.addStudentToDojo('d1', 'sensei', {
        name: 'Pablo',
        email: 'p@d.cl',
        rut: '18194675k',
        gradeId: 'g1',
      } as never);

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('saves the RUT on a new account, normalized', async () => {
      users(null);
      prisma.user.create.mockResolvedValue({
        id: 'n',
        email: 'n@d.cl',
        name: 'Nico',
        role: UserRole.STUDENT,
      });

      await service.addStudentToDojo('d1', 'sensei', {
        name: 'Nico',
        email: 'n@d.cl',
        rut: '18.194.675-k',
        password: 'temporal1',
        gradeId: 'g1',
      } as never);

      expect(
        (
          (prisma.user.create.mock.calls as unknown[][])[0][0] as {
            data: unknown;
          }
        ).data,
      ).toMatchObject({
        rut: '18194675-K',
      });
    });

    it('refuses an invalid RUT', async () => {
      await expect(
        service.addStudentToDojo('d1', 'sensei', {
          name: 'N',
          email: 'n@d.cl',
          rut: '18.194.675-1',
          gradeId: 'g1',
        } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('refuses a RUT that already belongs to another account without revealing its email', async () => {
      users(null, { id: 'other', email: 'raul@gmail.com' });

      const attempt = service.addStudentToDojo('d1', 'sensei', {
        name: 'R',
        email: 'nuevo@d.cl',
        rut: '18194675-K',
        gradeId: 'g1',
      } as never);
      await expect(attempt).rejects.toBeInstanceOf(ConflictException);
      await expect(attempt).rejects.not.toThrow(/ra\*|gmail/);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('refuses an email already registered with a different RUT', async () => {
      users({
        id: 'p',
        email: 'p@d.cl',
        name: 'P',
        role: UserRole.STUDENT,
        rut: '11111111-1',
      });

      await expect(
        service.addStudentToDojo('d1', 'sensei', {
          name: 'P',
          email: 'p@d.cl',
          rut: '18194675-K',
          gradeId: 'g1',
        } as never),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('fills in the RUT of a student of this school that had none', async () => {
      users({
        id: 'p',
        email: 'p@d.cl',
        name: 'P',
        role: UserRole.STUDENT,
        rut: null,
      });
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.STUDENT,
      });
      prisma.user.update.mockResolvedValue({
        id: 'p',
        email: 'p@d.cl',
        name: 'P',
        role: UserRole.STUDENT,
      });

      await service.addStudentToDojo('d1', 'sensei', {
        name: 'Otro',
        email: 'p@d.cl',
        rut: '18194675-K',
        gradeId: 'g1',
      } as never);

      expect(prisma.user.update).toHaveBeenCalledWith(
        matching.objectContaining({ data: { rut: '18194675-K' } }),
      );
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
    });

    it('lets a school enroll a guardian who only follows children there', async () => {
      users({
        id: 'mom',
        email: 'm@d.cl',
        name: 'Carla',
        role: UserRole.GUARDIAN,
        rut: null,
      });
      prisma.guardianLink.findMany.mockResolvedValue([{ dojoId: 'd1' }]);
      prisma.user.update.mockResolvedValue({
        id: 'mom',
        email: 'm@d.cl',
        name: 'Carla',
        role: UserRole.STUDENT,
      });

      await service.addStudentToDojo('d1', 'sensei', {
        name: 'Carla',
        email: 'm@d.cl',
        rut: '18194675-K',
        gradeId: 'g1',
      } as never);

      expect(prisma.user.update).toHaveBeenCalledWith(
        matching.objectContaining({
          data: { rut: '18194675-K', role: UserRole.STUDENT },
        }),
      );
      expect(prisma.dojoMembership.create).toHaveBeenCalledWith({
        data: { userId: 'mom', dojoId: 'd1', role: DojoRole.STUDENT },
      });
    });

    it.each([
      ['a professor of another school', { role: UserRole.PROFESSOR }, []],
      [
        'a guardian who also follows children elsewhere',
        { role: UserRole.GUARDIAN },
        [{ dojoId: 'd1' }, { dojoId: 'd2' }],
      ],
    ])(
      'refuses to attach %s whose account has no RUT',
      async (_label, account, links) => {
        users({ id: 'x', email: 'x@d.cl', name: 'X', rut: null, ...account });
        prisma.guardianLink.findMany.mockResolvedValue(links);

        await expect(
          service.addStudentToDojo('d1', 'sensei', {
            name: 'X',
            email: 'x@d.cl',
            rut: '18194675-K',
            gradeId: 'g1',
          } as never),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(prisma.user.update).not.toHaveBeenCalled();
        expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
      },
    );

    it('never demotes a professor or instructor of this school to student', async () => {
      users({
        id: 'p',
        email: 'p@d.cl',
        name: 'Pablo',
        role: UserRole.PROFESSOR,
        rut: '18194675-K',
      });
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.PROFESSOR,
      });

      await expect(
        service.addStudentToDojo('d1', 'sensei', {
          name: 'Pablo',
          email: 'p@d.cl',
          rut: '18194675-K',
          gradeId: 'g1',
        } as never),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.dojoMembership.upsert).not.toHaveBeenCalled();
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
    });

    it('refuses the accounts of the example school', async () => {
      await expect(
        service.addStudentToDojo('d1', 'sensei', {
          name: 'Camila',
          email: 'alumno@demo.dojirapp.cl',
          rut: '18194675-K',
          gradeId: 'g1',
        } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
    });
  });

  describe('assignGradeToStudent', () => {
    it('only changes the grade of a student of this school', async () => {
      authz.assertStudentInDojo.mockRejectedValue(new ConflictException('no'));

      await expect(
        service.assignGradeToStudent('sensei', 'd1', 'outsider', 'g1'),
      ).rejects.toThrow('no');
      expect(prisma.dojo.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('sendPasswordLink', () => {
    it('does not send an invitation until the student has a RUT', async () => {
      passwordTokens.mailEnabled = true;
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.STUDENT,
        dojo: { name: 'Centro' },
        user: {
          id: 's',
          email: 's@d.cl',
          name: 'S',
          role: UserRole.STUDENT,
          rut: null,
        },
      });
      prisma.refreshToken.count.mockResolvedValue(0);

      await expect(
        service.sendPasswordLink('d1', 'sensei', 's'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(passwordTokens.sendInvite).not.toHaveBeenCalled();
    });
  });

  describe('importStudents', () => {
    const row = (
      n: number,
      extra: Partial<{ email: string; rut: string }> = {},
    ) => ({
      name: `Alumno ${n}`,
      email: `a${n}@d.cl`,
      rut: `1000000${n}-${n}`,
      gradeId: '00000000-0000-4000-8000-000000000001',
      ...extra,
    });

    beforeEach(() => {
      passwordTokens.mailEnabled = true;
      passwordTokens.assertSchoolCanInvite.mockResolvedValue(undefined);
      passwordTokens.sendInvite.mockResolvedValue(true);
      prisma.dojo.findUnique.mockResolvedValue({ name: 'Centro' });
      prisma.user.findUnique.mockResolvedValue(null);
    });

    it('reports each row and keeps going after a bad one', async () => {
      const add = jest
        .spyOn(service, 'addStudentToDojo')
        .mockResolvedValueOnce({
          id: 'u1',
          email: 'a1@d.cl',
          name: 'Alumno 1',
          role: UserRole.STUDENT,
          invitation: 'pending',
        })
        .mockRejectedValueOnce(
          new ConflictException('Ese RUT ya está en otra cuenta'),
        )
        .mockResolvedValueOnce({
          id: 'u3',
          email: 'a3@d.cl',
          name: 'Alumno 3',
          role: UserRole.STUDENT,
          invitation: null,
        });

      const result = await service.importStudents('d1', 'sensei', {
        rows: [row(1), row(2), row(3)],
        sendInvites: false,
        tutorOk: true,
      });

      expect(add).toHaveBeenCalledTimes(3);
      expect((add.mock.calls as unknown[][])[0][3]).toEqual({
        deferInvite: true,
      });
      expect(result.results).toEqual([
        { index: 0, status: 'created' },
        {
          index: 1,
          status: 'error',
          message: 'Ese RUT ya está en otra cuenta',
        },
        { index: 2, status: 'enrolled' },
      ]);
      expect(result.invitesQueued).toBe(0);
      expect(passwordTokens.sendInvite).not.toHaveBeenCalled();
    });

    it('skips repeated rows and students already in the school', async () => {
      const add = jest.spyOn(service, 'addStudentToDojo').mockResolvedValue({
        id: 'u1',
        email: 'a1@d.cl',
        name: 'Alumno 1',
        role: UserRole.STUDENT,
        invitation: 'pending',
      });
      prisma.user.findUnique.mockImplementation(
        ({ where }: { where: { email?: string } }) =>
          Promise.resolve(
            where.email === 'a4@d.cl'
              ? { dojoMemberships: [{ role: DojoRole.STUDENT }] }
              : null,
          ),
      );

      const result = await service.importStudents('d1', 'sensei', {
        rows: [row(1), row(1, { email: 'A1@d.cl', rut: '18194675-K' }), row(4)],
        sendInvites: false,
        tutorOk: true,
      });

      expect(add).toHaveBeenCalledTimes(1);
      expect(result.results.map((r) => r.status)).toEqual([
        'created',
        'error',
        'already',
      ]);
    });

    it('queues one invitation per new account when asked', async () => {
      jest.spyOn(service, 'addStudentToDojo').mockResolvedValue({
        id: 'u1',
        email: 'a1@d.cl',
        name: 'Alumno 1',
        role: UserRole.STUDENT,
        invitation: 'pending',
      });
      const result = await service.importStudents('d1', 'sensei', {
        rows: [row(1)],
        sendInvites: true,
        tutorOk: true,
      });
      expect(result.invitesQueued).toBe(1);
      await new Promise((resolve) => setImmediate(resolve));
      expect(passwordTokens.sendInvite).toHaveBeenCalledWith(
        { id: 'u1', email: 'a1@d.cl', name: 'Alumno 1' },
        'Centro',
      );
    });

    it('needs a school with a confirmed email', async () => {
      passwordTokens.assertSchoolCanInvite.mockRejectedValue(
        new ForbiddenException('Confirma tu correo'),
      );
      const add = jest.spyOn(service, 'addStudentToDojo');
      await expect(
        service.importStudents('d1', 'sensei', {
          rows: [row(1)],
          sendInvites: true,
          tutorOk: true,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(add).not.toHaveBeenCalled();
    });
  });

  describe('setStudentRut', () => {
    it('saves a valid RUT for a student of the school', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.STUDENT,
      });
      users(null, null);

      await expect(
        service.setStudentRut('d1', 'sensei', 's', '18.194.675-K'),
      ).resolves.toEqual({ rut: '18194675-K' });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 's' },
        data: { rut: '18194675-K' },
      });
    });

    it('refuses a RUT used by another account', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.STUDENT,
      });
      users(null, { id: 'other', email: 'otra@d.cl' });

      await expect(
        service.setStudentRut('d1', 'sensei', 's', '18194675-K'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('does not let a school change the RUT of a student who also trains elsewhere', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.STUDENT,
      });
      prisma.dojoMembership.count.mockResolvedValue(1);
      users({ rut: '11111111-1' }, null);

      await expect(
        service.setStudentRut('d1', 'sensei', 's', '18194675-K'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('lets the only school of the student correct the RUT', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.STUDENT,
      });
      users({ rut: '11111111-1' }, null);

      await expect(
        service.setStudentRut('d1', 'sensei', 's', '18194675-K'),
      ).resolves.toEqual({ rut: '18194675-K' });
    });
  });
});
