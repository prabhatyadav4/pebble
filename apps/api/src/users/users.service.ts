import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma, User } from '@prisma/client';
import {
  profileUpdateInputSchema,
  type Profile,
  type ProfileUpdateInput,
} from '@pebble/shared';
import { PrismaService } from '../prisma/prisma.service';

export const PROFILE_SELECT = {
  id: true,
  publicId: true,
  username: true,
  displayName: true,
  avatar: true,
  status: true,
} as const;

export type ProfileRecord = Pick<
  User,
  'id' | 'publicId' | 'username' | 'displayName' | 'avatar' | 'status'
>;
export type UserTarget = { toUserId?: string; publicId?: string };

export function toProfile(user: ProfileRecord): Profile {
  return {
    id: user.id,
    publicId: user.publicId,
    username: user.username,
    displayName: user.displayName,
    avatar: user.avatar,
  };
}

@Injectable()
export class UsersService {
  private readonly publicAppUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.publicAppUrl = config.get<string>(
      'PUBLIC_APP_URL',
      'https://localhost:5173',
    );
  }

  async getProfile(userId: string): Promise<Profile> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PROFILE_SELECT,
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new NotFoundException('Pebble profile not found.');
    }
    return toProfile(user);
  }

  async getReceiveLink(userId: string): Promise<{ url: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { publicId: true, status: true },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new NotFoundException('Pebble profile not found.');
    }
    return {
      url: new URL(
        `/pay/${encodeURIComponent(user.publicId)}`,
        this.publicAppUrl,
      ).toString(),
    };
  }

  async updateProfile(
    userId: string,
    input: ProfileUpdateInput,
  ): Promise<Profile> {
    const parsedInput = profileUpdateInputSchema.parse(input);
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: parsedInput,
      select: PROFILE_SELECT,
    });
    return toProfile(user);
  }

  async searchByUsername(userId: string, username: string): Promise<Profile[]> {
    const users = await this.prisma.user.findMany({
      where: {
        id: { not: userId },
        status: 'ACTIVE',
        username: { contains: username, mode: 'insensitive' },
      },
      select: PROFILE_SELECT,
      orderBy: { username: 'asc' },
      take: 20,
    });
    return users.map(toProfile);
  }

  async findByPublicId(publicId: string): Promise<Profile> {
    const user = await this.prisma.user.findUnique({
      where: { publicId },
      select: PROFILE_SELECT,
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new NotFoundException('Pebble user not found.');
    }
    return toProfile(user);
  }

  async resolveTarget(
    transaction: Prisma.TransactionClient,
    target: UserTarget,
  ): Promise<ProfileRecord> {
    const user = target.publicId
      ? await transaction.user.findUnique({
          where: { publicId: target.publicId },
          select: PROFILE_SELECT,
        })
      : target.toUserId
        ? await transaction.user.findUnique({
            where: { id: target.toUserId },
            select: PROFILE_SELECT,
          })
        : null;
    if (!user || user.status !== 'ACTIVE') {
      throw new NotFoundException('Pebble user not found.');
    }
    return user;
  }
}
