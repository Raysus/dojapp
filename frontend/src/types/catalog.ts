export type ChannelLayoutHint = 'DESKTOP_FIRST' | 'MOBILE_FIRST'

export type ChannelPublic = {
  slug: string
  name: string
  organizationSlug: string | null
  dojoSlug: string | null
  capabilities: {
    auth: { web: boolean; nativeApp: boolean }
    shop: { enabled: boolean; currency: string }
    layoutHint: ChannelLayoutHint
  }
  tagline: string | null
  presentation: Record<string, unknown> | null
}

export type ProductPublic = {
  id: string
  slug: string
  name: string
  description: string | null
  imageUrl: string | null
  organizationSlug: string | null
  dojoSlug: string | null
  featured: boolean
  priceCents: number
  currency: string
}

export type OrderPublic = {
  id: string
  status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED'
  channelSlug: string
  totalCents: number
  currency: string
  items: Array<{
    productId: string
    name: string
    quantity: number
    unitPriceCents: number
  }>
  payment: {
    provider: 'NONE' | 'MERCADOPAGO' | 'TRANSBANK'
    status: 'PENDING' | 'PAID' | 'FAILED'
    checkoutUrl: string | null
  }
}

export type ApiEnvelope<T> = { data: T }
