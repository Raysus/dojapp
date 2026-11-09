import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { BillingService } from './billing.service';
import { CreateBillingInquiryDto } from './dto/create-inquiry.dto';
import { isValidMercadoPagoSignature } from './mercadopago.signature';
import { PlanSubscriptionService } from './plan-subscription.service';
import { FeePaymentsService } from '../fee-payments/fee-payments.service';

type MercadoPagoNotification = {
  type?: string;
  topic?: string;
  data?: { id?: string | number };
};

@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly subscriptions: PlanSubscriptionService,
    private readonly fees: FeePaymentsService,
  ) {}

  @Public()
  @Get('plans')
  listPlans() {
    return this.billing.listPublicPlans();
  }

  @Public()
  @Get('payment-fee')
  paymentFee() {
    return this.billing.getMarketplaceFee();
  }

  @Public()
  @Post('inquiries')
  createInquiry(@Body() dto: CreateBillingInquiryDto) {
    return this.billing.createInquiry(dto);
  }

  /** Mercado Pago webhook. The payload is only a hint: the state is always re-read from its API. */
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @Post('mercadopago/notifications')
  async mercadoPagoNotification(
    @Query() query: Record<string, string | undefined>,
    @Body() body: MercadoPagoNotification,
    @Headers('x-signature') signature?: string,
    @Headers('x-request-id') requestId?: string,
  ) {
    const dataId =
      query['data.id'] ??
      query.id ??
      (body?.data?.id != null ? String(body.data.id) : undefined);
    const topic = query.type ?? query.topic ?? body?.type ?? body?.topic;

    const secret = process.env.MP_WEBHOOK_SECRET?.trim();
    if (!secret && process.env.NODE_ENV === 'production') {
      throw new UnauthorizedException();
    }
    if (
      secret &&
      !isValidMercadoPagoSignature({
        secret,
        signature,
        requestId,
        dataId: query['data.id'] ?? dataId,
      })
    ) {
      throw new UnauthorizedException();
    }

    const plan = await this.subscriptions.handleNotification(topic, dataId);
    if (!plan.ignored) return plan;
    return this.fees.handleSubscriptionNotification(topic, dataId);
  }
}
