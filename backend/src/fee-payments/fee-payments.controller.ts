import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { DojoRole } from '@prisma/client'
import type { Response } from 'express'
import { Public } from '../auth/decorators/public.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator'
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard'
import { FeePaymentsService } from './fee-payments.service'

type MercadoPagoNotification = {
  type?: string
  topic?: string
  data?: { id?: string | number }
}

@Controller('dojos/:dojoId/payments')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoPaymentsController {
  constructor(private readonly payments: FeePaymentsService) {}

  @Get('account')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  account(@Param('dojoId') dojoId: string) {
    return this.payments.account(dojoId)
  }

  @Post('account/connect')
  @DojoRoles(DojoRole.PROFESSOR)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  connect(@Param('dojoId') dojoId: string, @Req() req) {
    return this.payments.connectUrl(dojoId, req.user.sub)
  }

  @Delete('account')
  @DojoRoles(DojoRole.PROFESSOR)
  disconnect(@Param('dojoId') dojoId: string, @Req() req) {
    return this.payments.disconnect(dojoId, req.user.sub)
  }
}

@Controller('payments')
export class FeePaymentsController {
  constructor(private readonly payments: FeePaymentsService) {}

  @Public()
  @Get('mercadopago/oauth')
  async oauth(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Res() res: Response,
  ) {
    res.redirect(302, await this.payments.finishConnect(code, state))
  }

  /** Notifications for monthly fees; `pago` is our checkout id, set in the preference's notification_url. */
  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @HttpCode(200)
  @Post('mercadopago/notifications')
  notification(@Query() query: Record<string, string | undefined>, @Body() body: MercadoPagoNotification) {
    const paymentId = query['data.id'] ?? query.id ?? (body?.data?.id != null ? String(body.data.id) : undefined)
    const topic = query.type ?? query.topic ?? body?.type ?? body?.topic
    return this.payments.handleNotification(query.pago, topic, paymentId)
  }

  @UseGuards(JwtAuthGuard)
  @Post('fees/:dojoId/:studentId/mandate')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  startMandate(@Param('dojoId') dojoId: string, @Param('studentId') studentId: string, @Req() req) {
    return this.payments.startMandate(dojoId, studentId, req.user.sub)
  }

  @UseGuards(JwtAuthGuard)
  @Delete('fees/:dojoId/:studentId/mandate')
  cancelMandate(@Param('dojoId') dojoId: string, @Param('studentId') studentId: string, @Req() req) {
    return this.payments.cancelMandate(dojoId, studentId, req.user.sub)
  }

  @UseGuards(JwtAuthGuard)
  @Post('mandates/:mandateId/sync')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  syncMandate(@Param('mandateId') mandateId: string, @Req() req) {
    return this.payments.syncMandate(mandateId, req.user.sub)
  }

  @UseGuards(JwtAuthGuard)
  @Post('fees/:entryId/checkout')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  checkout(@Param('entryId') entryId: string, @Req() req) {
    return this.payments.startCheckout(entryId, req.user.sub)
  }

  @UseGuards(JwtAuthGuard)
  @Post('checkouts/:checkoutId/sync')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  sync(@Param('checkoutId') checkoutId: string, @Req() req) {
    return this.payments.sync(checkoutId, req.user.sub)
  }
}
