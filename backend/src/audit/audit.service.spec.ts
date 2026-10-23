import { matching } from '../../test/matchers';
import { AuditService } from './audit.service';

describe('AuditService', () => {
  const prisma = {
    auditEvent: {
      create: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const authz = { assertInstructorInDojo: jest.fn() };
  let service: AuditService;

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.auditEvent.create.mockResolvedValue({});
    service = new AuditService(prisma as never, authz as never);
  });

  it('scrubs personal data before storing', async () => {
    service.record({
      dojoId: 'd1',
      actorId: 'u1',
      action: 'profile.update',
      entity: 'student',
      entityId: 's1',
      summary: 'Teléfono de ana@x.cl 12.345.678-5',
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(prisma.auditEvent.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        summary: 'Teléfono de [correo] [rut]',
      }),
    });
  });

  it('never throws when the database fails', async () => {
    prisma.auditEvent.create.mockRejectedValue(new Error('db down'));
    expect(() =>
      service.record({
        dojoId: 'd1',
        actorId: 'u1',
        action: 'ledger.create',
        entity: 'ledger',
        summary: 'x',
      }),
    ).not.toThrow();
    await new Promise((resolve) => setImmediate(resolve));
  });

  it('lists recent events for staff of the school', async () => {
    prisma.auditEvent.findMany.mockResolvedValue([
      { id: 'a1', summary: 'Creó un cobro' },
    ]);
    await expect(service.list('d1', 'sensei')).resolves.toEqual([
      { id: 'a1', summary: 'Creó un cobro' },
    ]);
    expect(authz.assertInstructorInDojo).toHaveBeenCalledWith('sensei', 'd1');
  });
});
