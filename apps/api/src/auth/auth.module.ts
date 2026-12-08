import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AccessTokenGuard } from './guards/access-token.guard';
import { RolesGuard } from './guards/roles.guard';
import { LedgerModule } from '../ledger/ledger.module';

@Module({
  imports: [
    LedgerModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('ACCESS_TOKEN_SECRET'),
        signOptions: {
          expiresIn: config.get<number>('ACCESS_TOKEN_TTL_SECONDS', 900),
          issuer: 'pebble-api',
          audience: 'pebble-web',
        },
        verifyOptions: {
          issuer: 'pebble-api',
          audience: 'pebble-web',
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AccessTokenGuard, RolesGuard],
  exports: [AuthService, AccessTokenGuard, RolesGuard, JwtModule],
})
export class AuthModule {}
