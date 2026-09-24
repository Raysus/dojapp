import { api } from '../api/axios'
import type {
  ApiEnvelope,
  ChannelPublic,
  OrderPublic,
  ProductPublic,
} from '../types/catalog'

export async function getPublicChannel(slug: string) {
  const { data } = await api.get<
    ApiEnvelope<{ channel: ChannelPublic; products: ProductPublic[] }>
  >(`/public/channels/${slug}`)
  return data.data
}

export async function listPublicProducts(channel: string) {
  const { data } = await api.get<ApiEnvelope<ProductPublic[]>>(
    '/public/products',
    { params: { channel } },
  )
  return data.data
}

export async function checkout(input: {
  channel: string
  items: Array<{ productId: string; quantity: number }>
  buyerEmail?: string
}) {
  const { data } = await api.post<ApiEnvelope<OrderPublic>>(
    '/shop/checkout',
    input,
  )
  return data.data
}

export async function getOrder(id: string) {
  const { data } = await api.get<ApiEnvelope<OrderPublic>>(
    `/shop/orders/${id}`,
  )
  return data.data
}
