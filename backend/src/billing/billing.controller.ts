import { Body, Controller, Get, Post } from '@nestjs/common'
import { Public } from '../auth/decorators/public.decorator'
import { BillingService } from './billing.service'
import { CreateBillingInquiryDto } from './dto/create-inquiry.dto'

@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Public()
  @Get('plans')
  listPlans() {
    return this.billing.listPublicPlans()
  }

  @Public()
  @Post('inquiries')
  createInquiry(@Body() dto: CreateBillingInquiryDto) {
    return this.billing.createInquiry(dto)
  }
}
