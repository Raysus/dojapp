import { Module } from '@nestjs/common';
import { OikkaAffiliationsController } from './oikka-affiliations.controller';

@Module({ controllers: [OikkaAffiliationsController] })
export class OikkaAffiliationsModule {}
