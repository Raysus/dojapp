import { BadGatewayException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'

const API_URL = 'https://api.mercadopago.com'

export type MpPreapproval = {
  id: string
  status: string
  external_reference?: string | null
  payer_email?: string | null
  init_point?: string
  next_payment_date?: string | null
  auto_recurring?: { transaction_amount?: number; currency_id?: string }
}

export type MpAuthorizedPayment = {
  id: number | string
  preapproval_id: string
  transaction_amount: number | string
  currency_id?: string
  status: string
  debit_date?: string | null
  date_created?: string | null
  payment?: { id?: number | string; status?: string; status_detail?: string } | null
}

export type CreatePreapprovalInput = {
  reason: string
  external_reference: string
  payer_email: string
  back_url: string
  auto_recurring: {
    frequency: number
    frequency_type: 'months'
    transaction_amount: number
    currency_id: string
  }
  status: 'pending'
}

export function isMercadoPagoEnabled() {
  return !!process.env.MP_ACCESS_TOKEN?.trim()
}

@Injectable()
export class MercadoPagoClient {
  private readonly logger = new Logger(MercadoPagoClient.name)

  createPreapproval(body: CreatePreapprovalInput) {
    return this.request<MpPreapproval>('POST', '/preapproval', body)
  }

  getPreapproval(id: string) {
    return this.request<MpPreapproval>('GET', `/preapproval/${encodeURIComponent(id)}`)
  }

  cancelPreapproval(id: string) {
    return this.request<MpPreapproval>('PUT', `/preapproval/${encodeURIComponent(id)}`, { status: 'cancelled' })
  }

  getAuthorizedPayment(id: string) {
    return this.request<MpAuthorizedPayment>('GET', `/authorized_payments/${encodeURIComponent(id)}`)
  }

  private async request<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
    const token = process.env.MP_ACCESS_TOKEN?.trim()
    if (!token) {
      throw new ServiceUnavailableException('Los pagos en línea todavía no están habilitados.')
    }

    let res: Response
    try {
      res = await fetch(`${API_URL}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      })
    } catch (error) {
      this.logger.warn(`Mercado Pago ${method} ${path} failed: ${(error as Error).message}`)
      throw new BadGatewayException('No pudimos conectar con Mercado Pago. Intenta de nuevo en unos minutos.')
    }

    const text = await res.text()
    if (!res.ok) {
      let reason = ''
      try {
        const parsed = JSON.parse(text) as { message?: string; error?: string }
        reason = [parsed.error, parsed.message].filter(Boolean).join(': ')
      } catch {
        reason = 'non-JSON response'
      }
      this.logger.warn(`Mercado Pago ${method} ${path} -> ${res.status} ${reason.slice(0, 200)}`)
      throw new BadGatewayException('Mercado Pago rechazó la solicitud. Intenta de nuevo en unos minutos.')
    }
    return JSON.parse(text) as T
  }
}
