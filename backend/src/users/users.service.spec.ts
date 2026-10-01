import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]).toString('base64');

describe('UsersService', () => {
  let service: UsersService;
  let prisma: { user: { update: jest.Mock }; userAvatar: { upsert: jest.Mock } };

  beforeEach(async () => {
    prisma = {
      user: {
        update: jest.fn(({ data }) =>
          Promise.resolve({
            id: 'u1',
            email: 'a@b.cl',
            name: 'Ana',
            role: 'STUDENT',
            createdAt: new Date(),
            phone: null,
            birthDate: null,
            commune: null,
            emergencyName: null,
            emergencyPhone: null,
            ...data,
          }),
        ),
      },
      userAvatar: { upsert: jest.fn().mockResolvedValue({ updatedAt: new Date() }) },
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthService, useValue: { issueTokensForUser: jest.fn().mockResolvedValue({}) } },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('saves personal data and clears empty fields', async () => {
    const result = await service.updateMe('u1', {
      phone: ' +56 9 1234 5678 ',
      commune: '',
      birthDate: '2001-04-05',
    });
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({
      phone: '+56 9 1234 5678',
      commune: null,
      birthDate: new Date('2001-04-05T00:00:00Z'),
    });
    expect(result.user.profile.birthDate).toBe('2001-04-05');
  });

  it('rejects a birth date in the future', async () => {
    await expect(service.updateMe('u1', { birthDate: '2999-01-01' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('stores a real image as the profile photo', async () => {
    await service.setAvatar('u1', `data:image/jpeg;base64,${JPEG}`);
    expect(prisma.userAvatar.upsert).toHaveBeenCalled();
  });

  it('rejects a file that only claims to be an image', async () => {
    const fake = Buffer.from('<svg onload=alert(1)>').toString('base64');
    await expect(service.setAvatar('u1', `data:image/png;base64,${fake}`)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.setAvatar('u1', `data:image/svg+xml;base64,${fake}`),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
