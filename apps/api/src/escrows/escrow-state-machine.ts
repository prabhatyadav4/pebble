import { ConflictException } from '@nestjs/common';
import type { EscrowMode, EscrowStatus } from '@prisma/client';

type TransitionTable = Partial<
  Record<EscrowStatus, Partial<Record<EscrowStatus, readonly EscrowMode[]>>>
>;

const allModes: readonly EscrowMode[] = ['SCHEDULED', 'HANDOVER', 'INSPECTION'];
const deliveryModes: readonly EscrowMode[] = ['HANDOVER', 'INSPECTION'];

const transitions: TransitionTable = {
  CREATED: { RESERVED: allModes },
  RESERVED: {
    DELIVERED: deliveryModes,
    RELEASED: ['SCHEDULED'],
    REFUNDED: allModes,
  },
  DELIVERED: {
    DISPUTED: deliveryModes,
    RELEASED: deliveryModes,
  },
  DISPUTED: { RESOLVED: deliveryModes },
};

export function isEscrowTransitionAllowed(
  mode: EscrowMode,
  from: EscrowStatus,
  to: EscrowStatus,
): boolean {
  return transitions[from]?.[to]?.includes(mode) ?? false;
}

export function assertEscrowTransition(
  mode: EscrowMode,
  from: EscrowStatus,
  to: EscrowStatus,
): void {
  if (!isEscrowTransitionAllowed(mode, from, to)) {
    throw new ConflictException(
      `Illegal escrow transition: ${from} -> ${to} for ${mode}.`,
    );
  }
}
