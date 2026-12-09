import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { LedgerModule } from '../ledger/ledger.module';
import { UsersModule } from '../users/users.module';
import { EscrowsController } from './escrows.controller';
import { EscrowQueueService } from './escrow-queue.service';
import { EscrowWorkerService } from './escrow-worker.service';
import { EscrowsService } from './escrows.service';
import { InspectionController } from './inspection.controller';
import { InspectionService } from './inspection.service';

@Module({
  imports: [AuthModule, LedgerModule, UsersModule],
  controllers: [EscrowsController, InspectionController],
  providers: [
    EscrowQueueService,
    EscrowWorkerService,
    EscrowsService,
    InspectionService,
  ],
  exports: [EscrowsService],
})
export class EscrowsModule {}
