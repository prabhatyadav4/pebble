import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  contactCreateInputSchema,
  contactUpdateInputSchema,
  type Contact,
  type ContactCreateInput,
  type ContactUpdateInput,
} from '@pebble/shared';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import type { PublicUser } from '@pebble/shared';
import { ZodValidationPipe } from '../auth/pipes/zod-validation.pipe';
import { ContactsService } from './contacts.service';

const contactIdSchema = z.string().min(1).max(64);

@Controller('contacts')
@UseGuards(ThrottlerGuard, AccessTokenGuard)
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @Get()
  list(@CurrentUser() user: PublicUser): Promise<Contact[]> {
    return this.contactsService.list(user.id);
  }

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  add(
    @CurrentUser() user: PublicUser,
    @Body(new ZodValidationPipe(contactCreateInputSchema))
    input: ContactCreateInput,
  ): Promise<Contact> {
    return this.contactsService.add(user.id, input);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(contactIdSchema)) id: string,
    @Body(new ZodValidationPipe(contactUpdateInputSchema))
    input: ContactUpdateInput,
  ): Promise<Contact> {
    return this.contactsService.update(user.id, id, input);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: PublicUser,
    @Param('id', new ZodValidationPipe(contactIdSchema)) id: string,
  ): Promise<{ success: true }> {
    await this.contactsService.remove(user.id, id);
    return { success: true };
  }
}
