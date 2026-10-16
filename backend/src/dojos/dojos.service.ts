import { isManagedEmail } from '../authorization/student-access';
import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { DojoRole } from '@prisma/client';
import { BillingService } from '../billing/billing.service';
import { studentContentWhere } from '../contents/content-visibility';

@Injectable()
export class DojosService {
    constructor(
        private prisma: PrismaService,
        private authz: AuthorizationService,
        private billing: BillingService,
    ) { }

    async getByProfessor(userId: string) {
        const dojos = await this.prisma.dojo.findMany({
            where: {
                memberships: {
                    some: {
                        userId,
                        role: { in: [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR] },
                    },
                },
            },
            include: { memberships: { where: { userId }, select: { role: true } } },
        });

        const usages = await Promise.all(dojos.map(dojo => this.billing.getUsage(dojo.id)));
        const usageByDojo = new Map(usages.map(usage => [usage.dojoId, usage]));

        return dojos.map(({ memberships, ...dojo }) => ({
            ...dojo,
            myRole: memberships.some(m => m.role === DojoRole.PROFESSOR) ? DojoRole.PROFESSOR : DojoRole.INSTRUCTOR,
            billing: usageByDojo.get(dojo.id) ?? null,
        }));
    }


    async getStudentsByDojo(dojoId: string, userId: string) {
        await this.authz.assertInstructorInDojo(userId, dojoId);

        const memberships = await this.prisma.dojoMembership.findMany({
            where: {
                dojoId,
                role: DojoRole.STUDENT,
            },
            select: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                    },
                },
            },
            orderBy: { user: { name: 'asc' } },
        });

        // Devolver lista plana de alumnos (User)
        return memberships.map(m => ({ ...m.user, email: isManagedEmail(m.user.email) ? null : m.user.email }));
    }


    async getUserDojoRole(userId: string, dojoId: string) {
        const membership = await this.authz.getMembership(userId, dojoId);

        return membership?.role ?? null;
    }

    async getStudentsWithGrade(dojoId: string, requestedById: string) {
        await this.authz.assertDojoRole(
            requestedById,
            dojoId,
            [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR]
        );

        const dojo = await this.prisma.dojo.findUnique({
            where: { id: dojoId },
            select: { styleId: true },
        });

        if (!dojo) {
            throw new NotFoundException('Dojo no existe');
        }

        const students = await this.prisma.dojoMembership.findMany({
            where: {
                dojoId,
                role: DojoRole.STUDENT,
            },
            select: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        userStyles: {
                            where: { styleId: dojo.styleId },
                            select: {
                                grade: {
                                    select: {
                                        id: true,
                                        name: true,
                                        order: true,
                                    },
                                },
                            },
                        },
                    },
                },
            },
        });

        return students.map(({ user }) => ({
            id: user.id,
            name: user.name,
            email: isManagedEmail(user.email) ? null : user.email,
            grade: user.userStyles[0]?.grade ?? null,
        }));
    }

    async getContentsForStudent(dojoId: string, userId: string) {
        const membership = await this.authz.getMembership(userId, dojoId);

        if (!membership) {
            throw new ForbiddenException('No perteneces a esta escuela');
        }

        const userStyle = await this.prisma.userStyle.findUnique({
            where: {
                userId_styleId: {
                    userId,
                    styleId: membership.dojo.styleId,
                },
            },
            select: {
                grade: {
                    select: {
                        order: true,
                    },
                },
            },
        });

        const gradeOrder = userStyle?.grade?.order ?? 0;

        return this.prisma.content.findMany({
            where: studentContentWhere(membership.dojo, gradeOrder),
            orderBy: {
                grade: {
                    order: 'asc',
                },
            },
            select: {
                id: true,
                title: true,
                type: true,
                url: true,
                body: true,
                grade: {
                    select: {
                        name: true,
                        order: true,
                    },
                },
            },
        });
    }

    async getGradesForDojo(dojoId: string, requestedById: string) {
        await this.authz.assertDojoRole(requestedById, dojoId, [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR]);

        const dojo = await this.prisma.dojo.findUnique({
            where: { id: dojoId },
            select: { styleId: true },
        });

        if (!dojo) {
            throw new NotFoundException('Dojo no existe');
        }

        return this.prisma.grade.findMany({
            where: { styleId: dojo.styleId },
            orderBy: { order: 'asc' },
            select: { id: true, name: true, order: true },
        });
    }

}
