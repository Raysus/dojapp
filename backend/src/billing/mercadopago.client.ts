import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';

const API_URL = 'https://api.mercadopago.com';

export class MercadoPagoRejectedRequest extends BadGatewayException {}

export type MpPreapproval = {
  id: string;
  status: string;
  external_reference?: string | null;
  payer_email?: string | null;
  init_point?: string;
  next_payment_date?: string | null;
  auto_recurring?: {
    transaction_amount?: number | string;
    currency_id?: string;
  };
};

export type MpAuthorizedPayment = {
  id: number | string;
  preapproval_id: string;
  transaction_amount: number | string;
  currency_id?: string;
  status: string;
  debit_date?: string | null;
  date_created?: string | null;
  payment?: {
    id?: number | string;
    status?: string;
    status_detail?: string;
  } | null;
};

export type CreatePreapprovalInput = {
  reason: string;
  external_reference: string;
  payer_email: string;
  back_url: string;
  auto_recurring: {
    frequency: number;
    frequency_type: 'months';
    transaction_amount: number;
    currency_id: string;
    start_date?: string;
  };
  status: 'pending';
  marketplace_fee?: number;
  notification_url?: string;
};

export type MpOAuthToken = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  user_id: number | string;
  public_key?: string;
  live_mode?: boolean;
};

export type MpPreference = {
  id: string;
  init_point: string;
  expires?: boolean;
  expiration_date_to?: string;
  external_reference?: string;
};

export type CreatePreferenceInput = {
  items: Array<{
    id: string;
    title: string;
    quantity: 1;
    unit_price: number;
    currency_id: string;
  }>;
  payer?: { email?: string };
  external_reference: string;
  marketplace_fee: number;
  notification_url: string;
  back_urls: { success: string; pending: string; failure: string };
  auto_return: 'approved';
  expires?: boolean;
  expiration_date_from?: string;
  expiration_date_to?: string;
  statement_descriptor?: string;
};

export type MpPayment = {
  fee_details?: Array<{ type?: string; amount?: number; fee_payer?: string }>;
  charges_details?: Array<{
    name?: string;
    amounts?: { original?: number; refunded?: number };
  }>;
  transaction_details?: { net_received_amount?: number };
  transaction_amount_refunded?: number;
  live_mode?: boolean;
  id: number | string;
  status: string;
  status_detail?: string;
  external_reference?: string | null;
  transaction_amount?: number;
  currency_id?: string;
  date_approved?: string | null;
  date_created?: string | null;
};

export function isMercadoPagoEnabled() {
  return !!process.env.MP_ACCESS_TOKEN?.trim();
}

/** Schools can connect their own account only when the app's OAuth credentials are set. */
export function isMarketplaceEnabled() {
  return (
    !!process.env.MP_CLIENT_ID?.trim() && !!process.env.MP_CLIENT_SECRET?.trim()
  );
}

@Injectable()
export class MercadoPagoClient {
  private readonly logger = new Logger(MercadoPagoClient.name);

  createPreapproval(body: CreatePreapprovalInput, sellerToken?: string) {
    return this.request<MpPreapproval>(
      'POST',
      '/preapproval',
      body,
      sellerToken,
    );
  }

  getPreapproval(id: string, sellerToken?: string) {
    return this.request<MpPreapproval>(
      'GET',
      `/preapproval/${encodeURIComponent(id)}`,
      undefined,
      sellerToken,
    );
  }

  cancelPreapproval(id: string, sellerToken?: string) {
    return this.request<MpPreapproval>(
      'PUT',
      `/preapproval/${encodeURIComponent(id)}`,
      { status: 'cancelled' },
      sellerToken,
    );
  }

  getAuthorizedPayment(id: string, sellerToken?: string) {
    return this.request<MpAuthorizedPayment>(
      'GET',
      `/authorized_payments/${encodeURIComponent(id)}`,
      undefined,
      sellerToken,
    );
  }

  async findAuthorizedPayments(preapprovalId: string, sellerToken?: string) {
    const query = new URLSearchParams({ preapproval_id: preapprovalId });
    const res = await this.request<{ results?: MpAuthorizedPayment[] }>(
      'GET',
      `/authorized_payments/search?${query.toString()}`,
      undefined,
      sellerToken,
    );
    return res.results ?? [];
  }

  exchangeOAuthCode(code: string, redirectUri: string) {
    return this.oauth({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    });
  }

  refreshOAuthToken(refreshToken: string) {
    return this.oauth({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
  }

  getAccount(sellerToken: string) {
    return this.request<{ id: number; nickname?: string }>(
      'GET',
      '/users/me',
      undefined,
      sellerToken,
    );
  }

  createPreference(sellerToken: string, body: CreatePreferenceInput) {
    return this.request<MpPreference>(
      'POST',
      '/checkout/preferences',
      body,
      sellerToken,
    );
  }

  getPreference(sellerToken: string, id: string) {
    return this.request<MpPreference>(
      'GET',
      `/checkout/preferences/${encodeURIComponent(id)}`,
      undefined,
      sellerToken,
    );
  }

  expirePreference(sellerToken: string, id: string) {
    const now = new Date();
    return this.request<MpPreference>(
      'PUT',
      `/checkout/preferences/${encodeURIComponent(id)}`,
      {
        expires: true,
        expiration_date_from: new Date(
          now.getTime() - 48 * 60 * 60_000,
        ).toISOString(),
        expiration_date_to: new Date(now.getTime() - 60_000).toISOString(),
      },
      sellerToken,
    );
  }

  getPayment(sellerToken: string, id: string) {
    return this.request<MpPayment>(
      'GET',
      `/v1/payments/${encodeURIComponent(id)}`,
      undefined,
      sellerToken,
    );
  }

  async findPayments(sellerToken: string, externalReference: string) {
    const query = new URLSearchParams({
      external_reference: externalReference,
      limit: '100',
      sort: 'date_created',
      criteria: 'desc',
    });
    const res = await this.request<{
      results?: MpPayment[];
      paging?: { total?: number };
    }>(
      'GET',
      `/v1/payments/search?${query.toString()}`,
      undefined,
      sellerToken,
    );
    if ((res.paging?.total ?? 0) > (res.results?.length ?? 0))
      throw new BadGatewayException(
        'La consulta de pagos está incompleta. Requiere revisión con el proveedor.',
      );
    return res.results ?? [];
  }

  private oauth(grant: Record<string, string>) {
    const clientId = process.env.MP_CLIENT_ID?.trim();
    const clientSecret = process.env.MP_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new ServiceUnavailableException(
        'El cobro en línea todavía no está habilitado.',
      );
    }
    return this.request<MpOAuthToken>('POST', '/oauth/token', {
      client_id: clientId,
      client_secret: clientSecret,
      ...grant,
    });
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    body?: unknown,
    sellerToken?: string,
  ): Promise<T> {
    const isOAuth = path === '/oauth/token';
    const token = isOAuth
      ? undefined
      : (sellerToken ?? process.env.MP_ACCESS_TOKEN?.trim());
    if (!isOAuth && !token) {
      throw new ServiceUnavailableException(
        'Los pagos en línea todavía no están habilitados.',
      );
    }

    let res: Response;
    try {
      res = await fetch(`${API_URL}${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      this.logger.warn(
        `Mercado Pago ${method} ${path.split('?')[0]} failed: ${(error as Error).message}`,
      );
      throw new BadGatewayException(
        'No pudimos conectar con Mercado Pago. Intenta de nuevo en unos minutos.',
      );
    }

    const text = await res.text();
    if (!res.ok) {
      let reason = '';
      try {
        const parsed = JSON.parse(text) as { message?: string; error?: string };
        reason = [parsed.error, parsed.message].filter(Boolean).join(': ');
      } catch {
        reason = 'non-JSON response';
      }
      this.logger.warn(
        `Mercado Pago ${method} ${path.split('?')[0]} -> ${res.status} ${reason.slice(0, 200)}`,
      );
      const Rejection = [400, 401, 403, 404, 422].includes(res.status)
        ? MercadoPagoRejectedRequest
        : BadGatewayException;
      throw new Rejection(
        'Mercado Pago rechazó la solicitud. Intenta de nuevo en unos minutos.',
      );
    }
    return JSON.parse(text) as T;
  }
}
