import { resolveAction } from '../../test/resolve-action';
import { MfaService, decryptSecret, encryptSecret } from './mfa.service';
import { base32Decode, currentStep, generateTotpSecret, hotp } from './totp';

describe('MfaService', () => {
  const secret = generateTotpSecret();
  const codeNow = () => hotp(base32Decode(secret), currentStep());

  function makeService(overrides: Record<string, unknown> = {}) {
    const row = {
      id: 'u1',
      email: 'a@b.cl',
      password: 'x',
      mfaSecret: encryptSecret(secret),
      mfaPendingSecret: null,
      mfaEnabledAt: new Date(),
      mfaLastStep: null as number | null,
      mfaRecoveryCodes: [] as string[],
      ...overrides,
    };
    const prisma = {
      user: {
        findUnique: jest.fn(() => resolveAction(() => row)),
        update: jest.fn(({ data }: { data: Partial<typeof row> }) =>
          resolveAction(() => Object.assign(row, data)),
        ),
        updateMany: jest.fn(
          ({
            where,
            data,
          }: {
            where: { OR?: unknown; mfaRecoveryCodes?: { has: string } };
            data: Partial<typeof row>;
          }) =>
            resolveAction(() => {
              const stepOk =
                !where.OR ||
                row.mfaLastStep === null ||
                (typeof data.mfaLastStep === 'number' &&
                  row.mfaLastStep < data.mfaLastStep);
              const codeOk =
                !where.mfaRecoveryCodes ||
                row.mfaRecoveryCodes.includes(where.mfaRecoveryCodes.has);
              if (!stepOk || !codeOk) return { count: 0 };
              Object.assign(row, data);
              return { count: 1 };
            }),
        ),
      },
    };
    return { service: new MfaService(prisma as never), row };
  }

  it('encrypts secrets so the stored value never contains the secret', () => {
    const stored = encryptSecret(secret);
    expect(stored).not.toContain(secret);
    expect(decryptSecret(stored)).toBe(secret);
  });

  it('accepts a current code once and rejects replay', async () => {
    const { service } = makeService();
    const code = codeNow();
    await expect(service.verifyForUser('u1', code)).resolves.toBe(true);
    await expect(service.verifyForUser('u1', code)).resolves.toBe(false);
  });

  it('enables with the pending secret and returns 10 hashed recovery codes', async () => {
    const { service, row } = makeService({
      mfaSecret: null,
      mfaEnabledAt: null,
      mfaPendingSecret: encryptSecret(secret),
    });
    const { recoveryCodes } = await service.enable('u1', codeNow());
    expect(recoveryCodes).toHaveLength(10);
    expect(row.mfaEnabledAt).toBeInstanceOf(Date);
    expect(row.mfaPendingSecret).toBeNull();
    expect(row.mfaRecoveryCodes).toHaveLength(10);
    expect(row.mfaRecoveryCodes).not.toContain(recoveryCodes[0]);
  });

  it('consumes a recovery code exactly once, ignoring case and dashes', async () => {
    const { service, row } = makeService({
      mfaSecret: null,
      mfaEnabledAt: null,
      mfaPendingSecret: encryptSecret(secret),
    });
    const { recoveryCodes } = await service.enable('u1', codeNow());
    const typed = recoveryCodes[3].toUpperCase().replace('-', ' ');
    await expect(service.verifyForUser('u1', typed)).resolves.toBe(true);
    expect(row.mfaRecoveryCodes).toHaveLength(9);
    await expect(service.verifyForUser('u1', recoveryCodes[3])).resolves.toBe(
      false,
    );
  });

  it('rejects everything when MFA is not enabled', async () => {
    const { service } = makeService({ mfaEnabledAt: null });
    await expect(service.verifyForUser('u1', codeNow())).resolves.toBe(false);
  });
});
