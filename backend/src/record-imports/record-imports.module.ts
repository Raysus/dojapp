import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RecordImportsController } from './record-imports.controller';
import { RecordImportsService } from './record-imports.service';

@Module({
  imports: [PrismaModule, AuthorizationModule, ConfigModule],
  controllers: [RecordImportsController],
  providers: [RecordImportsService],
})
export class RecordImportsModule {}
