import {
  activeFunctionWhere,
  assertFunctionAccount,
} from '../school-functions/function-access';
import { guardianManaged } from '../authorization/student-access';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuthService } from '../auth/auth.service';
import { PasswordTokensService } from '../auth/password-tokens.service';
import { MailService } from '../mail/mail.service';
import { emailChangedEmail } from '../mail/mail.templates';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

const AVATAR_MAX_BYTES = 80_000;
const AVATAR_SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 4).toString('hex') === '89504e47',
  'image/webp': (b) =>
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP',
};

type PersonalRow = {
  phone: string | null;
  birthDate: Date | null;
  commune: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
};

function profileOf(row: PersonalRow) {
  return {
    phone: row.phone,
    birthDate: row.birthDate ? row.birthDate.toISOString().slice(0, 10) : null,
    commune: row.commune,
    emergencyName: row.emergencyName,
    emergencyPhone: row.emergencyPhone,
  };
}

function personalDataFrom(dto: UpdateProfileDto): Partial<PersonalRow> {
  const out: Partial<PersonalRow> = {};
  const text = (value: string | undefined) => {
    if (value === undefined) return undefined;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  };
  for (const key of [
    'phone',
    'commune',
    'emergencyName',
    'emergencyPhone',
  ] as const) {
    const value = text(dto[key]);
    if (value !== undefined) out[key] = value;
  }
  const birth = text(dto.birthDate);
  if (birth !== undefined) {
    if (birth === null) {
      out.birthDate = null;
    } else {
      const date = new Date(`${birth}T00:00:00Z`);
      const year = date.getUTCFullYear();
      if (Number.isNaN(date.getTime()) || year < 1900 || date > new Date()) {
        throw new BadRequestException('Fecha de nacimiento inválida');
      }
      out.birthDate = date;
    }
  }
  return out;
}

function parseAvatar(dataUrl: string) {
  const match =
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new BadRequestException('La foto debe ser JPG, PNG o WebP');
  const data = Buffer.from(match[2], 'base64');
  if (!data.length || data.length > AVATAR_MAX_BYTES) {
    throw new BadRequestException('La foto es muy pesada');
  }
  if (!AVATAR_SIGNATURES[match[1]](data)) {
    throw new BadRequestException('El archivo no es una imagen válida');
  }
  return { mimeType: match[1], data };
}

@Injectable()
export class UsersService {
  constructor(
    private prisma: PrismaService,
    private authService: AuthService,
    private passwordTokens: PasswordTokensService,
    private mail: MailService,
  ) {}

  async createProfessor(data: {
    email: string;
    password: string;
    name: string;
  }) {
    const hashedPassword = await bcrypt.hash(data.password, 10);

    return this.prisma.user.create({
      data: {
        email: data.email,
        password: hashedPassword,
        name: data.name,
        role: UserRole.PROFESSOR,
        mustChangePassword: true,
        emailVerifiedAt: new Date(),
      },
    });
  }

  async findAll() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        processorAgreementAcceptedAt: true,
        processorAgreementVersion: true,
        mustChangePassword: true,
        emailVerifiedAt: true,
        phone: true,
        birthDate: true,
        accessMode: true,
        commune: true,
        emergencyName: true,
        emergencyPhone: true,
        rut: true,
        avatar: { select: { updatedAt: true } },
        dojoMemberships: {
          select: {
            role: true,
            dojo: { select: { id: true, name: true } },
          },
          orderBy: { dojo: { name: 'asc' } },
        },
        studentGrades: {
          select: {
            dojoId: true,
            grade: { select: { id: true, name: true, order: true } },
          },
        },
        _count: { select: { guardianOf: true } },
      },
    });

    if (!user) throw new NotFoundException('Usuario no encontrado');

    const gradeByDojo = new Map(
      user.studentGrades.map((sg) => [sg.dojoId, sg.grade]),
    );

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
      processorAgreementAcceptedAt: user.processorAgreementAcceptedAt,
      processorAgreementVersion: user.processorAgreementVersion,
      mustChangePassword: user.mustChangePassword,
      emailVerified: user.emailVerifiedAt !== null,
      rut: user.rut,
      profile: profileOf(user),
      canEditBirthDate: !guardianManaged(user),
      avatarUpdatedAt: user.avatar?.updatedAt ?? null,
      dojos: user.dojoMemberships.map((m) => ({
        id: m.dojo.id,
        name: m.dojo.name,
        role: m.role,
        grade: gradeByDojo.get(m.dojo.id) ?? null,
      })),
      children: user._count?.guardianOf ?? 0,
    };
  }

  async acceptProcessorAgreement(userId: string, version: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    if (user.role !== UserRole.PROFESSOR && user.role !== UserRole.ADMIN) {
      const functions = await this.prisma.schoolFunctionGrant.count({
        where: activeFunctionWhere(userId),
      });
      const academic = functions
        ? 0
        : await this.prisma.scopedAccessGrant.count({
            where: {
              userId,
              revokedAt: null,
              approvalStatus: 'APPROVED',
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
          });
      if (!functions && !academic)
        throw new BadRequestException(
          'No tienes una función de gestión vigente para firmar este acuerdo.',
        );
      await assertFunctionAccount(this.prisma, userId, false);
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        processorAgreementAcceptedAt: new Date(),
        processorAgreementVersion: version,
      },
      select: {
        processorAgreementAcceptedAt: true,
        processorAgreementVersion: true,
      },
    });

    return { ok: true as const, ...updated };
  }

  async updateMe(userId: string, dto: UpdateProfileDto) {
    const name = dto.name?.trim();
    const email = dto.email?.trim().toLowerCase();
    const personal = personalDataFrom(dto);
    const access = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { birthDate: true, accessMode: true },
    });
    if (guardianManaged(access) && dto.birthDate !== undefined) {
      if (personal.birthDate?.getTime() !== access.birthDate?.getTime())
        throw new BadRequestException(
          'Pide a tu apoderado que contacte a la escuela para corregir la fecha de nacimiento.',
        );
      delete personal.birthDate;
    }

    if (
      name === undefined &&
      email === undefined &&
      !Object.keys(personal).length
    ) {
      throw new BadRequestException('No hay campos para actualizar');
    }

    if (name !== undefined && name.length < 2) {
      throw new BadRequestException(
        'El nombre debe tener al menos 2 caracteres',
      );
    }

    let previous: { email: string; name: string } | null = null;
    if (email) {
      const current = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, name: true, password: true },
      });
      if (current && current.email !== email) {
        // A stolen session must not be enough to take the account over.
        if (!dto.currentPassword) {
          throw new BadRequestException(
            'Para cambiar tu correo, escribe tu contraseña actual.',
          );
        }
        if (!(await bcrypt.compare(dto.currentPassword, current.password))) {
          throw new BadRequestException('La contraseña actual no es correcta.');
        }
        const taken = await this.prisma.user.findFirst({
          where: { email, NOT: { id: userId } },
          select: { id: true },
        });
        if (taken) throw new BadRequestException('Ese correo ya está en uso');
        previous = { email: current.email, name: current.name };
      }
    }
    const emailChanged = previous !== null;

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(emailChanged ? { email, emailVerifiedAt: null } : {}),
        ...personal,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        phone: true,
        birthDate: true,
        commune: true,
        emergencyName: true,
        emergencyPhone: true,
      },
    });
    if (previous) {
      const now = new Date();
      // Links already mailed to the old address must not confirm the new one.
      await this.prisma.passwordToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      });
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
      void this.mail
        .send(
          emailChangedEmail({
            to: previous.email,
            name: previous.name,
            newEmail: updated.email,
          }),
        )
        .catch(() => undefined);
      void this.passwordTokens
        .resendVerification(userId)
        .catch(() => undefined);
    }

    const {
      phone,
      birthDate,
      commune,
      emergencyName,
      emergencyPhone,
      ...user
    } = updated;
    const profile = profileOf({
      phone,
      birthDate,
      commune,
      emergencyName,
      emergencyPhone,
    });
    const tokens = await this.authService.issueTokensForUser(userId);
    return {
      user: {
        ...user,
        profile,
        canEditBirthDate: !guardianManaged({
          accessMode: access.accessMode,
          birthDate,
        }),
      },
      ...tokens,
    };
  }

  async getAvatar(userId: string) {
    const avatar = await this.prisma.userAvatar.findUnique({
      where: { userId },
      select: { mimeType: true, data: true, updatedAt: true },
    });
    if (!avatar) return { dataUrl: null, updatedAt: null };
    return {
      dataUrl: `data:${avatar.mimeType};base64,${Buffer.from(avatar.data).toString('base64')}`,
      updatedAt: avatar.updatedAt,
    };
  }

  async setAvatar(userId: string, dataUrl: string) {
    const image = parseAvatar(dataUrl);
    const saved = await this.prisma.userAvatar.upsert({
      where: { userId },
      update: { mimeType: image.mimeType, data: image.data },
      create: { userId, mimeType: image.mimeType, data: image.data },
      select: { updatedAt: true },
    });
    return { ok: true as const, updatedAt: saved.updatedAt };
  }

  async removeAvatar(userId: string) {
    await this.prisma.userAvatar.deleteMany({ where: { userId } });
    return { ok: true as const };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, password: true },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');

    const ok = await bcrypt.compare(dto.currentPassword, user.password);
    if (!ok) throw new UnauthorizedException('Contraseña actual incorrecta');

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('La nueva contraseña debe ser distinta');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { password: passwordHash, mustChangePassword: false },
    });

    // Keep current session: revoke other refresh tokens only after caller
    // optionally calls logoutOthers. Here we just confirm password change.
    return { ok: true };
  }

  async logoutOtherSessions(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const tokens = await this.authService.issueTokensForUser(userId);
    return { ok: true, ...tokens };
  }

  /** Portabilidad (Ley 21.719): export structured copy of the titular's data. */
  async exportMyData(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        pickupAuthorizations: { include: { collections: true } },
        learningGoals: { include: { reviews: true } },
        examReadiness: true,
        calendarSubscriptions: {
          select: {
            id: true,
            createdAt: true,
            expiresAt: true,
            revokedAt: true,
          },
        },
        workflowPreferences: {
          select: { scope: true, kind: true, payload: true, updatedAt: true },
        },
        schoolFunctions: {
          select: {
            dojoId: true,
            kind: true,
            tournamentId: true,
            tatami: true,
            startDate: true,
            endDate: true,
            revokedAt: true,
            createdAt: true,
          },
        },
        surveyNoticeDispatches: {
          select: {
            surveyId: true,
            kind: true,
            channel: true,
            status: true,
            createdAt: true,
            sentAt: true,
          },
        },
        continuityRecords: {
          select: {
            dojoId: true,
            events: {
              select: {
                kind: true,
                startDate: true,
                endDate: true,
                cancelledFrom: true,
                createdAt: true,
              },
            },
          },
        },
        quickRecords: {
          select: { dojoId: true, kind: true, date: true, createdAt: true },
        },
        enrollmentRenewals: {
          select: {
            decision: true,
            respondedAt: true,
            season: {
              select: {
                dojoId: true,
                title: true,
                startsOn: true,
                endsOn: true,
              },
            },
          },
        },
        announcementPreferences: true,
        announcementDispatches: {
          select: {
            announcementId: true,
            channel: true,
            status: true,
            createdAt: true,
          },
        },
        announcementReceipts: {
          select: { announcementId: true, readAt: true, audienceRole: true },
        },
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        phone: true,
        birthDate: true,
        commune: true,
        emergencyName: true,
        emergencyPhone: true,
        rut: true,
        avatar: { select: { updatedAt: true } },
        instructorCredential: {
          select: {
            grade: true,
            discipline: true,
            awardingBody: true,
            status: true,
            documentName: true,
            documentMime: true,
            documentSize: true,
            documentUploadedAt: true,
            reviewNote: true,
            reviewedAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        dojoMemberships: {
          select: {
            role: true,
            dojo: { select: { id: true, name: true, slug: true } },
          },
        },
        studentGrades: {
          select: {
            createdAt: true,
            dojo: { select: { id: true, name: true } },
            grade: { select: { name: true, order: true } },
          },
        },
        absenceNotices: {
          orderBy: { date: 'desc' },
          take: 500,
          select: {
            date: true,
            slotId: true,
            reason: true,
            status: true,
            reviewNote: true,
            makeupDate: true,
            makeupSlotId: true,
            makeupStatus: true,
            createdAt: true,
            dojo: { select: { id: true, name: true } },
          },
        },
        attendances: {
          orderBy: { date: 'desc' },
          take: 500,
          select: {
            date: true,
            present: true,
            late: true,
            dojo: { select: { id: true, name: true } },
          },
        },
        classPasses: {
          orderBy: { startsOn: 'desc' },
          select: {
            sessions: true,
            startsOn: true,
            endsOn: true,
            revokedAt: true,
            dojo: { select: { id: true, name: true } },
            uses: {
              select: { attendance: { select: { date: true, slotId: true } } },
            },
          },
        },
        eventRegistrations: {
          orderBy: { queuedAt: 'desc' },
          select: {
            status: true,
            queuedAt: true,
            attendedAt: true,
            event: {
              select: {
                title: true,
                date: true,
                dojo: { select: { id: true, name: true } },
              },
            },
          },
        },
        studentContents: {
          where: { completed: true },
          take: 500,
          select: {
            completed: true,
            createdAt: true,
            content: { select: { id: true, title: true, type: true } },
          },
        },
        examCalls: {
          take: 100,
          orderBy: { calledAt: 'desc' },
          select: {
            status: true,
            calledAt: true,
            resolvedAt: true,
            dojo: { select: { id: true, name: true } },
            targetGrade: { select: { name: true } },
          },
        },
        gradePromotions: {
          take: 100,
          orderBy: { promotedAt: 'desc' },
          select: {
            promotedAt: true,
            dojo: { select: { id: true, name: true } },
            fromGrade: { select: { name: true } },
            toGrade: { select: { name: true } },
          },
        },
        orders: {
          take: 100,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            totalCents: true,
            currency: true,
            buyerEmail: true,
            createdAt: true,
            items: {
              select: {
                nameSnapshot: true,
                quantity: true,
                unitPriceCents: true,
              },
            },
          },
        },
        refreshTokens: {
          select: { createdAt: true, expiresAt: true, revokedAt: true },
          take: 50,
          orderBy: { createdAt: 'desc' },
        },
        consentRecords: {
          take: 300,
          orderBy: { createdAt: 'desc' },
          select: {
            kind: true,
            granted: true,
            version: true,
            source: true,
            signerName: true,
            signerIsGuardian: true,
            textSnapshot: true,
            createdAt: true,
            dojo: { select: { id: true, name: true } },
          },
        },
        studentFees: {
          select: {
            dojo: { select: { id: true, name: true } },
            plan: { select: { name: true, amountCents: true } },
            agreement: { select: { name: true, mode: true, value: true } },
          },
        },
        ledgerDues: {
          take: 120,
          orderBy: { occurredOn: 'desc' },
          select: {
            period: true,
            title: true,
            amountCents: true,
            status: true,
            dueOn: true,
            paidOn: true,
            dojo: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!user) throw new NotFoundException('Usuario no encontrado');

    const privacyRequests = await this.prisma.privacyRequest.findMany({
      where: { email: user.email },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        kind: true,
        status: true,
        createdAt: true,
        resolvedAt: true,
        detail: true,
      },
    });

    const theoryAttempts = await this.prisma.examTheoryAttempt.findMany({
      where: {
        OR: [
          { assignment: { studentId: userId } },
          { startedById: userId },
          { submittedById: userId },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: {
        id: true,
        number: true,
        answers: true,
        score: true,
        passed: true,
        supervised: true,
        createdAt: true,
        submittedAt: true,
        assignment: {
          select: {
            id: true,
            callId: true,
            dojoId: true,
            studentId: true,
            snapshot: true,
          },
        },
      },
    });

    return {
      classConfirmations: await this.prisma.classConfirmation.findMany({
        where: { studentId: userId },
        orderBy: { date: 'desc' },
        take: 500,
        select: {
          dojoId: true,
          slotId: true,
          date: true,
          startTime: true,
          attending: true,
          updatedAt: true,
        },
      }),
      classQrArrivals: await this.prisma.classCheckin.findMany({
        where: { studentId: userId },
        orderBy: { createdAt: 'desc' },
        take: 500,
        select: { dojoId: true, slotId: true, date: true, createdAt: true },
      }),
      pushDiagnostics: await this.prisma.pushDiagnostic.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 500,
        select: {
          createdAt: true,
          category: true,
          transport: true,
          state: true,
        },
      }),
      exportedAt: new Date().toISOString(),
      law: 'Ley N° 21.719 — derecho de portabilidad / acceso',
      subject: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt,
        rut: user.rut,
        ...profileOf(user),
        profilePhoto: user.avatar ? { updatedAt: user.avatar.updatedAt } : null,
      },
      workflowPreferences: user.workflowPreferences ?? [],
      schoolFunctions: user.schoolFunctions ?? [],
      surveyNoticeDispatches: user.surveyNoticeDispatches ?? [],
      studentContinuity: user.continuityRecords ?? [],
      enrollmentRenewals: user.enrollmentRenewals ?? [],
      schoolQuickRecordMetadata: user.quickRecords ?? [],
      memberships: user.dojoMemberships,
      grades: user.studentGrades,
      instructorCredential: user.instructorCredential,
      attendance: user.attendances,
      classPasses: user.classPasses ?? [],
      eventRegistrations: user.eventRegistrations ?? [],
      absenceNotices: user.absenceNotices,
      completedContent: user.studentContents,
      examCalls: user.examCalls,
      examTheoryAttempts: theoryAttempts.map(({ assignment, ...attempt }) => {
        const snapshot = assignment.snapshot as {
          title?: string;
          questions?: Array<{ id: string; text: string; options: string[] }>;
        };
        return {
          ...attempt,
          assignment: {
            id: assignment.id,
            callId: assignment.callId,
            dojoId: assignment.dojoId,
            studentId: assignment.studentId,
            title: snapshot.title,
            questions: (snapshot.questions ?? []).map((q) => ({
              id: q.id,
              text: q.text,
              options: q.options,
            })),
          },
        };
      }),
      familySurveyResponses: await this.prisma.familySurveyResponse.findMany({
        where: { actorId: userId },
        orderBy: { submittedAt: 'desc' },
        take: 500,
        select: {
          id: true,
          answers: true,
          submittedAt: true,
          survey: {
            select: {
              id: true,
              dojoId: true,
              title: true,
              questions: true,
              status: true,
            },
          },
        },
      }),
      equipmentMaintenanceActions:
        await this.prisma.stockMaintenanceHistory.findMany({
          where: { actorId: userId },
          orderBy: { createdAt: 'desc' },
          take: 500,
          select: {
            id: true,
            maintenanceId: true,
            action: true,
            note: true,
            changes: true,
            createdAt: true,
          },
        }),
      promotions: user.gradePromotions,
      orders: user.orders,
      sessions: user.refreshTokens,
      consents: user.consentRecords,
      communicationReadReceipts: user.announcementReceipts ?? [],
      calendarSubscriptions: user.calendarSubscriptions ?? [],
      announcementPreferences: user.announcementPreferences ?? [],
      announcementDeliveries: user.announcementDispatches ?? [],
      studentDocuments: await this.prisma.studentDocument.findMany({
        where: { studentId: userId },
        select: {
          id: true,
          dojoId: true,
          name: true,
          mime: true,
          size: true,
          requirementId: true,
          validUntil: true,
          status: true,
          reviewNote: true,
          withdrawnAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      groupChangeRequests: await this.prisma.groupChangeRequest.findMany({
        where: { OR: [{ studentId: userId }, { requestedById: userId }] },
      }),
      studentCareCases: await this.prisma.careCase.findMany({
        where: { studentId: userId },
      }),
      documentNoticePreferences:
        await this.prisma.documentNoticePreference.findMany({
          where: { userId },
          select: { dojoId: true, enabled: true },
        }),
      inventoryAlertPreferences:
        await this.prisma.stockAlertPreference.findMany({
          where: { userId },
          select: { dojoId: true, enabled: true },
        }),
      equipmentLoans: await this.prisma.stockLoan.findMany({
        where: { studentId: userId },
        include: { item: { select: { name: true, dojoId: true } } },
      }),
      pickupAuthorizations: user.pickupAuthorizations ?? [],
      issuedPickupAuthorizations:
        await this.prisma.pickupAuthorization.findMany({
          where: { createdById: userId },
          include: { collections: true },
        }),
      learningGoals: user.learningGoals ?? [],
      examReadiness: user.examReadiness ?? [],
      fees: user.studentFees,
      monthlyFees: user.ledgerDues,
      privacyRequests,
      enrollmentRequests: await this.prisma.enrollmentRequest.findMany({
        where: { OR: [{ contactEmail: user.email }, { studentId: userId }] },
        include: {
          documents: {
            select: {
              id: true,
              name: true,
              mime: true,
              size: true,
              status: true,
              requirementId: true,
              validUntil: true,
              reviewNote: true,
              createdAt: true,
              withdrawnAt: true,
            },
          },
        },
        omit: { tokenHash: true, tokenExpiresAt: true },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    };
  }
}
