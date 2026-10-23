import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ContentsService } from './contents.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';

const dojo = { id: 'dojo-1', styleId: 'style-1', organizationId: 'org-1' };
const material = { title: 'Kata', type: 'TEXT' as const, body: 'Notas' };

describe('ContentsService', () => {
  let service: ContentsService;
  let prisma: {
    dojo: { findUnique: jest.Mock };
    grade: { findUnique: jest.Mock };
    organizationRepresentative: { findUnique: jest.Mock };
    content: { create: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      dojo: { findUnique: jest.fn().mockResolvedValue(dojo) },
      grade: { findUnique: jest.fn() },
      organizationRepresentative: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      content: {
        create: jest.fn(({ data }) => Promise.resolve({ id: 'c1', ...data })),
      },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContentsService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: AuthorizationService,
          useValue: {
            assertDojoRole: jest.fn(),
            assertInstructorInDojo: jest.fn(),
            assertUserInDojo: jest.fn(),
            assertStudentInDojo: jest.fn(),
            getMembership: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<ContentsService>(ContentsService);
  });

  it('keeps professor material inside their own school', async () => {
    const created = await service.create('dojo-1', 'prof-1', material);
    expect(created).toMatchObject({
      dojoId: 'dojo-1',
      organizationId: null,
      staffOnly: false,
    });
  });

  it('saves staff-only material', async () => {
    const created = await service.create('dojo-1', 'prof-1', {
      ...material,
      staffOnly: true,
    });
    expect(created).toMatchObject({ staffOnly: true, dojoId: 'dojo-1' });
  });

  it('refuses organization-wide material from a non-representative', async () => {
    await expect(
      service.create('dojo-1', 'prof-1', {
        ...material,
        scope: 'ORGANIZATION',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.content.create).not.toHaveBeenCalled();
  });

  it('lets the representative publish for the whole organization', async () => {
    prisma.organizationRepresentative.findUnique.mockResolvedValue({
      organization: { id: 'org-1', name: 'OIKKA Chile' },
    });
    const created = await service.create('dojo-1', 'rep-1', {
      ...material,
      scope: 'ORGANIZATION',
    });
    expect(created).toMatchObject({ dojoId: null, organizationId: 'org-1' });
  });

  it('never lets a professor publish style-wide material', async () => {
    const created = await service.create('dojo-1', 'prof-1', material);
    expect(created.dojoId ?? created.organizationId).toBeTruthy();
  });
});
