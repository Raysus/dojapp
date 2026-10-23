import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PaymentProvider, Prisma, UserRole, Visibility } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogService } from '../catalog/catalog.service';
import { ok } from '../catalog/envelope';
import type { OrderPublic } from '../catalog/public-types';
import { PermissionsService } from '../authorization/permissions.service';
import { CheckoutDto, CheckoutItemDto, CreateProductDto } from './dto/shop.dto';

function toOrderPublic(
  order: Prisma.OrderGetPayload<{
    include: { items: true; payment: true; channel: true };
  }>,
): OrderPublic {
  return {
    id: order.id,
    status: order.status,
    channelSlug: order.channel.slug,
    totalCents: order.totalCents,
    currency: order.currency,
    items: order.items.map((item) => ({
      productId: item.productId,
      name: item.nameSnapshot,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
    })),
    payment: {
      provider: order.payment?.provider ?? PaymentProvider.NONE,
      status: order.payment?.status ?? 'PENDING',
      checkoutUrl: null,
    },
  };
}

@Injectable()
export class ShopService {
  constructor(
    private prisma: PrismaService,
    private catalog: CatalogService,
    private permissions: PermissionsService,
  ) {}

  async checkout(dto: CheckoutDto, buyerUserId?: string) {
    const items = this.normalizeItems(dto.items);
    const channel = await this.catalog.findChannel(dto.channel);
    if (!channel.shopEnabled) {
      throw new ForbiddenException('Este canal no tiene tienda');
    }

    const lines: Array<{
      product: Awaited<ReturnType<CatalogService['assertProductInChannel']>>;
      quantity: number;
      unitPriceCents: number;
      nameSnapshot: string;
    }> = [];
    for (const item of items) {
      const product = await this.catalog.assertProductInChannel(
        channel,
        item.productId,
      );
      lines.push({
        product,
        quantity: item.quantity,
        unitPriceCents: product.priceCents,
        nameSnapshot: product.name,
      });
    }

    const currency = lines[0]?.product.currency ?? channel.shopCurrency;
    if (lines.some((line) => line.product.currency !== currency)) {
      throw new BadRequestException('Los productos deben usar la misma moneda');
    }

    const totalCents = lines.reduce(
      (sum, line) => sum + line.unitPriceCents * line.quantity,
      0,
    );

    const order = await this.prisma.order.create({
      data: {
        channelId: channel.id,
        buyerEmail: dto.buyerEmail ?? null,
        buyerUserId: buyerUserId ?? null,
        totalCents,
        currency,
        items: {
          create: lines.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            nameSnapshot: line.nameSnapshot,
          })),
        },
        payment: {
          create: {
            provider: PaymentProvider.NONE,
            status: 'PENDING',
          },
        },
      },
      include: { items: true, payment: true, channel: true },
    });

    return ok(toOrderPublic(order));
  }

  async getOrder(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: true, payment: true, channel: true },
    });
    if (!order) {
      throw new NotFoundException('Orden no encontrada');
    }
    return ok(toOrderPublic(order));
  }

  async createProduct(
    dto: CreateProductDto,
    user: { sub: string; role: UserRole },
  ) {
    if (!dto.organizationId && !dto.dojoId) {
      throw new BadRequestException(
        'El producto necesita organización o escuela',
      );
    }

    const visibility = dto.visibility ?? Visibility.PUBLIC;

    if (user.role !== UserRole.ADMIN) {
      if (!dto.dojoId) {
        throw new ForbiddenException(
          'Solo un admin puede publicar un producto de la asociación',
        );
      }
      const membership = await this.permissions.assertInstructorInDojo(
        user.sub,
        dto.dojoId,
      );
      const dojoOrgId = membership.dojo.organizationId ?? null;
      if (dto.organizationId && dto.organizationId !== dojoOrgId) {
        throw new ForbiddenException(
          'La organización no corresponde a esta escuela',
        );
      }
    }

    const product = await this.prisma.product.create({
      data: {
        slug: dto.slug.trim(),
        name: dto.name.trim(),
        description: dto.description ?? null,
        imageUrl: dto.imageUrl ?? null,
        organizationId: dto.organizationId ?? null,
        dojoId: dto.dojoId ?? null,
        visibility,
        featured: Boolean(dto.featured),
        priceCents: dto.priceCents,
        currency: dto.currency ?? 'CLP',
      },
      include: {
        organization: { select: { slug: true } },
        dojo: { select: { slug: true } },
      },
    });

    return ok(this.catalog.toProductPublic(product));
  }

  async listCmsProducts(user: { sub: string; role: UserRole }) {
    const where: Prisma.ProductWhereInput =
      user.role === UserRole.ADMIN
        ? {}
        : {
            dojo: {
              memberships: {
                some: {
                  userId: user.sub,
                  role: { in: ['PROFESSOR', 'INSTRUCTOR'] },
                },
              },
            },
          };

    const products = await this.prisma.product.findMany({
      where,
      include: {
        organization: { select: { slug: true } },
        dojo: { select: { slug: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return ok(products.map((product) => this.catalog.toProductPublic(product)));
  }

  private normalizeItems(raw: CheckoutItemDto[]) {
    const items = Array.isArray(raw) ? raw : [];
    if (items.length === 0) {
      throw new BadRequestException('La orden no tiene productos');
    }
    const merged = new Map<string, number>();
    for (const item of items) {
      merged.set(
        item.productId,
        (merged.get(item.productId) ?? 0) + item.quantity,
      );
    }
    return [...merged.entries()].map(([productId, quantity]) => ({
      productId,
      quantity,
    }));
  }
}
