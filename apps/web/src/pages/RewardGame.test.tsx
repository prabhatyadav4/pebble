import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RewardGameRun } from '@pebble/shared';
import { RewardGame } from './RewardGame';

describe('RewardGame', () => {
  it('completes Memory Match after every pair is found', () => {
    const onComplete = vi.fn();
    const symbols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
    const run: RewardGameRun = {
      runId: 'memory-run',
      expiresAt: '2026-12-09T20:00:00.000Z',
      minDurationSeconds: 10,
      challenge: {
        gameId: 'MEMORY_MATCH',
        deck: Array.from({ length: 16 }, (_, index) => ({
          index,
          symbol: symbols[Math.floor(index / 2)],
        })),
      },
    };

    render(
      <RewardGame onComplete={onComplete} onRestart={vi.fn()} run={run} />,
    );

    for (let first = 0; first < 16; first += 2) {
      fireEvent.click(
        screen.getByRole('button', { name: `Card ${first + 1}, hidden` }),
      );
      fireEvent.click(
        screen.getByRole('button', { name: `Card ${first + 2}, hidden` }),
      );
    }

    expect(onComplete).toHaveBeenCalledWith({
      gameId: 'MEMORY_MATCH',
      moves: Array.from({ length: 16 }, (_, index) => index),
    });
  });

  it('completes Pebble Sort using accessible size controls', () => {
    const onComplete = vi.fn();
    const run: RewardGameRun = {
      runId: 'run-1',
      expiresAt: '2026-12-09T20:00:00.000Z',
      minDurationSeconds: 8,
      challenge: {
        gameId: 'PEBBLE_SORT',
        items: [
          { id: 'pebble-1', size: 1 },
          { id: 'pebble-2', size: 2 },
          { id: 'pebble-3', size: 3 },
          { id: 'pebble-4', size: 1 },
          { id: 'pebble-5', size: 2 },
          { id: 'pebble-6', size: 3 },
          { id: 'pebble-7', size: 1 },
          { id: 'pebble-8', size: 2 },
          { id: 'pebble-9', size: 3 },
        ],
      },
    };
    const challenge = run.challenge;
    if (challenge.gameId !== 'PEBBLE_SORT') {
      throw new Error('Expected a Pebble Sort challenge.');
    }

    render(
      <RewardGame onComplete={onComplete} onRestart={vi.fn()} run={run} />,
    );

    for (const [index, category] of [
      'small',
      'medium',
      'large',
      'small',
      'medium',
      'large',
      'small',
      'medium',
      'large',
    ].entries()) {
      const group = screen.getByRole('group', {
        name: `Choose a size for pebble ${index + 1}`,
      });
      fireEvent.click(within(group).getByRole('button', { name: category }));
    }

    expect(onComplete).toHaveBeenCalledWith({
      gameId: 'PEBBLE_SORT',
      placements: challenge.items.map((item) => ({
        itemId: item.id,
        category:
          item.size === 1 ? 'SMALL' : item.size === 2 ? 'MEDIUM' : 'LARGE',
      })),
    });
  });
});
