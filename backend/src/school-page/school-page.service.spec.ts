import { matching } from '../../test/matchers';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DEMO_DOJO_SLUG } from '../demo/demo.catalog';
import { SchoolPageService } from './school-page.service';

describe('SchoolPageService', () => {
  const prisma = {
    dojo: { findUnique: jest.fn(), update: jest.fn() },
    classSlot: { findMany: jest.fn(), findFirst: jest.fn() },
    trialRequest: {
      create: jest.fn(),
      count: jest.fn(),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
      findUnique: jest.fn(),
    },
    dojoMembership: { findMany: jest.fn() },
  };
  const mail = { send: jest.fn() };
  let service: SchoolPageService;

  const dojo = {
    id: 'd1',
    name: 'Dojo Kaizen',
    slug: 'kaizen',
    pageEnabled: true,
    pageAbout: 'Karate para todas las edades.',
    pageAddress: 'Irarrázaval 100',
    pageCity: 'Ñuñoa',
    pageWhatsapp: '9 1234 5678',
    pageEmail: 'hola@kaizen.cl',
    pageInstagram: 'kaizen.dojo',
    trialOpen: true,
    style: { name: 'Kyokushin' },
    organization: null,
  };
  const slot = {
    id: 's1',
    weekday: 1,
    startTime: '19:30',
    endTime: '21:00',
    name: 'Adultos',
  };
  const trial = {
    name: 'Rosa Díaz',
    email: 'Rosa@Mail.cl',
    forChild: false,
    consent: true as const,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new SchoolPageService(prisma as never, mail as never);
    prisma.dojo.findUnique.mockResolvedValue(dojo);
    prisma.classSlot.findMany.mockResolvedValue([slot]);
    prisma.classSlot.findFirst.mockResolvedValue(slot);
    prisma.trialRequest.create.mockResolvedValue({ id: 't1' });
    prisma.dojoMembership.findMany.mockResolvedValue([
      { user: { email: 'sensei@kaizen.cl', name: 'Andrea' } },
      { user: { email: 'profesor@demo.dojirapp.cl', name: 'Demo' } },
    ]);
    mail.send.mockResolvedValue(undefined);
  });

  it('shows a published school with its schedule and contact, without prices', async () => {
    const view = await service.publicView('kaizen');

    expect(view).toMatchObject({
      name: 'Dojo Kaizen',
      style: 'Kyokushin',
      whatsapp: '56912345678',
      instagram: 'kaizen.dojo',
      demo: false,
      slots: [{ id: 's1', label: 'Lunes 19:30–21:00 · Adultos' }],
    });
    expect(JSON.stringify(view)).not.toMatch(/amount|fee|precio/i);
  });

  it('hides a school that did not publish its page', async () => {
    prisma.dojo.findUnique.mockResolvedValue({ ...dojo, pageEnabled: false });

    await expect(service.publicView('kaizen')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(await service.metaHtml('kaizen')).toContain('noindex');
  });

  it('stores a trial request with the chosen class and emails the real professors', async () => {
    await expect(
      service.requestTrial('kaizen', { ...trial, slotId: 's1' }),
    ).resolves.toEqual({ ok: true });

    expect(prisma.trialRequest.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        dojoId: 'd1',
        name: 'Rosa Díaz',
        email: 'rosa@mail.cl',
        slotLabel: 'Lunes 19:30–21:00 · Adultos',
      }),
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(
      ((mail.send.mock.calls as unknown[][])[0][0] as { to: string }).to,
    ).toBe('sensei@kaizen.cl');
  });

  it('drops honeypot submissions without storing them', async () => {
    await expect(
      service.requestTrial('kaizen', { ...trial, website: 'http://spam' }),
    ).resolves.toEqual({ ok: true });
    expect(prisma.trialRequest.create).not.toHaveBeenCalled();
  });

  it('needs a way to answer, an open school and a real school', async () => {
    await expect(
      service.requestTrial('kaizen', { ...trial, email: undefined }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.dojo.findUnique.mockResolvedValue({ ...dojo, trialOpen: false });
    await expect(service.requestTrial('kaizen', trial)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    prisma.dojo.findUnique.mockResolvedValue({ ...dojo, slug: DEMO_DOJO_SLUG });
    await expect(
      service.requestTrial(DEMO_DOJO_SLUG, trial),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.trialRequest.create).not.toHaveBeenCalled();
  });

  it('gives a school its short address the first time it publishes', async () => {
    prisma.dojo.findUnique
      .mockResolvedValueOnce({ slug: null, name: 'Kaizen Ñuñoa' })
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('stop after saving'));

    await expect(
      service.updateSettings('d1', { enabled: true, trialOpen: true }),
    ).rejects.toThrow('stop');
    expect(prisma.dojo.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({
          slug: 'kaizen-nunoa',
          pageEnabled: true,
        }),
      }),
    );
  });

  it('only touches trial requests of the same school', async () => {
    prisma.trialRequest.updateMany.mockResolvedValue({ count: 0 });
    prisma.trialRequest.deleteMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateTrial('d1', 't-other', 'CONTACTED' as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.removeTrial('d1', 't-other')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.trialRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 't-other', dojoId: 'd1' },
      data: { status: 'CONTACTED' },
    });
  });

  it('deletes trial requests older than six months', async () => {
    prisma.trialRequest.deleteMany.mockResolvedValue({ count: 2 });
    const now = new Date('2026-10-07T12:00:00Z');

    await service.sweep(now);

    const cutoff = (
      (prisma.trialRequest.deleteMany.mock.calls as unknown[][])[0][0] as {
        where: { createdAt: { lt: Date } };
      }
    ).where.createdAt.lt;
    expect(cutoff.toISOString().slice(0, 10)).toBe('2026-04-10');
  });
});
