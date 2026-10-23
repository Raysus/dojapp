import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CmsController } from './cms.controller';
import { ShopController } from './shop.controller';
import { ShopService } from './shop.service';

@Module({
  imports: [CatalogModule, AuthorizationModule],
  controllers: [ShopController, CmsController],
  providers: [ShopService],
})
export class ShopModule {}
