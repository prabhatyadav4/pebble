import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import Redis from 'ioredis';

export const ESCROW_QUEUE_NAME = 'escrow-timers';

export type EscrowQueuePayload =
  | { kind: 'scheduled-release'; escrowId: string }
  | { kind: 'delivery-refund'; escrowId: string }
  | { kind: 'inspection-release'; escrowId: string }
  | { kind: 'sweep' };

type SchedulableEscrow = {
  id: string;
  mode: 'SCHEDULED' | 'HANDOVER' | 'INSPECTION';
  status: string;
  scheduledAt: Date | null;
  deliveryDeadline: Date | null;
  inspectionEndsAt?: Date | null;
};

@Injectable()
export class EscrowQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EscrowQueueService.name);
  private readonly sweepIntervalMs: number;
  private readonly connection: Redis;
  private readonly queue: Queue<EscrowQueuePayload>;

  constructor(private readonly config: ConfigService) {
    this.sweepIntervalMs = config.get<number>(
      'ESCROW_SWEEP_INTERVAL_MS',
      60_000,
    );
    this.connection = new Redis(this.config.getOrThrow<string>('REDIS_URL'), {
      maxRetriesPerRequest: null,
    });
    this.connection.on('error', (error: Error) => {
      this.logger.error('Escrow Redis connection error.', error.stack);
    });
    this.queue = new Queue<EscrowQueuePayload>(ESCROW_QUEUE_NAME, {
      connection: this.connection,
    });
  }

  async onModuleInit(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'escrow-due-sweep',
      { every: this.sweepIntervalMs },
      {
        name: 'sweep',
        data: { kind: 'sweep' },
        opts: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 1_000 },
          removeOnComplete: 100,
        },
      },
    );
  }

  async scheduleEscrow(escrow: SchedulableEscrow): Promise<void> {
    if (escrow.status === 'RESERVED' && escrow.mode === 'SCHEDULED') {
      if (!escrow.scheduledAt) {
        throw new Error('Scheduled escrow is missing its release date.');
      }
      await this.addTimer('scheduled-release', escrow.id, escrow.scheduledAt);
      return;
    }

    if (
      escrow.status === 'RESERVED' &&
      escrow.mode !== 'SCHEDULED' &&
      escrow.deliveryDeadline
    ) {
      await this.addTimer(
        'delivery-refund',
        escrow.id,
        escrow.deliveryDeadline,
      );
      return;
    }

    if (
      escrow.status === 'DELIVERED' &&
      escrow.mode === 'INSPECTION' &&
      escrow.inspectionEndsAt
    ) {
      await this.addTimer(
        'inspection-release',
        escrow.id,
        escrow.inspectionEndsAt,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.queue.close();
    } finally {
      await this.connection.quit();
    }
  }

  private async addTimer(
    kind: Exclude<EscrowQueuePayload['kind'], 'sweep'>,
    escrowId: string,
    runAt: Date,
  ): Promise<void> {
    const jobId =
      kind === 'scheduled-release'
        ? `schedule-${escrowId}`
        : kind === 'delivery-refund'
          ? `delivery-${escrowId}`
          : `inspection-${escrowId}`;
    await this.queue.add(
      kind,
      { kind, escrowId },
      {
        jobId,
        delay: Math.max(0, runAt.getTime() - Date.now()),
        attempts: 5,
        backoff: { type: 'exponential', delay: 1_000 },
        removeOnComplete: 1_000,
        removeOnFail: 1_000,
      },
    );
  }
}
