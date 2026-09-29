import { BadRequestException, NotFoundException } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { DojoRole, UserRole } from '@prisma/client'
import { AuthorizationService } from '../authorization/authorization.service'
import { PrismaService } from '../prisma/prisma.service'
import { ScheduleService } from './schedule.service'

describe('ScheduleService', () => {
  let service: ScheduleService
  const prisma = {
    user: { findUnique: jest.fn() },
    dojoMembership: { findMany: jest.fn() },
    classSlot: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  }
  const authz = { assertDojoRole: jest.fn(), assertUserInDojo: jest.fn() }

  const slot = {
    id: 'slot-1',
    dojoId: 'dojo-1',
    weekday: 2,
    startTime: '19:00',
    endTime: '20:30',
    name: 'Adultos',
    archivedAt: null,
    createdAt: new Date(),
  }

  beforeEach(async () => {
    jest.resetAllMocks()
    prisma.user.findUnique.mockResolvedValue({ role: UserRole.PROFESSOR })
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScheduleService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: authz },
      ],
    }).compile()
    service = module.get(ScheduleService)
  })

  it('creates a weekly class for staff', async () => {
    prisma.classSlot.create.mockResolvedValue(slot)

    const created = await service.create('dojo-1', 'prof-1', {
      weekday: 2,
      startTime: '19:00',
      endTime: '20:30',
      name: '  Adultos ',
    })

    expect(authz.assertDojoRole).toHaveBeenCalledWith('prof-1', 'dojo-1', [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ])
    expect(prisma.classSlot.create).toHaveBeenCalledWith({
      data: { dojoId: 'dojo-1', weekday: 2, startTime: '19:00', endTime: '20:30', name: 'Adultos' },
    })
    expect(created).toEqual({
      id: 'slot-1',
      dojoId: 'dojo-1',
      weekday: 2,
      startTime: '19:00',
      endTime: '20:30',
      name: 'Adultos',
    })
  })

  it('rejects an end time before the start', async () => {
    await expect(
      service.create('dojo-1', 'prof-1', { weekday: 1, startTime: '19:00', endTime: '18:00', name: 'X' }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('archives instead of deleting', async () => {
    prisma.classSlot.findFirst.mockResolvedValue({ id: 'slot-1' })
    prisma.classSlot.update.mockResolvedValue(slot)

    await service.archive('dojo-1', 'slot-1', 'prof-1')

    expect(prisma.classSlot.update).toHaveBeenCalledWith({
      where: { id: 'slot-1' },
      data: { archivedAt: expect.any(Date) },
    })
  })

  it('does not touch classes of another school', async () => {
    prisma.classSlot.findFirst.mockResolvedValue(null)
    await expect(service.update('dojo-1', 'slot-x', 'prof-1', { name: 'Y' })).rejects.toBeInstanceOf(
      NotFoundException,
    )
    expect(prisma.classSlot.update).not.toHaveBeenCalled()
  })

  it('groups the student schedule by school with the next class', async () => {
    prisma.dojoMembership.findMany.mockResolvedValue([
      { dojo: { id: 'dojo-1', name: 'Dojo Central' } },
      { dojo: { id: 'dojo-2', name: 'Sin horario' } },
    ])
    prisma.classSlot.findMany.mockResolvedValue([slot])

    const blocks = await service.listMine('student-1')

    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toMatchObject({
      dojoId: 'dojo-1',
      dojoName: 'Dojo Central',
      next: { slotId: 'slot-1' },
    })
  })
})
