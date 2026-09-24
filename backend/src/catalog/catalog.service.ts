import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  Channel,
  Dojo,
  Organization,
  Prisma,
  Product,
} from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import {
  catalogProductWhere,
  isProductVisibleToChannel,
  type CatalogChannel,
} from './catalog-filter'
import { ok } from './envelope'
import type {
  ChannelPublic,
  ProductPublic,
} from './public-types'

type ChannelRecord = Channel & {
  organization: Pick<Organization, 'slug'> | null
  dojo: (Pick<Dojo, 'slug' | 'organizationId'> & {
    organization: Pick<Organization, 'slug'> | null
  }) | null
}

type ProductRecord = Product & {
  organization: Pick<Organization, 'slug'> | null
  dojo: Pick<Dojo, 'slug'> | null
}

@Injectable()
export class CatalogService {
  constructor(private prisma: PrismaService) {}

  async getPublicChannel(slug: string) {
    const channel = await this.findChannel(slug)
    return ok({
      channel: this.toChannelPublic(channel),
      products: await this.listVisibleProducts(channel),
    })
  }

  async listPublicProducts(channelSlug: string) {
    const channel = await this.findChannel(channelSlug)
    return ok(await this.listVisibleProducts(channel))
  }

  async findChannel(slug: string): Promise<ChannelRecord> {
    const channel = await this.prisma.channel.findUnique({
      where: { slug },
      include: {
        organization: { select: { slug: true } },
        dojo: {
          select: {
            slug: true,
            organizationId: true,
            organization: { select: { slug: true } },
          },
        },
      },
    })
    if (!channel) {
      throw new NotFoundException(`Canal no encontrado: ${slug}`)
    }
    return channel
  }

  toCatalogChannel(channel: ChannelRecord): CatalogChannel {
    return {
      shopEnabled: channel.shopEnabled,
      dojoId: channel.dojoId,
      organizationId: channel.organizationId,
      dojoOrganizationId: channel.dojo?.organizationId ?? null,
    }
  }

  async listVisibleProducts(channel: ChannelRecord): Promise<ProductPublic[]> {
    const where = catalogProductWhere(
      this.toCatalogChannel(channel),
    ) as Prisma.ProductWhereInput

    const rows = await this.prisma.product.findMany({
      where,
      include: {
        organization: { select: { slug: true } },
        dojo: { select: { slug: true } },
      },
      orderBy: [{ featured: 'desc' }, { name: 'asc' }],
    })

    return rows
      .filter((product) =>
        isProductVisibleToChannel(
          this.toCatalogChannel(channel),
          product,
        ),
      )
      .map((product) => this.toProductPublic(product))
  }

  async assertProductInChannel(channel: ChannelRecord, productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        organization: { select: { slug: true } },
        dojo: { select: { slug: true } },
      },
    })
    if (!product) {
      throw new NotFoundException('Producto no encontrado')
    }
    if (
      !isProductVisibleToChannel(this.toCatalogChannel(channel), product)
    ) {
      throw new BadRequestException(
        'Ese producto no está a la venta en este canal',
      )
    }
    return product
  }

  toChannelPublic(channel: ChannelRecord): ChannelPublic {
    return {
      slug: channel.slug,
      name: channel.name,
      organizationSlug: channel.organization?.slug ?? null,
      dojoSlug: channel.dojo?.slug ?? null,
      capabilities: {
        auth: {
          web: channel.authWeb,
          nativeApp: channel.authNativeApp,
        },
        shop: {
          enabled: channel.shopEnabled,
          currency: channel.shopCurrency,
        },
        layoutHint: channel.layoutHint,
      },
      tagline: channel.tagline,
      presentation:
        channel.presentation &&
        typeof channel.presentation === 'object' &&
        !Array.isArray(channel.presentation)
          ? (channel.presentation as Record<string, unknown>)
          : null,
    }
  }

  toProductPublic(product: ProductRecord): ProductPublic {
    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      imageUrl: product.imageUrl,
      organizationSlug: product.organization?.slug ?? null,
      dojoSlug: product.dojo?.slug ?? null,
      featured: product.featured,
      priceCents: product.priceCents,
      currency: product.currency,
    }
  }
}
