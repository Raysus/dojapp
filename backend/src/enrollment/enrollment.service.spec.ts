import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import type { Prisma } from '@prisma/client';
import { matching } from '../../test/matchers';
import { AuthorizationService } from '../authorization/authorization.service';
import { ScopedAccessService } from '../authorization/scoped-access.service';
import { PasswordTokensService } from '../auth/password-tokens.service';
import { BillingService } from '../billing/billing.service';
import {
  CONSENT_KINDS,
  CONSENT_VERSION,
  CONSENT_VERSIONS,
  consentText,
} from '../consents/consents.catalog';
import { MailService, type MailMessage } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { EnrollmentService } from './enrollment.service';
import type { EnrollmentDto } from './enrollment.dto';

type RequestRow = Prisma.EnrollmentRequestGetPayload<{
  include: { dojo: true };
}>;
const decisions = () =>
  CONSENT_KINDS.map((kind) => ({
    kind,
    granted: kind !== 'IMAGE_USE',
    version: CONSENT_VERSIONS[kind],
    textSnapshot: consentText(kind),
  }));
const input = (): EnrollmentDto => ({
  studentName: ' Alumno QA ',
  studentRut: '18.194.675-k',
  birthDate: '2016-01-01',
  accessMode: 'MANAGED',
  contactName: ' Responsable QA ',
  contactEmail: ' ADULT@example.test ',
  contactPhone: '+56 9 1234 5678',
  relation: ' Madre ',
  forChild: true,
  adultResponsible: true,
  emergencyName: ' Emergencia QA ',
  emergencyPhone: '+56 9 8765 4321',
  medicalNotes: ' Dato sensible QA ',
  decisions: CONSENT_KINDS.map((kind) => ({
    kind,
    granted: kind !== 'IMAGE_USE',
  })),
  consentVersion: CONSENT_VERSION,
  acceptTerms: true,
});

// Only fields read by the service are supplied by these database doubles.
function requestRow(overrides: Partial<Omit<RequestRow, 'dojo'>> = {}) {
  return {
    id: 'request',
    dojoId: 'dojo',
    studentName: 'Alumno QA',
    studentRut: '18194675-K',
    birthDate: new Date('2016-01-01'),
    studentEmail: null,
    accessMode: 'MANAGED' as const,
    contactName: 'Responsable QA',
    contactEmail: 'adult@example.test',
    contactPhone: '912345678',
    relation: 'Madre',
    forChild: true,
    emergencyName: 'Emergencia QA',
    emergencyPhone: '987654321',
    medicalNotes: 'Dato sensible QA',
    decisions: decisions(),
    status: 'PENDING_REVIEW',
    tokenHash: 'stored-digest',
    tokenExpiresAt: new Date('2026-10-25T00:00:00Z'),
    verifiedAt: new Date('2026-10-22T00:00:00Z'),
    studentId: null,
    reviewedById: null,
    reviewedAt: null,
    reviewNote: null,
    createdAt: new Date('2026-10-21T00:00:00Z'),
    reviewStage: 'READY',
    trialDate: null,
    trialSlotId: null,
    trialReservedAt: null,
    stageNote: null,
    stageUpdatedAt: null,
    ...overrides,
    dojo: { name: 'Escuela QA', styleId: 'style', enrollmentOpen: true },
  };
}

describe('EnrollmentService', () => {
  let service: EnrollmentService;
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    dojo: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },
    enrollmentRequest: {
      count: jest.fn(),
      create: jest.fn<
        Promise<{ id: string; studentName: string }>,
        [{ data: Prisma.EnrollmentRequestUncheckedCreateInput }]
      >(),
      delete: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    enrollmentRequirement: { findMany: jest.fn() },
    enrollmentDocument: { count: jest.fn(), findFirst: jest.fn() },
    dojoMembership: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    grade: { findUnique: jest.fn() },
    guardianLink: { findMany: jest.fn(), create: jest.fn() },
    auditEvent: { create: jest.fn() },
    studentGrade: { create: jest.fn() },
    userStyle: { upsert: jest.fn() },
    gradePromotion: { create: jest.fn() },
    studentProfile: { create: jest.fn() },
    consentRecord: { createMany: jest.fn() },
  };
  const authz = { assertProfessorInDojo: jest.fn() };
  const scoped = { assertAcademic: jest.fn() };
  const mail = {
    enabled: true,
    send: jest.fn<Promise<boolean>, [MailMessage]>(),
  };
  const tokens = { assertSchoolCanInvite: jest.fn(), sendInvite: jest.fn() };
  const billing = { assertCanAddStudentSeat: jest.fn() };
  const adult = {
    id: 'adult',
    email: 'adult@example.test',
    name: 'Responsable QA',
    role: 'GUARDIAN',
    birthDate: new Date('1990-01-01'),
    accessMode: 'INDEPENDENT',
    rut: null,
  };
  const child = {
    id: 'child',
    name: 'Alumno QA',
    email: 'profile+child@managed.dojirapp.invalid',
    role: 'STUDENT',
    birthDate: new Date('2016-01-01'),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.useFakeTimers({
      now: new Date('2026-10-23T15:00:00Z'),
      doNotFake: ['nextTick', 'setImmediate'],
    });
    mail.enabled = true;
    mail.send.mockResolvedValue(true);
    tokens.sendInvite.mockResolvedValue(true);
    prisma.$transaction.mockImplementation(
      (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.dojo.findUnique.mockResolvedValue({
      id: 'dojo',
      name: 'Escuela QA',
      slug: 'escuela-qa',
      styleId: 'style',
      enrollmentOpen: true,
    });
    prisma.enrollmentRequirement.findMany.mockResolvedValue([]);
    prisma.enrollmentDocument.count.mockResolvedValue(0);
    prisma.enrollmentRequest.count.mockResolvedValue(0);
    prisma.enrollmentRequest.create.mockResolvedValue({
      id: 'request',
      studentName: 'Alumno QA',
    });
    prisma.enrollmentRequest.findUnique.mockResolvedValue(requestRow());
    prisma.enrollmentRequest.findFirst.mockResolvedValue(requestRow());
    prisma.enrollmentRequest.updateMany.mockResolvedValue({ count: 1 });
    prisma.dojoMembership.findMany.mockResolvedValue([]);
    prisma.guardianLink.findMany.mockResolvedValue([]);
    prisma.grade.findUnique.mockResolvedValue({
      id: 'grade',
      styleId: 'style',
    });
    prisma.user.findUnique.mockResolvedValueOnce(adult).mockResolvedValue(null);
    prisma.user.create.mockResolvedValue(child);
    const module = await Test.createTestingModule({
      providers: [
        EnrollmentService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: authz },
        { provide: MailService, useValue: mail },
        { provide: PasswordTokensService, useValue: tokens },
        { provide: BillingService, useValue: billing },
        { provide: ScopedAccessService, useValue: scoped },
      ],
    }).compile();
    service = module.get(EnrollmentService);
  });
  afterEach(() => jest.useRealTimers());

  it.each([null, { enrollmentOpen: false }])(
    'does not expose forms for missing or closed schools (%j)',
    async (school) => {
      prisma.dojo.findUnique.mockResolvedValue(school);
      await expect(service.form('escuela-qa')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.enrollmentRequirement.findMany).not.toHaveBeenCalled();
    },
  );
  it('exposes only public requirements and current consent definitions', async () => {
    await expect(service.form('escuela-qa')).resolves.toMatchObject({
      name: 'Escuela QA',
      consentVersion: CONSENT_VERSION,
    });
    expect(prisma.enrollmentRequirement.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        select: { id: true, title: true, required: true, expiryRequired: true },
      }),
    );
  });
  it('silently discards the honeypot without sending or reserving a request', async () => {
    await expect(
      service.submit('escuela-qa', { ...input(), website: 'spam' }),
    ).resolves.toEqual({ ok: true });
    expect(prisma.enrollmentRequest.create).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });
  it('refuses submissions while mail is unavailable', async () => {
    mail.enabled = false;
    await expect(service.submit('escuela-qa', input())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(prisma.enrollmentRequest.create).not.toHaveBeenCalled();
  });
  it('requires a verified school before sending invitations', async () => {
    tokens.assertSchoolCanInvite.mockRejectedValue(
      new ForbiddenException('Unverified school'),
    );
    await expect(service.submit('escuela-qa', input())).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.enrollmentRequest.create).not.toHaveBeenCalled();
  });
  it.each<{ label: string; patch: Partial<EnrollmentDto> }>([
    { label: 'blank name', patch: { studentName: ' ' } },
    { label: 'missing guardian relationship', patch: { relation: ' ' } },
    { label: 'invalid telephone', patch: { contactPhone: '123' } },
    { label: 'future birth date', patch: { birthDate: '2027-01-01' } },
    { label: 'implausible birth date', patch: { birthDate: '1899-01-01' } },
    { label: 'invalid RUT', patch: { studentRut: '123' } },
    {
      label: 'managed email',
      patch: { contactEmail: 'profile+x@managed.dojirapp.invalid' },
    },
    {
      label: 'minor registering independently',
      patch: { forChild: false, accessMode: 'INDEPENDENT' },
    },
    {
      label: 'guardian requesting independent access',
      patch: { accessMode: 'INDEPENDENT' },
    },
    {
      label: 'shared access without student email',
      patch: { accessMode: 'SHARED' },
    },
    {
      label: 'shared access with guardian email',
      patch: { accessMode: 'SHARED', studentEmail: 'adult@example.test' },
    },
    {
      label: 'missing consent',
      patch: { decisions: input().decisions.slice(1) },
    },
    {
      label: 'duplicate consent',
      patch: {
        decisions: [
          input().decisions[0],
          input().decisions[0],
          input().decisions[2],
        ],
      },
    },
    {
      label: 'denied required consent',
      patch: {
        decisions: input().decisions.map((d) => ({ ...d, granted: false })),
      },
    },
  ])('rejects $label before persistence', async ({ patch }) => {
    await expect(
      service.submit('escuela-qa', { ...input(), ...patch }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.enrollmentRequest.create).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });
  it('limits repeated requests to the same normalized email', async () => {
    prisma.enrollmentRequest.count.mockResolvedValue(5);
    await expect(service.submit('escuela-qa', input())).rejects.toThrow(
      'Espera una hora',
    );
    expect(prisma.enrollmentRequest.count).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({
          contactEmail: 'adult@example.test',
        }),
      }),
    );
    expect(prisma.enrollmentRequest.create).not.toHaveBeenCalled();
  });
  it('stores a digest and immutable consent texts while mailing the raw verification link', async () => {
    await expect(service.submit('escuela-qa', input())).resolves.toEqual({
      ok: true,
    });
    const { data } = prisma.enrollmentRequest.create.mock.calls[0][0];
    expect(data).toMatchObject({
      studentName: 'Alumno QA',
      studentRut: '18194675-K',
      contactEmail: 'adult@example.test',
      relation: 'Madre',
      decisions: decisions(),
    });
    const message = mail.send.mock.calls[0][0];
    const raw = new URL(
      message.html.match(
        /https?:[^"\s<>]+\/inscripcion\/verificar\?token=[^"\s<>]+/,
      )![0],
    ).searchParams.get('token')!;
    expect(data.tokenHash).toBe(createHash('sha256').update(raw).digest('hex'));
    expect(data.tokenHash).not.toBe(raw);
    expect(data.tokenExpiresAt).toEqual(new Date('2026-10-25T15:00:00Z'));
    expect(message.html).not.toContain('Dato sensible QA');
    expect(message.html).not.toContain('18194675-K');
  });
  it('removes an unusable request when sending the verification fails', async () => {
    mail.send.mockResolvedValue(false);
    await expect(service.submit('escuela-qa', input())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(prisma.enrollmentRequest.delete).toHaveBeenCalledWith({
      where: { id: 'request' },
    });
  });
  it.each([
    null,
    requestRow({ tokenExpiresAt: new Date('2026-10-22') }),
    requestRow({ tokenExpiresAt: null }),
    requestRow({ status: 'APPROVED' }),
    requestRow({ status: 'REJECTED' }),
  ])(
    'rejects expired, missing or consumed verification links (%#)',
    async (row) => {
      prisma.enrollmentRequest.findUnique.mockResolvedValue(row);
      await expect(service.verify('raw-token')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.enrollmentRequest.updateMany).not.toHaveBeenCalled();
    },
  );
  it('does not expose token digests or private medical details when inspecting a link', async () => {
    const view = await service.inspect('raw-token');
    expect(view).toMatchObject({
      studentName: 'Alumno QA',
      schoolName: 'Escuela QA',
      alreadyVerified: true,
    });
    expect(view).not.toHaveProperty('tokenHash');
    expect(view).not.toHaveProperty('medicalNotes');
  });
  it('does not notify staff twice for an already verified request', async () => {
    await expect(service.verify('raw-token')).resolves.toEqual({ ok: true });
    expect(prisma.enrollmentRequest.updateMany).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });
  it.each([0, 1])(
    'only the successful verification transition notifies staff (updated=%i)',
    async (count) => {
      prisma.enrollmentRequest.findUnique.mockResolvedValue(
        requestRow({ verifiedAt: null, status: 'PENDING_EMAIL' }),
      );
      prisma.enrollmentRequest.updateMany.mockResolvedValue({ count });
      prisma.dojoMembership.findMany.mockResolvedValue([
        { user: { email: 'teacher@example.test' } },
      ]);
      await service.verify('raw-token');
      expect(prisma.enrollmentRequest.updateMany).toHaveBeenCalledWith({
        where: { id: 'request', status: 'PENDING_EMAIL', verifiedAt: null },
        data: { status: 'PENDING_REVIEW', verifiedAt: matching.any(Date) },
      });
      expect(mail.send).toHaveBeenCalledTimes(count);
      if (count)
        expect(JSON.stringify(mail.send.mock.calls)).not.toContain(
          'Dato sensible QA',
        );
    },
  );

  describe('delegated enrollment', () => {
    it('lists only verified applications in the assigned school using a cursor', async () => {
      const verifiedAt = new Date('2026-10-22T00:00:00Z');
      prisma.enrollmentRequest.findMany.mockResolvedValue(
        Array.from({ length: 51 }, (_, index) => ({
          id: `request-${index}`,
          studentName: 'Alumno QA',
          reviewStage: 'TRIAL',
          stageUpdatedAt: null,
          trialDate: verifiedAt,
          trialReservedAt: verifiedAt,
          verifiedAt,
        })),
      );
      const page = await service.listDelegated('dojo', 'reviewer', 'previous');
      expect(scoped.assertAcademic).toHaveBeenCalledWith(
        'reviewer',
        'dojo',
        'enrollments.read',
        prisma,
      );
      expect(prisma.enrollmentRequest.findMany).toHaveBeenCalledWith({
        where: {
          dojoId: 'dojo',
          status: 'PENDING_REVIEW',
          verifiedAt: { not: null },
          id: { gt: 'previous' },
        },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          studentName: true,
          reviewStage: true,
          stageUpdatedAt: true,
          trialDate: true,
          trialReservedAt: true,
          verifiedAt: true,
        },
        take: 51,
      });
      expect(page.items).toHaveLength(50);
      expect(page.items[0]).toEqual({
        id: 'request-0',
        name: 'Alumno QA',
        reviewStage: 'TRIAL',
        stageUpdatedAt: null,
        trialDate: verifiedAt,
        trialReserved: true,
        verifiedAt,
      });
      expect(page.next).toBe('request-49');
    });

    it('denies delegated changes before accessing the application', async () => {
      scoped.assertAcademic.mockRejectedValue(new ForbiddenException());
      await expect(
        service.updateDelegatedStage('dojo', 'request', 'reviewer', {
          stage: 'DOCUMENTS',
          expectedStageUpdatedAt: null,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.enrollmentRequest.findFirst).not.toHaveBeenCalled();
    });

    it('records a delegated stage change and leaves the professor note intact', async () => {
      const change = {
        stage: 'DOCUMENTS' as const,
        expectedStageUpdatedAt: null,
      };
      await expect(
        service.updateDelegatedStage('dojo', 'request', 'reviewer', change),
      ).resolves.toEqual({ ok: true });
      expect(scoped.assertAcademic).toHaveBeenCalledWith(
        'reviewer',
        'dojo',
        'enrollments.stage.write',
        prisma,
      );
      expect(prisma.enrollmentRequest.update).toHaveBeenCalledWith({
        where: { id: 'request' },
        data: {
          reviewStage: 'DOCUMENTS',
          trialDate: null,
          stageUpdatedAt: new Date(),
        },
      });
      expect(prisma.auditEvent.create).toHaveBeenCalledWith({
        data: {
          dojoId: 'dojo',
          actorId: 'reviewer',
          entity: 'ENROLLMENT',
          entityId: 'request',
          action: 'ENROLLMENT_STAGE',
          summary: 'Etapa de inscripción: DOCUMENTS',
        },
      });
    });

    it('rejects an outdated snapshot before saving or auditing', async () => {
      prisma.enrollmentRequest.findFirst.mockResolvedValue(
        requestRow({ stageUpdatedAt: new Date() }),
      );
      await expect(
        service.updateDelegatedStage('dojo', 'request', 'reviewer', {
          stage: 'DOCUMENTS',
          expectedStageUpdatedAt: null,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.enrollmentRequest.update).not.toHaveBeenCalled();
      expect(prisma.auditEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('review and readiness', () => {
    const approve = { status: 'APPROVED' as const, gradeId: 'grade' };
    it('checks the professor before starting a review transaction', async () => {
      authz.assertProfessorInDojo.mockRejectedValue(new ForbiddenException());
      await expect(
        service.review('dojo', 'request', 'outsider', approve),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
    it.each([
      requestRow({ verifiedAt: null }),
      requestRow({ status: 'PENDING_EMAIL' }),
      requestRow({ reviewStage: 'NEW' }),
      requestRow({
        decisions: decisions().map((d) => ({ ...d, version: 'old' })),
      }),
      requestRow({
        decisions: decisions().map((d) => ({ ...d, granted: false })),
      }),
    ])(
      'refuses approval before readiness, verification and current consent (%#)',
      async (row) => {
        prisma.enrollmentRequest.findFirst.mockResolvedValue(row);
        await expect(
          service.review('dojo', 'request', 'teacher', approve),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
        expect(tokens.sendInvite).not.toHaveBeenCalled();
      },
    );
    it('refuses a grade belonging to another style', async () => {
      prisma.grade.findUnique.mockResolvedValue({
        id: 'grade',
        styleId: 'other',
      });
      await expect(
        service.review('dojo', 'request', 'teacher', approve),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
    });
    it.each(['readiness', 'approval'])(
      'requires accepted current mandatory documents at %s',
      async (operation) => {
        prisma.enrollmentRequirement.findMany.mockResolvedValue([
          { id: 'requirement', title: 'Certificado QA', expiryRequired: true },
        ]);
        const result =
          operation === 'readiness'
            ? service.updateStage('dojo', 'request', 'teacher', {
                stage: 'READY',
              })
            : service.review('dojo', 'request', 'teacher', approve);
        await expect(result).rejects.toThrow(
          'Falta un documento aceptado y vigente',
        );
        expect(prisma.enrollmentRequest.update).not.toHaveBeenCalled();
        expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
      },
    );
    it('refuses approval with pending or expired attached documents', async () => {
      prisma.enrollmentDocument.count.mockResolvedValue(1);
      await expect(
        service.review('dojo', 'request', 'teacher', approve),
      ).rejects.toThrow('documentos adjuntos');
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
    });
    it('requires an existing student to have a verified family relationship', async () => {
      prisma.user.findUnique
        .mockReset()
        .mockResolvedValueOnce(adult)
        .mockResolvedValueOnce(child);
      await expect(
        service.review('dojo', 'request', 'teacher', approve),
      ).rejects.toThrow('ya tiene un perfil');
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
    });
    it('does not enroll a student when the school has no remaining seats', async () => {
      billing.assertCanAddStudentSeat.mockRejectedValue(
        new ForbiddenException('Sin cupos'),
      );
      await expect(
        service.review('dojo', 'request', 'teacher', approve),
      ).rejects.toThrow('Sin cupos');
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
      expect(tokens.sendInvite).not.toHaveBeenCalled();
    });
    it('approves a managed child with guardian access, current consents and a private school profile', async () => {
      await expect(
        service.review('dojo', 'request', 'teacher', approve),
      ).resolves.toEqual({ ok: true, studentId: 'child', invitation: null });
      expect(billing.assertCanAddStudentSeat).toHaveBeenCalledWith(
        'dojo',
        'child',
        prisma,
      );
      expect(prisma.user.create).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({
            accessMode: 'MANAGED',
            email: matching.stringMatching(
              /^profile\+.+@managed\.dojirapp\.invalid$/,
            ),
          }),
        }),
      );
      expect(prisma.guardianLink.create).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({
            guardianId: 'adult',
            studentId: 'child',
            paymentResponsible: true,
          }),
        }),
      );
      expect(prisma.consentRecord.createMany).toHaveBeenCalledWith({
        data: decisions().map((d) => ({
          ...d,
          userId: 'child',
          dojoId: 'dojo',
          source: 'GUARDIAN',
          recordedById: 'adult',
          signerName: 'Responsable QA',
          signerIsGuardian: true,
          createdAt: new Date('2026-10-22'),
        })),
      });
      expect(prisma.studentProfile.create).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({ medicalNotes: 'Dato sensible QA' }),
        }),
      );
      expect(prisma.enrollmentRequest.update).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({
            status: 'APPROVED',
            tokenHash: null,
            medicalNotes: null,
          }),
        }),
      );
      expect(tokens.sendInvite).not.toHaveBeenCalled();
    });
    it('does not duplicate enrollment or invitations when approval is retried', async () => {
      prisma.enrollmentRequest.findFirst.mockResolvedValue(
        requestRow({
          status: 'APPROVED',
          reviewedAt: new Date(),
          studentId: 'child',
        }),
      );
      await expect(
        service.review('dojo', 'request', 'teacher', approve),
      ).resolves.toEqual({ ok: true, studentId: 'child', invitation: null });
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
      expect(mail.send).not.toHaveBeenCalled();
      expect(tokens.sendInvite).not.toHaveBeenCalled();
    });
    it('records rejection and invalidates the link without creating accounts or memberships', async () => {
      await expect(
        service.review('dojo', 'request', 'teacher', {
          status: 'REJECTED',
          note: ' Revisar después ',
        }),
      ).resolves.toMatchObject({ ok: true, studentId: null });
      expect(prisma.enrollmentRequest.update).toHaveBeenCalledWith({
        where: { id: 'request' },
        data: {
          status: 'REJECTED',
          reviewedAt: matching.any(Date),
          reviewedById: 'teacher',
          reviewNote: 'Revisar después',
          tokenHash: null,
        },
      });
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.dojoMembership.create).not.toHaveBeenCalled();
    });
    it('cannot alter another school request', async () => {
      prisma.enrollmentRequest.findFirst.mockResolvedValue(null);
      await expect(
        service.review('dojo', 'request', 'teacher', approve),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.enrollmentRequest.findFirst).toHaveBeenCalledWith(
        matching.objectContaining({ where: { id: 'request', dojoId: 'dojo' } }),
      );
    });
    it('records readiness only after checking the current consents and documents', async () => {
      await expect(
        service.updateStage('dojo', 'request', 'teacher', {
          stage: 'READY',
          note: ' Todo listo ',
        }),
      ).resolves.toEqual({ ok: true });
      expect(prisma.enrollmentRequest.update).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({
            reviewStage: 'READY',
            stageNote: 'Todo listo',
          }),
        }),
      );
      expect(prisma.auditEvent.create).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({
            action: 'ENROLLMENT_STAGE',
            actorId: 'teacher',
          }),
        }),
      );
    });
    it('cannot move a reserved trial to a different date without checking capacity', async () => {
      prisma.enrollmentRequest.findFirst.mockResolvedValue(
        requestRow({
          trialReservedAt: new Date(),
          trialDate: new Date('2026-10-24'),
        }),
      );
      await expect(
        service.updateStage('dojo', 'request', 'teacher', {
          stage: 'TRIAL',
          trialDate: '2026-10-25',
        }),
      ).rejects.toThrow('comprobar el cupo');
      expect(prisma.enrollmentRequest.update).not.toHaveBeenCalled();
    });
  });
});
