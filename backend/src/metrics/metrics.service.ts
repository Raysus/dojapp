import { Injectable, NotFoundException } from '@nestjs/common';
import { DojoRole, ExamCallStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StudentMetrics } from './dto/student-metrics.dto';
import { AuthorizationService } from '../authorization/authorization.service';
import { BillingService } from '../billing/billing.service';
import { daysSince, INACTIVE_AFTER_DAYS, isReadyForExam } from '../common/readiness';
import { dojoContentWhere, isContentOpenToGrade } from '../contents/content-visibility';
import { summarizeAttendance } from '../common/attendance-stats';
import { GradeRulesService } from '../grade-rules/grade-rules.service';

@Injectable()
export class MetricsService {
    constructor(
        private prisma: PrismaService,
        private authz: AuthorizationService,
        private billing: BillingService,
        private gradeRules: GradeRulesService,
    ) { }

    async getDojoMetrics(professorId: string, dojoId: string): Promise<StudentMetrics[]> {
        await this.authz.assertInstructorInDojo(professorId, dojoId);

        const dojo = await this.prisma.dojo.findUnique({
            where: { id: dojoId },
            select: { id: true, styleId: true, organizationId: true },
        });
        if (!dojo) throw new NotFoundException();

        const [memberships, examReadinessEnabled] = await Promise.all([
            this.prisma.dojoMembership.findMany({
                where: { dojoId, role: DojoRole.STUDENT },
                select: {
                    userId: true,
                    user: { select: { id: true, name: true } },
                },
                orderBy: { user: { name: 'asc' } },
            }),
            this.billing.hasCapability(dojoId, 'exam_readiness_stats'),
        ]);

        if (memberships.length === 0) return [];

        const userIds = memberships.map(m => m.userId);

        const [
            studentGrades,
            allContents,
            completions,
            attendanceSessions,
            presentRows,
            pendingCalls,
            evaluations,
        ] = await Promise.all([
            this.prisma.studentGrade.findMany({
                where: { dojoId, userId: { in: userIds } },
                include: { grade: { select: { id: true, name: true, order: true } } },
            }),
            this.prisma.content.findMany({
                where: { AND: [dojoContentWhere(dojo), { staffOnly: false }] },
                select: {
                    id: true,
                    gradeId: true,
                    grade: { select: { order: true } },
                },
            }),
            this.prisma.studentContent.findMany({
                where: {
                    userId: { in: userIds },
                    completed: true,
                },
                select: {
                    userId: true,
                    contentId: true,
                    createdAt: true,
                },
            }),
            this.prisma.attendance.groupBy({
                by: ['date', 'slotId'],
                where: { dojoId },
            }),
            this.prisma.attendance.findMany({
                where: { dojoId, present: true },
                select: { userId: true, date: true, slotId: true },
            }),
            this.prisma.examCall.findMany({
                where: {
                    dojoId,
                    userId: { in: userIds },
                    status: ExamCallStatus.PENDING,
                },
                select: { userId: true },
            }),
            this.gradeRules.evaluate(dojoId, userIds),
        ]);

        const gradeByUser = new Map(studentGrades.map(sg => [sg.userId, sg]));
        const completedByUser = new Map<string, Set<string>>();
        const lastActivityByUser = new Map<string, Date>();
        const attendance = summarizeAttendance(attendanceSessions, presentRows);
        const totalClasses = attendance.totalSessions;
        const calledSet = new Set(pendingCalls.map(row => row.userId));

        for (const row of completions) {
            let set = completedByUser.get(row.userId);
            if (!set) {
                set = new Set();
                completedByUser.set(row.userId, set);
            }
            set.add(row.contentId);

            const prev = lastActivityByUser.get(row.userId);
            if (!prev || row.createdAt > prev) {
                lastActivityByUser.set(row.userId, row.createdAt);
            }
        }

        return memberships.map(membership => {
            const userId = membership.userId;
            const studentGrade = gradeByUser.get(userId);
            const own = attendance.forUser(userId);
            const attendancePercentage = own.percentage;
            const lastPresentAt = own.lastPresentAt;
            const daysSincePresent = daysSince(lastPresentAt);
            const inactive =
                daysSincePresent === null
                    ? totalClasses > 0
                    : daysSincePresent >= INACTIVE_AFTER_DAYS;

            if (!studentGrade) {
                return {
                    userId,
                    name: membership.user.name,
                    grade: null,
                    completed: 0,
                    total: 0,
                    percentage: 0,
                    lastActivity: lastActivityByUser.get(userId) ?? null,
                    attendancePercentage,
                    lastPresentAt: lastPresentAt ? lastPresentAt.toISOString() : null,
                    daysSincePresent,
                    inactive,
                    examCalled: calledSet.has(userId),
                    readyForExam: false,
                    stripes: 0,
                    maxStripes: 0,
                    requirementsMet: null,
                    requirementGaps: [],
                };
            }

            const evaluation = evaluations.get(userId);
            const requirements = evaluation?.requirements?.configured ? evaluation.requirements : null;

            const visibleIds = allContents
                .filter(c => isContentOpenToGrade(c.grade?.order ?? null, studentGrade.grade.order))
                .map(c => c.id);

            const completedSet = completedByUser.get(userId) ?? new Set();
            const completed = visibleIds.filter(id => completedSet.has(id)).length;
            const total = visibleIds.length;
            const percentage = total ? Math.round((completed / total) * 100) : 0;

            return {
                userId,
                name: membership.user.name,
                grade: studentGrade.grade.name,
                completed,
                total,
                percentage,
                lastActivity: lastActivityByUser.get(userId) ?? null,
                attendancePercentage,
                lastPresentAt: lastPresentAt ? lastPresentAt.toISOString() : null,
                daysSincePresent,
                inactive,
                examCalled: calledSet.has(userId),
                readyForExam: examReadinessEnabled
                    ? isReadyForExam(attendancePercentage, percentage, true) &&
                      requirements?.met !== false
                    : false,
                stripes: evaluation?.stripes ?? 0,
                maxStripes: evaluation?.maxStripes ?? 0,
                requirementsMet: requirements ? requirements.met : null,
                requirementGaps: requirements?.gaps ?? [],
            };
        });
    }
}
