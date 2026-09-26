import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { CreatePrivacyRequestDto } from './dto/create-privacy-request.dto'

@Injectable()
export class PrivacyService {
  constructor(private readonly prisma: PrismaService) {}

  createRequest(dto: CreatePrivacyRequestDto) {
    return this.prisma.privacyRequest.create({
      data: {
        kind: dto.kind,
        name: dto.name.trim(),
        email: dto.email.trim().toLowerCase(),
        detail: dto.detail?.trim() || null,
      },
      select: { id: true, createdAt: true },
    })
  }

  listRequests() {
    return this.prisma.privacyRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
  }

  async resolve(id: string) {
    return this.prisma.privacyRequest.update({
      where: { id },
      data: { status: 'RESOLVED', resolvedAt: new Date() },
    })
  }
}
