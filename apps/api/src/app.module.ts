import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { validateEnvironment } from './config/environment';
import { HealthController } from './health/health.controller';
import { RequestLoggingMiddleware } from './common/request-logging.middleware';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { WalletModule } from './wallet/wallet.module';
import { UsersModule } from './users/users.module';
import { ContactsModule } from './contacts/contacts.module';
import { NotificationsModule } from './notifications/notifications.module';
import { TransfersModule } from './transfers/transfers.module';
import { PaymentRequestsModule } from './payment-requests/payment-requests.module';
import { TransactionsModule } from './transactions/transactions.module';
import { EscrowsModule } from './escrows/escrows.module';
import { RewardsModule } from './rewards/rewards.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '../../.env',
      validate: validateEnvironment,
    }),
    PrismaModule,
    AuthModule,
    WalletModule,
    UsersModule,
    ContactsModule,
    NotificationsModule,
    TransfersModule,
    PaymentRequestsModule,
    TransactionsModule,
    EscrowsModule,
    RewardsModule,
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [{ ttl: 60_000, limit: 10 }],
        storage: new ThrottlerStorageRedisService(
          config.getOrThrow<string>('REDIS_URL'),
        ),
      }),
    }),
  ],
  controllers: [HealthController],
  providers: [RequestLoggingMiddleware],
})
export class AppModule {}
