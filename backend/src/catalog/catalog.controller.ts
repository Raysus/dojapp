import { Controller, Get, Param, Query } from '@nestjs/common';
import { IsNotEmpty, IsString } from 'class-validator';
import { Public } from '../auth/decorators/public.decorator';
import { CatalogService } from './catalog.service';

class ChannelQueryDto {
  @IsString()
  @IsNotEmpty()
  channel!: string;
}

@Public()
@Controller('public')
export class CatalogController {
  constructor(private catalog: CatalogService) {}

  @Get('channels/:slug')
  getChannel(@Param('slug') slug: string) {
    return this.catalog.getPublicChannel(slug);
  }

  @Get('products')
  listProducts(@Query() query: ChannelQueryDto) {
    return this.catalog.listPublicProducts(query.channel);
  }
}
