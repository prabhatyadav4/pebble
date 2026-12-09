import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Worker, type Job } from 'bullmq';
import Redis from 'ioredis';
import { EscrowsService } from './escrows.service';
import {
  ESCROW_QUEUE_NAME,
  type EscrowQueuePayload,
} from './escrow-queue.service';

@Injectable()
export class EscrowWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EscrowWorkerService.name);
  private worker?: Worker<EscrowQueuePayload>;
  private connection?: Redis;

  constructor(
    private readonly escrowsService: EscrowsService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    this.connection = new Redis(this.config.getOrThrow<string>('REDIS_URL'), {
      maxRetriesPerRequest: null,
    });
    this.connection.on('error', (error: Error) => {
      this.logger.error('Escrow worker Redis connection error.', error.stack);
    });
    this.worker = new Worker<EscrowQueuePayload>(
      ESCROW_QUEUE_NAME,
      async (job: Job<EscrowQueuePayload>) => {
        if (job.data.kind === 'sweep') {
          await this.escrowsService.sweepDueEscrows();
          return;
        }
        await this.escrowsService.processDueEscrow(job.data.escrowId);
      },
      { connection: this.connection },
    );
    this.worker.on('failed', (job, error) => {
      this.logger.error(
        `Escrow timer job ${job?.id ?? 'unknown'} failed.`,
        error.stack,
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.worker?.close();
    } finally {
      await this.connection?.quit();
    }
  }
}
