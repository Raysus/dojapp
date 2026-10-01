import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { DojoRole, UserRole } from '@prisma/client'
import { dojoContentWhere, isContentOpenToGrade } from './content-visibility'

@Injectable()
export class DojoContentsService {
    constructor(private prisma: PrismaService) { }

    async getContentForDojo(dojoId: string, contentId: string, userId: string, userRole: UserRole) {
        const dojo = await this.prisma.dojo.findUnique({
            where: { id: dojoId },
            select: { id: true, styleId: true, organizationId: true },
        })
        if (!dojo) throw new NotFoundException('Dojo no existe')

        const content = await this.prisma.content.findFirst({
            where: { AND: [{ id: contentId }, dojoContentWhere(dojo)] },
            include: { grade: true },
        })
        if (!content) throw new NotFoundException('Contenido no existe')

        if (userRole === UserRole.ADMIN) return content

        const membership = await this.prisma.dojoMembership.findUnique({
            where: { userId_dojoId: { userId, dojoId } },
            select: { role: true },
        })
        if (!membership) throw new ForbiddenException('No perteneces a esta escuela')

        // Staff de la escuela ve todo el contenido del estilo
        if (
            membership.role === DojoRole.PROFESSOR ||
            membership.role === DojoRole.INSTRUCTOR
        ) {
            return content
        }

        if (content.staffOnly) throw new NotFoundException('Contenido no existe')

        const progress = await this.prisma.studentContent.findUnique({
            where: {
                userId_contentId: { userId, contentId },
            },
            select: { completed: true },
        })
        const withProgress = { ...content, completed: progress?.completed ?? false }

        // Alumno: globales + hasta su grado
        if (!content.gradeId) return withProgress

        const studentGrade = await this.prisma.studentGrade.findUnique({
            where: { userId_dojoId: { userId, dojoId } },
            include: { grade: true },
        })
        if (!studentGrade?.grade) throw new ForbiddenException('Alumno sin grado asignado')

        const contentGrade = await this.prisma.grade.findUnique({
            where: { id: content.gradeId },
            select: { order: true },
        })
        if (!contentGrade) throw new ForbiddenException('Grado del contenido inválido')

        if (isContentOpenToGrade(contentGrade.order, studentGrade.grade.order)) return withProgress

        throw new ForbiddenException('Contenido no disponible para tu grado')
    }
}
