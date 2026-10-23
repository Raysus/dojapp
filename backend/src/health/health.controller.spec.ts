import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { PrismaService } from '../prisma/prisma.service';

describe('HealthController', () => {
  let controller: HealthController;
  const prisma = { $queryRaw: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    delete process.env.HEALTH_PROBE_TOKEN;
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: prisma }],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('rejects db probes without a configured token', async () => {
    await expect(controller.db('anything')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('rejects db probes with a wrong token', async () => {
    process.env.HEALTH_PROBE_TOKEN = 'secret';
    await expect(controller.db('nope')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('allows db probes with the matching token', async () => {
    process.env.HEALTH_PROBE_TOKEN = 'secret';
    prisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    await expect(controller.db('secret')).resolves.toEqual({ db: 'connected' });
  });
});
