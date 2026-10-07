import { BadRequestException, ForbiddenException } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { DojoRole, LedgerStatus, PaymentStatus } from '@prisma/client'
import { encryptSecret } from '../auth/mfa.service'
import { MercadoPagoClient } from '../billing/mercadopago.client'
import { PrismaService } from '../prisma/prisma.service'
import { FeePaymentsService, marketplaceFee } from './fee-payments.service'
import { createOAuthState, readOAuthState } from './oauth-state'

describe('FeePaymentsService', () => {
  let service: FeePaymentsService
  const prisma = {
    ledgerEntry: { findUnique: jest.fn(), update: jest.fn() },
    guardianLink: { findUnique: jest.fn() },
    dojoMembership: { findUnique: jest.fn() },
    user: { findUnique: jest.fn() },
    dojoPaymentAccount: { findUnique: jest.fn(), upsert: jest.fn(), update: jest.fn(), deleteMany: jest.fn() },
    feeCheckout: { create: jest.fn(), update: jest.fn(), findUnique: jest.fn() },
  }
  const mp = {
    exchangeOAuthCode: jest.fn(),
    refreshOAuthToken: jest.fn(),
    getAccount: jest.fn(),
    createPreference: jest.fn(),
    getPayment: jest.fn(),
    findPayments: jest.fn(),
  }

  const entry = {
    id: 'entry-1',
    status: LedgerStatus.PENDING,
    amountCents: 30000,
    currency: 'CLP',
    period: '2026-10',
    studentId: 'kid',
    dojoId: 'dojo-1',
    student: { name: 'Martina' },
    dojo: { name: 'Isshin Akira Kan' },
  }
  const checkout = {
    id: 'chk-1',
    status: PaymentStatus.PENDING,
    entryId: 'entry-1',
    dojoId: 'dojo-1',
    payerId: 'mom',
    preferenceId: 'pref-1',
    paymentId: null,
    paymentStatus: null,
    amountCents: 30000,
    feeCents: 450,
    createdAt: new Date(),
    updatedAt: new Date(),
  }

  function connectedAccount(expiresInDays = 120) {
    return {
      dojoId: 'dojo-1',
      accessToken: encryptSecret('APP_USR-seller'),
      refreshToken: encryptSecret('TG-refresh'),
      expiresAt: new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000),
    }
  }

  beforeEach(async () => {
    jest.resetAllMocks()
    process.env.MP_CLIENT_ID = '1234567890'
    process.env.MP_CLIENT_SECRET = 'secret'
    process.env.APP_PUBLIC_URL = 'https://dojirapp.cl'
    delete process.env.MP_MARKETPLACE_FEE_PERCENT
    const module = await Test.createTestingModule({
      providers: [
        FeePaymentsService,
        { provide: PrismaService, useValue: prisma },
        { provide: MercadoPagoClient, useValue: mp },
      ],
    }).compile()
    service = module.get(FeePaymentsService)
  })

  afterAll(() => {
    delete process.env.MP_CLIENT_ID
    delete process.env.MP_CLIENT_SECRET
  })

  it('keeps 1.5% of the fee for Dojirapp unless configured', () => {
    expect(marketplaceFee(30000)).toBe(450)
    process.env.MP_MARKETPLACE_FEE_PERCENT = '2'
    expect(marketplaceFee(30000)).toBe(600)
  })

  describe('oauth state', () => {
    it('round-trips and rejects tampering or expiry', () => {
      const state = createOAuthState({ dojoId: 'dojo-1', userId: 'sensei' })
      expect(readOAuthState(state)).toEqual({ dojoId: 'dojo-1', userId: 'sensei' })
      expect(readOAuthState(`${state}x`)).toBeNull()
      expect(readOAuthState(state, Date.now() + 16 * 60 * 1000)).toBeNull()
      expect(readOAuthState(undefined)).toBeNull()
    })
  })

  describe('connect', () => {
    it('builds the Mercado Pago consent link back to our API', () => {
      const { url } = service.connectUrl('dojo-1', 'sensei')
      const parsed = new URL(url)
      expect(parsed.origin + parsed.pathname).toBe('https://auth.mercadopago.cl/authorization')
      expect(parsed.searchParams.get('client_id')).toBe('1234567890')
      expect(parsed.searchParams.get('redirect_uri')).toBe('https://dojirapp.cl/api/payments/mercadopago/oauth')
      expect(readOAuthState(parsed.searchParams.get('state')!)).toEqual({ dojoId: 'dojo-1', userId: 'sensei' })
    })

    it('stores the encrypted tokens when the sensei accepts', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({ role: DojoRole.PROFESSOR })
      mp.exchangeOAuthCode.mockResolvedValue({
        access_token: 'APP_USR-seller',
        refresh_token: 'TG-refresh',
        expires_in: 15552000,
        user_id: 123,
      })
      mp.getAccount.mockResolvedValue({ id: 123, nickname: 'SENSEIJUAN' })

      const state = createOAuthState({ dojoId: 'dojo-1', userId: 'sensei' })
      await expect(service.finishConnect('code-1', state)).resolves.toBe(
        'https://dojirapp.cl/dojos/dojo-1/mensualidades?mp=conectado',
      )
      const saved = prisma.dojoPaymentAccount.upsert.mock.calls[0][0] as { create: Record<string, unknown> }
      expect(saved.create).toMatchObject({ dojoId: 'dojo-1', externalUserId: '123', nickname: 'SENSEIJUAN' })
      expect(saved.create.accessToken).not.toContain('APP_USR')
    })

    it('refuses a state signed for someone who is no longer the sensei', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({ role: DojoRole.STUDENT })
      const state = createOAuthState({ dojoId: 'dojo-1', userId: 'kid' })
      await expect(service.finishConnect('code-1', state)).resolves.toContain('mp=error')
      expect(mp.exchangeOAuthCode).not.toHaveBeenCalled()
    })
  })

  describe('startCheckout', () => {
    beforeEach(() => {
      prisma.ledgerEntry.findUnique.mockResolvedValue(entry)
      prisma.guardianLink.findUnique.mockResolvedValue({ guardianId: 'mom' })
      prisma.dojoPaymentAccount.findUnique.mockResolvedValue(connectedAccount())
      prisma.user.findUnique.mockResolvedValue({ email: 'mama@correo.cl' })
      prisma.feeCheckout.create.mockResolvedValue(checkout)
      mp.createPreference.mockResolvedValue({ id: 'pref-1', init_point: 'https://www.mercadopago.cl/checkout/v1/x' })
    })

    it('creates the preference with the school token and Dojirapp share', async () => {
      await expect(service.startCheckout('entry-1', 'mom')).resolves.toEqual({
        url: 'https://www.mercadopago.cl/checkout/v1/x',
      })
      expect(prisma.feeCheckout.create).toHaveBeenCalledWith({
        data: { entryId: 'entry-1', dojoId: 'dojo-1', payerId: 'mom', amountCents: 30000, feeCents: 450 },
      })
      const [token, body] = mp.createPreference.mock.calls[0] as [string, Record<string, unknown>]
      expect(token).toBe('APP_USR-seller')
      expect(body).toMatchObject({
        external_reference: 'chk-1',
        marketplace_fee: 450,
        notification_url: 'https://dojirapp.cl/api/payments/mercadopago/notifications?pago=chk-1',
        payer: { email: 'mama@correo.cl' },
      })
    })

    it('only lets the student or their guardian pay', async () => {
      prisma.guardianLink.findUnique.mockResolvedValue(null)
      await expect(service.startCheckout('entry-1', 'stranger')).rejects.toBeInstanceOf(ForbiddenException)
      expect(mp.createPreference).not.toHaveBeenCalled()
    })

    it('refuses fees already paid and schools without Mercado Pago', async () => {
      prisma.ledgerEntry.findUnique.mockResolvedValueOnce({ ...entry, status: LedgerStatus.PAID })
      await expect(service.startCheckout('entry-1', 'kid')).rejects.toBeInstanceOf(BadRequestException)

      prisma.dojoPaymentAccount.findUnique.mockResolvedValue(null)
      await expect(service.startCheckout('entry-1', 'kid')).rejects.toThrow('todavía no recibe pagos en línea')
    })

    it('refreshes the school token when it is about to expire', async () => {
      prisma.dojoPaymentAccount.findUnique.mockResolvedValue(connectedAccount(3))
      mp.refreshOAuthToken.mockResolvedValue({ access_token: 'APP_USR-new', expires_in: 15552000, user_id: 123 })
      await service.startCheckout('entry-1', 'kid')
      expect(mp.refreshOAuthToken).toHaveBeenCalledWith('TG-refresh')
      expect(mp.createPreference.mock.calls[0][0]).toBe('APP_USR-new')
    })

    it('marks the attempt failed when Mercado Pago refuses', async () => {
      mp.createPreference.mockRejectedValue(new Error('boom'))
      await expect(service.startCheckout('entry-1', 'kid')).rejects.toThrow('boom')
      expect(prisma.feeCheckout.update).toHaveBeenCalledWith({
        where: { id: 'chk-1' },
        data: { status: PaymentStatus.FAILED },
      })
    })
  })

  describe('applyPayment', () => {
    beforeEach(() => {
      prisma.feeCheckout.update.mockImplementation(({ data }) => Promise.resolve({ ...checkout, ...data }))
    })

    it('marks the monthly fee paid on the Chilean day it was approved', async () => {
      prisma.ledgerEntry.findUnique.mockResolvedValue({ status: LedgerStatus.PENDING, note: 'Mensualidad' })
      await service.applyPayment(checkout, {
        id: 991,
        status: 'approved',
        external_reference: 'chk-1',
        transaction_amount: 30000,
        date_approved: '2026-10-08T01:30:00.000Z',
      })
      expect(prisma.ledgerEntry.update).toHaveBeenCalledWith({
        where: { id: 'entry-1' },
        data: {
          status: LedgerStatus.PAID,
          paidOn: new Date('2026-10-07T12:00:00.000Z'),
          note: 'Mensualidad · Pagada con Mercado Pago',
        },
      })
    })

    it('ignores payments of another checkout or with a different amount', async () => {
      await expect(
        service.applyPayment(checkout, {
          id: 1,
          status: 'approved',
          external_reference: 'other',
          transaction_amount: 30000,
        }),
      ).resolves.toBeNull()
      await expect(
        service.applyPayment(checkout, {
          id: 1,
          status: 'approved',
          external_reference: 'chk-1',
          transaction_amount: 10,
        }),
      ).resolves.toBeNull()
      expect(prisma.ledgerEntry.update).not.toHaveBeenCalled()
    })

    it('reopens the fee when the payment is refunded', async () => {
      prisma.ledgerEntry.findUnique.mockResolvedValue({
        status: LedgerStatus.PAID,
        note: 'Mensualidad · Pagada con Mercado Pago',
      })
      await service.applyPayment(
        { ...checkout, status: PaymentStatus.PAID, paymentId: '991' },
        { id: 991, status: 'refunded', external_reference: 'chk-1', transaction_amount: 30000 },
      )
      expect(prisma.ledgerEntry.update).toHaveBeenCalledWith({
        where: { id: 'entry-1' },
        data: { status: LedgerStatus.PENDING, paidOn: null, note: 'Mensualidad' },
      })
    })
  })

  it('reads notifications with the school token', async () => {
    prisma.feeCheckout.findUnique.mockResolvedValue(checkout)
    prisma.dojoPaymentAccount.findUnique.mockResolvedValue(connectedAccount())
    prisma.feeCheckout.update.mockResolvedValue(checkout)
    prisma.ledgerEntry.findUnique.mockResolvedValue({ status: LedgerStatus.PENDING, note: null })
    mp.getPayment.mockResolvedValue({
      id: 5,
      status: 'approved',
      external_reference: 'chk-1',
      transaction_amount: 30000,
    })

    await expect(service.handleNotification('chk-1', 'payment', '5')).resolves.toEqual({ ok: true })
    expect(mp.getPayment).toHaveBeenCalledWith('APP_USR-seller', '5')
    await expect(service.handleNotification('chk-1', 'merchant_order', '5')).resolves.toEqual({ ignored: true })
  })
})
