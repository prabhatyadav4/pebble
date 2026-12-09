import { ConflictException } from '@nestjs/common';
import { EscrowMode, EscrowStatus } from '@prisma/client';
import {
  assertEscrowTransition,
  isEscrowTransitionAllowed,
} from './escrow-state-machine';

describe('escrow transition table', () => {
  it('rejects every transition not listed as legal', () => {
    const legal = new Set([
      'SCHEDULED:CREATED:RESERVED',
      'HANDOVER:CREATED:RESERVED',
      'INSPECTION:CREATED:RESERVED',
      'HANDOVER:RESERVED:DELIVERED',
      'INSPECTION:RESERVED:DELIVERED',
      'SCHEDULED:RESERVED:RELEASED',
      'SCHEDULED:RESERVED:REFUNDED',
      'HANDOVER:RESERVED:REFUNDED',
      'INSPECTION:RESERVED:REFUNDED',
      'HANDOVER:DELIVERED:RELEASED',
      'INSPECTION:DELIVERED:RELEASED',
      'HANDOVER:DELIVERED:DISPUTED',
      'INSPECTION:DELIVERED:DISPUTED',
      'HANDOVER:DISPUTED:RESOLVED',
      'INSPECTION:DISPUTED:RESOLVED',
    ]);

    for (const mode of Object.values(EscrowMode)) {
      for (const from of Object.values(EscrowStatus)) {
        for (const to of Object.values(EscrowStatus)) {
          const expected = legal.has(`${mode}:${from}:${to}`);
          expect(isEscrowTransitionAllowed(mode, from, to)).toBe(expected);
          if (!expected) {
            expect(() => assertEscrowTransition(mode, from, to)).toThrow(
              ConflictException,
            );
          }
        }
      }
    }
  });

  it.each([
    ['SCHEDULED', 'CREATED', 'RESERVED'],
    ['HANDOVER', 'CREATED', 'RESERVED'],
    ['INSPECTION', 'CREATED', 'RESERVED'],
    ['HANDOVER', 'RESERVED', 'DELIVERED'],
    ['INSPECTION', 'RESERVED', 'DELIVERED'],
    ['SCHEDULED', 'RESERVED', 'RELEASED'],
    ['SCHEDULED', 'RESERVED', 'REFUNDED'],
    ['HANDOVER', 'RESERVED', 'REFUNDED'],
    ['INSPECTION', 'RESERVED', 'REFUNDED'],
    ['HANDOVER', 'DELIVERED', 'RELEASED'],
    ['INSPECTION', 'DELIVERED', 'RELEASED'],
    ['HANDOVER', 'DELIVERED', 'DISPUTED'],
    ['INSPECTION', 'DELIVERED', 'DISPUTED'],
    ['HANDOVER', 'DISPUTED', 'RESOLVED'],
    ['INSPECTION', 'DISPUTED', 'RESOLVED'],
  ] as const)('allows %s %s -> %s', (mode, from, to) => {
    expect(isEscrowTransitionAllowed(mode, from, to)).toBe(true);
    expect(() => assertEscrowTransition(mode, from, to)).not.toThrow();
  });

  it.each([
    ['SCHEDULED', 'RESERVED', 'DELIVERED'],
    ['HANDOVER', 'RESERVED', 'RELEASED'],
    ['INSPECTION', 'RESERVED', 'RELEASED'],
    ['SCHEDULED', 'DELIVERED', 'RELEASED'],
    ['HANDOVER', 'CREATED', 'RELEASED'],
    ['INSPECTION', 'CREATED', 'REFUNDED'],
    ['HANDOVER', 'RELEASED', 'REFUNDED'],
    ['INSPECTION', 'REFUNDED', 'RESERVED'],
    ['HANDOVER', 'RESOLVED', 'RELEASED'],
  ] as const)('rejects %s %s -> %s', (mode, from, to) => {
    expect(isEscrowTransitionAllowed(mode, from, to)).toBe(false);
    expect(() => assertEscrowTransition(mode, from, to)).toThrow(
      ConflictException,
    );
  });
});
