import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../authorization/decorators/roles.decorator';
import { CreateProductDto } from '../shop/dto/shop.dto';
import { ShopService } from '../shop/shop.service';

type AuthedRequest = { user: { sub: string; role: UserRole } };

@Controller('cms')
export class CmsController {
  constructor(private shop: ShopService) {}

  @Get('products')
  @Roles(UserRole.ADMIN, UserRole.PROFESSOR)
  listProducts(@Req() req: AuthedRequest) {
    return this.shop.listCmsProducts(req.user);
  }

  @Post('products')
  @Roles(UserRole.ADMIN, UserRole.PROFESSOR)
  createProduct(@Body() dto: CreateProductDto, @Req() req: AuthedRequest) {
    return this.shop.createProduct(dto, req.user);
  }
}
