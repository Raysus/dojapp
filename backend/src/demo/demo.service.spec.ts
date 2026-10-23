import { matching } from '../../test/matchers';
import type { AuthService } from '../auth/auth.service';
import type { PrismaService } from '../prisma/prisma.service';
import { NotFoundException } from '@nestjs/common';
import { DemoService } from './demo.service';

describe('DemoService.session', () => {
  const lead = {
    name: '  Ana Pérez ',
    email: ' Ana@Dojo.CL ',
    dojoName: ' ',
    contactOk: true,
  };

  function setup() {
    const prisma = {
      dojo: { findUnique: jest.fn().mockResolvedValue({ id: 'dojo-demo' }) },
      user: { findUnique: jest.fn().mockResolvedValue({ id: 'user-demo' }) },
      demoLead: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const auth = {
      issueTokensForUser: jest.fn().mockResolvedValue({ access_token: 'a' }),
    };
    return {
      prisma,
      auth,
      service: new DemoService(
        prisma as unknown as PrismaService,
        auth as unknown as AuthService,
      ),
    };
  }

  afterEach(() => {
    delete process.env.DEMO_ENABLED;
  });

  it('records the visitor once per email and then opens the session', async () => {
    const { prisma, auth, service } = setup();

    await expect(service.session('profesor', lead)).resolves.toEqual({
      access_token: 'a',
    });

    expect(prisma.demoLead.upsert).toHaveBeenCalledWith({
      where: { email: 'ana@dojo.cl' },
      create: {
        email: 'ana@dojo.cl',
        name: 'Ana Pérez',
        dojoName: null,
        contactOk: true,
        lastRole: 'profesor',
      },
      update: {
        name: 'Ana Pérez',
        dojoName: null,
        contactOk: true,
        lastRole: 'profesor',
        visits: { increment: 1 },
        lastVisitAt: matching.any(Date),
      },
    });
    expect(auth.issueTokensForUser).toHaveBeenCalledWith('user-demo');
  });

  it('stores nothing when the demo is turned off', async () => {
    process.env.DEMO_ENABLED = 'false';
    const { prisma, service } = setup();

    await expect(service.session('alumno', lead)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.demoLead.upsert).not.toHaveBeenCalled();
  });
});
