export type Visibility = 'PUBLIC' | 'ORGANIZATION' | 'DOJO' | 'PRIVATE'

export type CatalogChannel = {
  shopEnabled: boolean
  dojoId: string | null
  organizationId: string | null
  dojoOrganizationId: string | null
}

export type ProductRow = {
  dojoId: string | null
  organizationId: string | null
  featured: boolean
  active: boolean
  visibility: Visibility
}

/** Pure rule: which products a public channel may list. */
export function isProductVisibleToChannel(
  channel: CatalogChannel,
  product: ProductRow,
): boolean {
  if (!channel.shopEnabled) return false
  if (!product.active) return false
  if (product.visibility === 'PRIVATE') return false

  if (channel.dojoId) {
    if (product.dojoId === channel.dojoId) {
      return (
        product.visibility === 'PUBLIC' || product.visibility === 'DOJO'
      )
    }
    return (
      product.dojoId === null &&
      product.featured &&
      product.visibility === 'PUBLIC' &&
      !!channel.dojoOrganizationId &&
      product.organizationId === channel.dojoOrganizationId
    )
  }

  if (channel.organizationId) {
    return (
      product.dojoId === null &&
      product.organizationId === channel.organizationId &&
      (product.visibility === 'PUBLIC' ||
        product.visibility === 'ORGANIZATION')
    )
  }

  return false
}

export function catalogProductWhere(channel: CatalogChannel) {
  if (!channel.shopEnabled) {
    return { id: { in: [] as string[] } }
  }

  if (channel.dojoId) {
    const orgFeatured = channel.dojoOrganizationId
      ? [
          {
            dojoId: null as string | null,
            organizationId: channel.dojoOrganizationId,
            featured: true,
            visibility: 'PUBLIC' as const,
            active: true,
          },
        ]
      : []

    return {
      active: true,
      visibility: { not: 'PRIVATE' as const },
      OR: [
        {
          dojoId: channel.dojoId,
          visibility: { in: ['PUBLIC' as const, 'DOJO' as const] },
        },
        ...orgFeatured,
      ],
    }
  }

  if (channel.organizationId) {
    return {
      active: true,
      dojoId: null,
      organizationId: channel.organizationId,
      visibility: { in: ['PUBLIC' as const, 'ORGANIZATION' as const] },
    }
  }

  return { id: { in: [] as string[] } }
}
