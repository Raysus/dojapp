import { matching } from '../../test/matchers';
import { PushService } from './push.service';
describe('Avisos de informes familiares', () => {
  const report = {
    id: 'r',
    studentId: 'kid',
    dojoId: 'dojo',
    noticePending: true,
    noticeVersion: 1,
  };
  const prisma = {
    studentFamilyReport: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    dojoMembership: { findUnique: jest.fn() },
    guardianLink: { findMany: jest.fn() },
  };
  let service: PushService;
  let deliver: jest.Mock;
  const audience = jest.fn();
  beforeEach(() => {
    jest.resetAllMocks();
    service = new PushService(prisma as never);
    service['ensureKeys'] = jest.fn().mockResolvedValue(true);
    audience.mockResolvedValue({ prefs: new Map(), devices: new Map() });
    service['audience'] = audience;
    deliver = jest.fn().mockResolvedValue(true);
    service['deliver'] = deliver;
    prisma.studentFamilyReport.findMany.mockResolvedValue([report]);
    prisma.studentFamilyReport.findFirst.mockResolvedValue(report);
    prisma.dojoMembership.findUnique.mockResolvedValue({ role: 'STUDENT' });
    prisma.guardianLink.findMany.mockResolvedValue([{ guardianId: 'adult' }]);
  });
  it('avisa sin incluir comentarios ni salud y conserva claves estables para reintentos', async () => {
    await service.runFamilyReportNotifications();
    expect(deliver).toHaveBeenCalledWith(
      'adult',
      'report:r:1:adult',
      matching.objectContaining({
        title: 'Nuevo informe del profesor',
        url: '/familia?hijo=kid&dojo=dojo&ver=informes',
      }),
      [],
    );
    expect(prisma.studentFamilyReport.updateMany).toHaveBeenCalledWith({
      where: { id: 'r', noticeVersion: 1 },
      data: { noticePending: false },
    });
  });
  it('conserva pendiente si un envío falla', async () => {
    deliver.mockResolvedValue(false);
    await service.runFamilyReportNotifications();
    expect(prisma.studentFamilyReport.updateMany).not.toHaveBeenCalled();
  });
  it('no avisa un informe retirado ni un alumno desvinculado', async () => {
    prisma.studentFamilyReport.findFirst.mockResolvedValue(null);
    await service.runFamilyReportNotifications();
    expect(deliver).not.toHaveBeenCalled();
    prisma.dojoMembership.findUnique.mockResolvedValue(null);
    await service.runFamilyReportNotifications();
    expect(deliver).not.toHaveBeenCalled();
  });
  it('respeta la preferencia de exámenes e informes', async () => {
    audience.mockResolvedValue({
      prefs: new Map([
        ['kid', { examOn: false }],
        ['adult', { examOn: false }],
      ]),
      devices: new Map(),
    });
    await service.runFamilyReportNotifications();
    expect(deliver).not.toHaveBeenCalled();
  });
});
