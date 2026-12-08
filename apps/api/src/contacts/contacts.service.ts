import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  contactCreateInputSchema,
  contactUpdateInputSchema,
  type Contact,
  type ContactCreateInput,
  type ContactUpdateInput,
} from '@pebble/shared';
import { PrismaService } from '../prisma/prisma.service';
import { toProfile, UsersService } from '../users/users.service';

const CONTACT_INCLUDE = {
  contactUser: {
    select: {
      id: true,
      publicId: true,
      username: true,
      displayName: true,
      avatar: true,
      status: true,
    },
  },
} as const;

@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
  ) {}

  async list(ownerId: string): Promise<Contact[]> {
    const contacts = await this.prisma.contact.findMany({
      where: { ownerId },
      include: CONTACT_INCLUDE,
      orderBy: [{ favorite: 'desc' }, { createdAt: 'desc' }],
    });
    return contacts.map((contact) => this.toContact(contact));
  }

  async add(ownerId: string, input: ContactCreateInput): Promise<Contact> {
    const parsedInput = contactCreateInputSchema.parse(input);
    try {
      const contact = await this.prisma.$transaction(async (transaction) => {
        const user = await this.usersService.resolveTarget(
          transaction,
          parsedInput,
        );
        if (user.id === ownerId) {
          throw new ConflictException('You cannot add yourself as a contact.');
        }
        return transaction.contact.create({
          data: {
            ownerId,
            contactUserId: user.id,
            nickname: parsedInput.nickname || null,
          },
          include: CONTACT_INCLUDE,
        });
      });
      return this.toContact(contact);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('This user is already a contact.');
      }
      throw error;
    }
  }

  async update(
    ownerId: string,
    contactId: string,
    input: ContactUpdateInput,
  ): Promise<Contact> {
    const parsedInput = contactUpdateInputSchema.parse(input);
    const changed = await this.prisma.contact.updateMany({
      where: { id: contactId, ownerId },
      data: parsedInput,
    });
    if (changed.count === 0) {
      throw new NotFoundException('Contact not found.');
    }
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, ownerId },
      include: CONTACT_INCLUDE,
    });
    if (!contact) {
      throw new NotFoundException('Contact not found.');
    }
    return this.toContact(contact);
  }

  async remove(ownerId: string, contactId: string): Promise<void> {
    const removed = await this.prisma.contact.deleteMany({
      where: { id: contactId, ownerId },
    });
    if (removed.count === 0) {
      throw new NotFoundException('Contact not found.');
    }
  }

  private toContact(
    contact: Prisma.ContactGetPayload<{ include: typeof CONTACT_INCLUDE }>,
  ): Contact {
    return {
      id: contact.id,
      nickname: contact.nickname,
      favorite: contact.favorite,
      createdAt: contact.createdAt.toISOString(),
      user: toProfile(contact.contactUser),
    };
  }
}
