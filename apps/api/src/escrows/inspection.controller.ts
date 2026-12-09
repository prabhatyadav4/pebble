import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  escrowIdSchema,
  escrowPinInputSchema,
  handoverVerificationInputSchema,
  idempotencyKeySchema,
  inspectionCodeInputSchema,
  inspectionRejectInputSchema,
  type PublicUser,
} from '@pebble/shared';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { ZodValidationPipe } from '../auth/pipes/zod-validation.pipe';
import { EscrowsService } from './escrows.service';
import { InspectionService, type InspectionUpload } from './inspection.service';

@Controller('escrows/:id')
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class InspectionController {
  constructor(
    private readonly inspections: InspectionService,
    private readonly escrows: EscrowsService,
  ) {}

  @Post('handover/verify')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  verifyHandover(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodValidationPipe(handoverVerificationInputSchema))
    input: { code: string },
  ) {
    return this.escrows.verifyHandover(
      user.id,
      escrowId,
      input.code,
      this.requireIdempotencyKey(key),
    );
  }

  @Post('inspection/link')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  createInspectionLink(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
  ) {
    return this.inspections.createAccessLink(user.id, escrowId);
  }

  @Get('inspection')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  getInspection(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Query('token') token: string | undefined,
  ) {
    return this.inspections.getInspection(user.id, escrowId, token);
  }

  @Post('inspection/proofs')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  uploadProof(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @UploadedFile() file: InspectionUpload | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Choose an image to upload.');
    }
    return this.inspections.uploadProof(user.id, escrowId, file);
  }

  @Post('inspection/code')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  setInspectionCode(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Body(new ZodValidationPipe(inspectionCodeInputSchema))
    input: { code: string },
  ) {
    return this.inspections.setVerificationCode(user.id, escrowId, input.code);
  }

  @Post('inspection/verify-code')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  verifyInspectionCode(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Body(new ZodValidationPipe(inspectionCodeInputSchema))
    input: { code: string },
  ) {
    return this.inspections.verifyCode(user.id, escrowId, input.code);
  }

  @Post('inspection/approve')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  approveInspection(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodValidationPipe(escrowPinInputSchema))
    input: { pin: string },
  ) {
    return this.escrows.confirm(
      user.id,
      escrowId,
      input.pin,
      this.requireIdempotencyKey(key),
    );
  }

  @Post('inspection/reject')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async rejectInspection(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(escrowIdSchema)) escrowId: string,
    @Body(new ZodValidationPipe(inspectionRejectInputSchema))
    input: { reason: string },
  ) {
    await this.inspections.requireBuyer(user.id, escrowId);
    return this.escrows.openDispute(user.id, escrowId, input.reason);
  }

  private requireIdempotencyKey(value: string | undefined): string {
    const parsed = idempotencyKeySchema.safeParse(value);
    if (!parsed.success) {
      throw new BadRequestException(
        'A valid Idempotency-Key header is required.',
      );
    }
    return parsed.data;
  }
}
