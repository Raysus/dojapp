import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../authorization/decorators/roles.decorator';
import { RolesGuard } from '../authorization/guards/roles.guard';
import {
  InstructorCredentialsQueryDto,
  InstructorCredentialVersionDto,
  ReviewInstructorCredentialDto,
  UpdateInstructorCredentialDto,
} from './dto/instructor-credential.dto';
import {
  INSTRUCTOR_CREDENTIAL_MAX_BYTES,
  InstructorCredentialsService,
} from './instructor-credentials.service';

function fileResponse(
  response: Response,
  file: { name: string; mime: string; bytes: Uint8Array },
) {
  response.set({
    'Content-Type': file.mime,
    'Content-Disposition': `attachment; filename="acreditacion"; filename*=UTF-8''${encodeURIComponent(file.name).replace(/'/g, '%27')}`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  });
  response.send(Buffer.from(file.bytes));
}

@Controller('users/me/instructor-credentials')
@UseGuards(JwtAuthGuard)
export class InstructorCredentialsController {
  constructor(private readonly credentials: InstructorCredentialsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getOwn(@Req() req: AuthenticatedRequest) {
    return this.credentials.getOwn(req.user.sub);
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  saveOwn(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateInstructorCredentialDto,
  ) {
    return this.credentials.saveOwn(req.user.sub, dto);
  }

  @Put('document')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: INSTRUCTOR_CREDENTIAL_MAX_BYTES,
        files: 1,
        fields: 1,
        fieldSize: 100,
      },
    }),
  )
  uploadOwn(
    @Req() req: AuthenticatedRequest,
    @Body() dto: InstructorCredentialVersionDto,
    @UploadedFile()
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.credentials.uploadOwn(req.user.sub, dto.expectedVersion, file);
  }

  @Delete('document')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  removeOwn(
    @Req() req: AuthenticatedRequest,
    @Body() dto: InstructorCredentialVersionDto,
  ) {
    return this.credentials.removeOwnDocument(
      req.user.sub,
      dto.expectedVersion,
    );
  }

  @Get('document')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async downloadOwn(
    @Req() req: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    fileResponse(response, await this.credentials.downloadOwn(req.user.sub));
  }
}

@Controller('admin/instructor-credentials')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminInstructorCredentialsController {
  constructor(private readonly credentials: InstructorCredentialsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Req() req: AuthenticatedRequest,
    @Query() query: InstructorCredentialsQueryDto,
  ) {
    return this.credentials.listForAdmin(req.user.sub, query);
  }

  @Get(':userId')
  @Header('Cache-Control', 'no-store')
  get(
    @Req() req: AuthenticatedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.credentials.getForAdmin(req.user.sub, userId);
  }

  @Get(':userId/document')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async download(
    @Req() req: AuthenticatedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Res() response: Response,
  ) {
    fileResponse(
      response,
      await this.credentials.downloadForAdmin(req.user.sub, userId),
    );
  }

  @Post(':userId/review')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  review(
    @Req() req: AuthenticatedRequest,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: ReviewInstructorCredentialDto,
  ) {
    return this.credentials.review(req.user.sub, userId, dto);
  }
}
