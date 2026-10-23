export type ChannelLayoutHint = 'DESKTOP_FIRST' | 'MOBILE_FIRST';
export type OrderStatus = 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
export type PaymentProvider = 'NONE' | 'MERCADOPAGO' | 'TRANSBANK';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED';

export type ChannelPublic = {
  slug: string;
  name: string;
  organizationSlug: string | null;
  dojoSlug: string | null;
  capabilities: {
    auth: { web: boolean; nativeApp: boolean };
    shop: { enabled: boolean; currency: string };
    layoutHint: ChannelLayoutHint;
  };
  tagline: string | null;
  presentation: Record<string, unknown> | null;
};

export type ProductPublic = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  organizationSlug: string | null;
  dojoSlug: string | null;
  featured: boolean;
  priceCents: number;
  currency: string;
};

export type OrderPublic = {
  id: string;
  status: OrderStatus;
  channelSlug: string;
  totalCents: number;
  currency: string;
  items: Array<{
    productId: string;
    name: string;
    quantity: number;
    unitPriceCents: number;
  }>;
  payment: {
    provider: PaymentProvider;
    status: PaymentStatus;
    checkoutUrl: string | null;
  };
};
