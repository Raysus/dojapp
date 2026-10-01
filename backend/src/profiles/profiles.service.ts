import { Injectable } from '@nestjs/common'
import { AuthorizationService } from '../authorization/authorization.service'
import { emptyToNull } from '../events/events.util'
import { parseDay } from '../finance/finance.util'
import { PrismaService } from '../prisma/prisma.service'
import { UpdateStudentProfileDto } from './dto/profile.dto'

const PROFILE_FIELDS = ['emergencyName', 'emergencyPhone', 'medicalNotes', 'privateNotes'] as const

export type StudentProfileView = {
  phone: string | null
  birthDate: string | null
  emergencyName: string | null
  emergencyPhone: string | null
  medicalNotes: string | null
  privateNotes: string | null
  updatedAt: string | null
  /** What the student entered in their own account; shown when the school has none. */
  selfEmergencyName: string | null
  selfEmergencyPhone: string | null
}

@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async get(dojoId: string, studentId: string, requesterId: string): Promise<StudentProfileView> {
    await this.authz.assertInstructorInDojo(requesterId, dojoId)
    await this.authz.assertStudentInDojo(studentId, dojoId)
    return this.read(dojoId, studentId)
  }

  async update(
    dojoId: string,
    studentId: string,
    requesterId: string,
    dto: UpdateStudentProfileDto,
  ): Promise<StudentProfileView> {
    await this.authz.assertInstructorInDojo(requesterId, dojoId)
    await this.authz.assertStudentInDojo(studentId, dojoId)

    const userData: { phone?: string | null; birthDate?: Date | null } = {}
    if (dto.phone !== undefined) userData.phone = emptyToNull(dto.phone)
    if (dto.birthDate !== undefined) {
      userData.birthDate = dto.birthDate ? parseDay(dto.birthDate) : null
    }

    const profileData: Partial<Record<(typeof PROFILE_FIELDS)[number], string | null>> = {}
    for (const field of PROFILE_FIELDS) {
      if (dto[field] !== undefined) profileData[field] = emptyToNull(dto[field])
    }

    await this.prisma.$transaction([
      ...(Object.keys(userData).length
        ? [this.prisma.user.update({ where: { id: studentId }, data: userData })]
        : []),
      this.prisma.studentProfile.upsert({
        where: { userId_dojoId: { userId: studentId, dojoId } },
        update: profileData,
        create: { userId: studentId, dojoId, ...profileData },
      }),
    ])

    return this.read(dojoId, studentId)
  }

  private async read(dojoId: string, studentId: string): Promise<StudentProfileView> {
    const [user, profile] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: studentId },
        select: { phone: true, birthDate: true, emergencyName: true, emergencyPhone: true },
      }),
      this.prisma.studentProfile.findUnique({
        where: { userId_dojoId: { userId: studentId, dojoId } },
      }),
    ])
    return {
      phone: user?.phone ?? null,
      birthDate: user?.birthDate ? user.birthDate.toISOString().slice(0, 10) : null,
      emergencyName: profile?.emergencyName ?? null,
      emergencyPhone: profile?.emergencyPhone ?? null,
      medicalNotes: profile?.medicalNotes ?? null,
      privateNotes: profile?.privateNotes ?? null,
      updatedAt: profile?.updatedAt ? profile.updatedAt.toISOString() : null,
      selfEmergencyName: user?.emergencyName ?? null,
      selfEmergencyPhone: user?.emergencyPhone ?? null,
    }
  }
}
