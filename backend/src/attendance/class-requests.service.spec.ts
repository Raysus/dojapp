import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common'
import { AuthorizationService } from '../authorization/authorization.service'
import { PrismaService } from '../prisma/prisma.service'
import { ClassRequestsService } from './class-requests.service'

describe('ClassRequestsService', () => {
  const prisma = {
    guardianLink: { findUnique: jest.fn() },
    absenceNotice: { findMany: jest.fn(), findFirst: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
    classSlot: { findFirst: jest.fn() }, dojoMembership: { findMany: jest.fn() },
    auditEvent: { create: jest.fn() }, $queryRaw: jest.fn(), $transaction: jest.fn(),
  }
  const authz = { assertStudentInDojo: jest.fn(), assertInstructorInDojo: jest.fn() }
  let service: ClassRequestsService
  const notice = { id: 'n1', dojoId: 'd1', studentId: 's1', date: new Date('2099-10-19'), slotId: '', student: { name: 'Ana' },
    status: 'PENDING', makeupDate: new Date('2099-10-20'), makeupSlotId: 'slot', reviewNote: 'Conservar nota' }
  beforeEach(() => {
    jest.resetAllMocks()
    prisma.$transaction.mockImplementation(callback => callback(prisma))
    prisma.absenceNotice.findFirst.mockResolvedValueOnce(notice).mockResolvedValue(null)
    prisma.absenceNotice.findMany.mockResolvedValue([])
    prisma.absenceNotice.count.mockResolvedValue(0)
    prisma.absenceNotice.update.mockImplementation(async ({ data }) => ({ ...notice, ...data }))
    prisma.classSlot.findFirst.mockResolvedValue({ id: 'slot', weekday: 2, capacity: 2, rosterConfigured: true, studentIds: ['s2'] })
    prisma.dojoMembership.findMany.mockResolvedValue([{ userId: 's2' }])
    service = new ClassRequestsService(prisma as unknown as PrismaService, authz as unknown as AuthorizationService)
  })
  it('rejects unrelated guardians before reading student notices', async () => {
    await expect(service.mine('d1', 'stranger', 's1')).rejects.toBeInstanceOf(ForbiddenException)
    expect(prisma.absenceNotice.findMany).not.toHaveBeenCalled()
    expect(prisma.guardianLink.findUnique).toHaveBeenCalledWith({ where: { guardianId_studentId_dojoId: { dojoId: 'd1', guardianId: 'stranger', studentId: 's1' } } })
  })
  it('allows the linked guardian only in the requested dojo', async () => {
    prisma.guardianLink.findUnique.mockResolvedValue({ id: 'link' })
    await service.mine('d1', 'parent', 's1')
    expect(authz.assertStudentInDojo).toHaveBeenCalledWith('s1', 'd1')
    expect(prisma.absenceNotice.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { dojoId: 'd1', studentId: 's1' } }))
  })
  it('rejects invalid calendar dates', async () => {
    await expect(service.create('d1', 's1', { date: '2099-02-30', reason: 'Viaje' })).rejects.toBeInstanceOf(BadRequestException)
    expect(prisma.absenceNotice.create).not.toHaveBeenCalled()
  })
  it('confirms a makeup under the session lock without marking attendance', async () => {
    const result = await service.review('d1', 'n1', 'prof', { status: 'JUSTIFIED' })
    expect(result).toMatchObject({ status: 'JUSTIFIED', makeupStatus: 'CONFIRMED', reviewNote: 'Conservar nota' })
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2)
    expect(authz.assertInstructorInDojo).toHaveBeenCalledWith('prof', 'd1')
    expect(prisma.auditEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ actorId: 'prof', action: 'ABSENCE_REVIEWED' }) }))
  })
  it('waitlists when assigned places and other makeups fill the class', async () => {
    prisma.absenceNotice.count.mockResolvedValue(1)
    const result = await service.review('d1', 'n1', 'prof', { status: 'JUSTIFIED' })
    expect(result.makeupStatus).toBe('WAITLISTED')
  })
  it('rejects a second confirmed makeup for the same session', async () => {
    prisma.absenceNotice.findFirst.mockReset().mockResolvedValueOnce(notice).mockResolvedValue({ id: 'other' })
    await expect(service.review('d1', 'n1', 'prof', { status: 'JUSTIFIED' })).rejects.toBeInstanceOf(ConflictException)
    expect(prisma.absenceNotice.update).not.toHaveBeenCalled()
  })
  it('cannot approve a family cancellation', async () => {
    prisma.absenceNotice.findFirst.mockReset().mockResolvedValue({ ...notice, status: 'CANCELLED' })
    await expect(service.review('d1', 'n1', 'prof', { status: 'JUSTIFIED' })).rejects.toBeInstanceOf(BadRequestException)
  })
  it('releases a cancelled makeup only after checking the family link', async () => {
    await service.cancel('d1', 'n1', 's1')
    expect(prisma.absenceNotice.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'CANCELLED', makeupStatus: 'CANCELLED' } }))
  })
  it('allows a cancelled notice to be submitted again for review', async () => {
    prisma.absenceNotice.create.mockRejectedValue({ code: 'P2002' })
    prisma.absenceNotice.updateMany.mockResolvedValue({ count: 1 })
    await service.create('d1', 's1', { date: '2099-10-19', reason: 'Motivo corregido' })
    expect(prisma.absenceNotice.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: 'CANCELLED' }), data: expect.objectContaining({ status: 'PENDING', reviewedById: null }) }))
  })
})
