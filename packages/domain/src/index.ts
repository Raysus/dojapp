/** Canonical slugs. Never recycle. UUID lives in the API; clients use these. */
export const ORGANIZATION_SLUGS = {
  oikka: 'oikka',
} as const

export const DOJO_SLUGS = {
  isshinAkiraTemuco: 'isshin-akira-temuco',
  bushinKanLosAngeles: 'bushin-kan-los-angeles',
  dojoCentral: 'dojo-central',
} as const

export const CHANNEL_SLUGS = {
  temucoWeb: 'temuco-web',
  oikkaWeb: 'oikka-web',
  dojappAndroid: 'dojapp-android',
} as const

export const PRODUCT_SLUGS = {
  giIsshinAkira: 'gi-isshin-akira',
  seminarioOikka2026: 'seminario-oikka-2026',
} as const

export type OrganizationSlug =
  (typeof ORGANIZATION_SLUGS)[keyof typeof ORGANIZATION_SLUGS]
export type DojoSlug = (typeof DOJO_SLUGS)[keyof typeof DOJO_SLUGS]
export type ChannelSlug = (typeof CHANNEL_SLUGS)[keyof typeof CHANNEL_SLUGS]
export type ProductSlug = (typeof PRODUCT_SLUGS)[keyof typeof PRODUCT_SLUGS]

export type Visibility = 'PUBLIC' | 'ORGANIZATION' | 'DOJO' | 'PRIVATE'
export type ChannelLayoutHint = 'DESKTOP_FIRST' | 'MOBILE_FIRST'
export type OrderStatus = 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED'
export type PaymentProvider = 'NONE' | 'MERCADOPAGO' | 'TRANSBANK'
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED'

export type ChannelCapabilities = {
  auth: { web: boolean; nativeApp: boolean }
  shop: { enabled: boolean; currency: string }
  layoutHint: ChannelLayoutHint
}

export type ChannelPublic = {
  slug: string
  name: string
  organizationSlug: string | null
  dojoSlug: string | null
  capabilities: ChannelCapabilities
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

export type CheckoutItemInput = {
  productId: string
  quantity: number
}

export type OrderPublic = {
  id: string
  status: OrderStatus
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
    provider: PaymentProvider
    status: PaymentStatus
    checkoutUrl: string | null
  }
}

export type ApiEnvelope<T> = {
  data: T
  error?: string
}

export function ok<T>(data: T): ApiEnvelope<T> {
  return { data }
}
