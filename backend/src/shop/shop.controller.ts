import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { CheckoutDto } from './dto/shop.dto';
import { ShopService } from './shop.service';

type AuthedRequest = { user?: { sub: string } };

@Controller('shop')
export class ShopController {
  constructor(private shop: ShopService) {}

  @Public()
  @Post('checkout')
  checkout(@Body() dto: CheckoutDto, @Req() req: AuthedRequest) {
    return this.shop.checkout(dto, req.user?.sub);
  }

  @Public()
  @Get('orders/:id')
  getOrder(@Param('id') id: string) {
    return this.shop.getOrder(id);
  }
}
