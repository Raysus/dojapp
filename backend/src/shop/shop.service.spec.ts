import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PaymentProvider, UserRole } from '@prisma/client';
import { CatalogService } from '../catalog/catalog.service';
import { PermissionsService } from '../authorization/permissions.service';
import { PrismaService } from '../prisma/prisma.service';
import { ShopService } from './shop.service';

describe('ShopService', () => {
  const prisma = {
    order: { create: jest.fn(), findUnique: jest.fn() },
    product: { create: jest.fn(), findMany: jest.fn() },
  };
  const catalog = {
    findChannel: jest.fn(),
    assertProductInChannel: jest.fn(),
    toProductPublic: jest.fn(
      (product: Parameters<CatalogService['toProductPublic']>[0]) => ({
        id: product.id,
        slug: product.slug,
        name: product.name,
        description: product.description,
        imageUrl: product.imageUrl,
        organizationSlug: null,
        dojoSlug: product.dojoId ? 'isshin-akira-temuco' : null,
        featured: product.featured,
        priceCents: product.priceCents,
        currency: product.currency,
      }),
    ),
  };
  const permissions = {
    assertInstructorInDojo: jest.fn(),
  };

  let shop: ShopService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ShopService,
        { provide: PrismaService, useValue: prisma },
        { provide: CatalogService, useValue: catalog },
        { provide: PermissionsService, useValue: permissions },
      ],
    }).compile();
    shop = module.get(ShopService);
  });

  it('rejects checkout when the channel has shop disabled', async () => {
    catalog.findChannel.mockResolvedValue({
      id: 'ch-1',
      slug: 'dojapp-android',
      shopEnabled: false,
      shopCurrency: 'CLP',
    });

    await expect(
      shop.checkout({
        channel: 'dojapp-android',
        items: [{ productId: 'p1', quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.order.create).not.toHaveBeenCalled();
  });

  it('creates a pending order with payment provider NONE', async () => {
    catalog.findChannel.mockResolvedValue({
      id: 'ch-temuco',
      slug: 'temuco-web',
      shopEnabled: true,
      shopCurrency: 'CLP',
    });
    catalog.assertProductInChannel.mockResolvedValue({
      id: 'p-gi',
      name: 'Gi Isshin Akira',
      priceCents: 45000,
      currency: 'CLP',
    });
    prisma.order.create.mockResolvedValue({
      id: 'ord-1',
      status: 'PENDING',
      totalCents: 45000,
      currency: 'CLP',
      channel: { slug: 'temuco-web' },
      items: [
        {
          productId: 'p-gi',
          nameSnapshot: 'Gi Isshin Akira',
          quantity: 1,
          unitPriceCents: 45000,
        },
      ],
      payment: { provider: PaymentProvider.NONE, status: 'PENDING' },
    });

    const result = await shop.checkout({
      channel: 'temuco-web',
      items: [{ productId: 'p-gi', quantity: 1 }],
      buyerEmail: 'alumno@dojo.cl',
    });

    expect(result.data.status).toBe('PENDING');
    expect(result.data.payment.provider).toBe(PaymentProvider.NONE);
    expect(result.data.payment.checkoutUrl).toBeNull();
    expect(prisma.order.create).toHaveBeenCalled();
  });

  it('forbids a professor from creating an association-only product', async () => {
    await expect(
      shop.createProduct(
        {
          slug: 'seminario-x',
          name: 'Seminario',
          organizationId: 'org-oikka',
          priceCents: 1000,
        },
        { sub: 'user-1', role: UserRole.PROFESSOR },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.product.create).not.toHaveBeenCalled();
  });
});
