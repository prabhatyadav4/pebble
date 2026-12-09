import { useEffect, useRef, useState } from 'react';
import type {
  RewardGameChallenge,
  RewardGameResult,
  RewardGameRun,
} from '@pebble/shared';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';

type RewardGameProps = {
  run: RewardGameRun;
  onComplete: (result: RewardGameResult) => void;
  onRestart: () => void;
};

type PatternSymbol = 'A' | 'B' | 'C' | 'D';

export function RewardGame({ run, onComplete, onRestart }: RewardGameProps) {
  switch (run.challenge.gameId) {
    case 'MEMORY_MATCH':
      return (
        <MemoryMatchGame challenge={run.challenge} onComplete={onComplete} />
      );
    case 'PEBBLE_CATCH':
      return (
        <PebbleCatchGame
          challenge={run.challenge}
          onComplete={onComplete}
          onRestart={onRestart}
        />
      );
    case 'PATTERN_TAP':
      return (
        <PatternTapGame challenge={run.challenge} onComplete={onComplete} />
      );
    case 'PEBBLE_SORT':
      return (
        <PebbleSortGame challenge={run.challenge} onComplete={onComplete} />
      );
  }
}

function MemoryMatchGame({
  challenge,
  onComplete,
}: {
  challenge: Extract<RewardGameChallenge, { gameId: 'MEMORY_MATCH' }>;
  onComplete: (result: RewardGameResult) => void;
}) {
  const [moves, setMoves] = useState<number[]>([]);
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const completionSent = useRef(false);

  useEffect(() => {
    if (flipped.length !== 2) return;
    const [first, second] = flipped;
    if (challenge.deck[first].symbol === challenge.deck[second].symbol) return;
    const timeout = window.setTimeout(() => setFlipped([]), 750);
    return () => window.clearTimeout(timeout);
  }, [challenge.deck, flipped]);

  useEffect(() => {
    if (matched.length !== challenge.deck.length || completionSent.current)
      return;
    completionSent.current = true;
    onComplete({ gameId: 'MEMORY_MATCH', moves });
  }, [challenge.deck.length, matched.length, moves, onComplete]);

  function flip(index: number) {
    if (
      flipped.length === 2 ||
      flipped.includes(index) ||
      matched.includes(index)
    ) {
      return;
    }
    setMoves((current) => [...current, index]);
    if (flipped.length === 1) {
      const first = flipped[0];
      setFlipped([first, index]);
      if (challenge.deck[first].symbol === challenge.deck[index].symbol) {
        setMatched((current) => [...current, first, index]);
        setFlipped([]);
      }
      return;
    }
    setFlipped([index]);
  }

  return (
    <SketchCard className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-2xl font-semibold">Memory Match</h2>
        <p className="text-sm text-pencil">
          Turns: {Math.ceil(moves.length / 2)}
        </p>
      </div>
      <div
        aria-label="Memory Match cards"
        className="grid grid-cols-4 gap-2 sm:gap-3"
        role="group"
      >
        {challenge.deck.map((card, index) => {
          const isVisible = flipped.includes(index) || matched.includes(index);
          return (
            <button
              aria-label={`Card ${index + 1}${isVisible ? `, ${card.symbol}` : ', hidden'}`}
              aria-pressed={isVisible}
              className="sketch-transition flex aspect-square min-h-11 items-center justify-center rounded-xl border-2 border-pencil/50 bg-shade font-heading text-2xl font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-default"
              disabled={matched.includes(index)}
              key={index}
              onClick={() => flip(index)}
              type="button"
            >
              {isVisible ? card.symbol : '?'}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="text-sm text-pencil">
        {matched.length === challenge.deck.length
          ? 'All pairs found. Your round is ready to claim.'
          : 'Find all eight pairs. Select cards with a mouse, touch, or keyboard.'}
      </p>
    </SketchCard>
  );
}

function PebbleCatchGame({
  challenge,
  onComplete,
  onRestart,
}: {
  challenge: Extract<RewardGameChallenge, { gameId: 'PEBBLE_CATCH' }>;
  onComplete: (result: RewardGameResult) => void;
  onRestart: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState<number>(
    challenge.durationSeconds,
  );
  const [catches, setCatches] = useState(0);
  const completionSent = useRef(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setSecondsLeft((remaining) => Math.max(remaining - 1, 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (secondsLeft !== 0 || catches < challenge.targetCatches) return;
    if (completionSent.current) return;
    completionSent.current = true;
    onComplete({ gameId: 'PEBBLE_CATCH', catches });
  }, [catches, challenge.targetCatches, onComplete, secondsLeft]);

  const isFinished = secondsLeft === 0;
  return (
    <SketchCard className="space-y-4 text-center">
      <h2 className="font-heading text-2xl font-semibold">Pebble Catch</h2>
      <p aria-live="polite" className="font-heading text-3xl tabular-nums">
        {secondsLeft}s
      </p>
      <p className="text-sm text-pencil">
        Caught {catches} of {challenge.targetCatches} pebbles
      </p>
      <SketchButton
        className="w-full"
        disabled={isFinished || catches >= challenge.targetCatches}
        onClick={() =>
          setCatches((count) => Math.min(count + 1, challenge.targetCatches))
        }
      >
        {catches >= challenge.targetCatches
          ? 'Target caught'
          : 'Catch a pebble'}
      </SketchButton>
      {isFinished && catches < challenge.targetCatches && (
        <div className="space-y-3">
          <p role="status">Not quite ten this round. Give it another try.</p>
          <SketchButton onClick={onRestart} variant="secondary">
            Play again
          </SketchButton>
        </div>
      )}
      {isFinished && catches >= challenge.targetCatches && (
        <p aria-live="polite">Round complete. Your reward is ready to claim.</p>
      )}
    </SketchCard>
  );
}

function PatternTapGame({
  challenge,
  onComplete,
}: {
  challenge: Extract<RewardGameChallenge, { gameId: 'PATTERN_TAP' }>;
  onComplete: (result: RewardGameResult) => void;
}) {
  const [showPattern, setShowPattern] = useState(true);
  const [entered, setEntered] = useState<PatternSymbol[]>([]);
  const [mistake, setMistake] = useState(false);
  const completionSent = useRef(false);

  useEffect(() => {
    if (!showPattern) return;
    const timeout = window.setTimeout(() => setShowPattern(false), 2500);
    return () => window.clearTimeout(timeout);
  }, [showPattern]);

  function tap(symbol: PatternSymbol) {
    if (showPattern || mistake || completionSent.current) return;
    const next = [...entered, symbol];
    setEntered(next);
    if (symbol !== challenge.sequence[next.length - 1]) {
      setMistake(true);
      return;
    }
    if (next.length === challenge.sequence.length) {
      completionSent.current = true;
      onComplete({ gameId: 'PATTERN_TAP', sequence: next });
    }
  }

  function replayPattern() {
    completionSent.current = false;
    setEntered([]);
    setMistake(false);
    setShowPattern(true);
  }

  return (
    <SketchCard className="space-y-4">
      <h2 className="font-heading text-2xl font-semibold">Pattern Tap</h2>
      <p aria-live="polite" className="text-sm text-pencil">
        {showPattern
          ? `Memorize: ${challenge.sequence.join(' · ')}`
          : mistake
            ? 'That was not the pattern. Review it and try again.'
            : `Repeat the pattern (${entered.length}/${challenge.sequence.length}).`}
      </p>
      {mistake && (
        <SketchButton onClick={replayPattern} variant="secondary">
          Review pattern
        </SketchButton>
      )}
      <div
        className="grid grid-cols-2 gap-3"
        role="group"
        aria-label="Pattern keys"
      >
        {(['A', 'B', 'C', 'D'] as const).map((symbol) => (
          <SketchButton
            disabled={showPattern || mistake}
            key={symbol}
            onClick={() => tap(symbol)}
            variant="secondary"
          >
            {symbol}
          </SketchButton>
        ))}
      </div>
    </SketchCard>
  );
}

function PebbleSortGame({
  challenge,
  onComplete,
}: {
  challenge: Extract<RewardGameChallenge, { gameId: 'PEBBLE_SORT' }>;
  onComplete: (result: RewardGameResult) => void;
}) {
  const [placements, setPlacements] = useState<
    Record<string, 'SMALL' | 'MEDIUM' | 'LARGE'>
  >({});
  const [sortError, setSortError] = useState(false);
  const completionSent = useRef(false);

  useEffect(() => {
    if (
      completionSent.current ||
      Object.keys(placements).length !== challenge.items.length
    ) {
      return;
    }
    const allCorrect = challenge.items.every(({ id, size }) => {
      const expected = size === 1 ? 'SMALL' : size === 2 ? 'MEDIUM' : 'LARGE';
      return placements[id] === expected;
    });
    if (!allCorrect) {
      setSortError(true);
      return;
    }
    completionSent.current = true;
    setSortError(false);
    onComplete({
      gameId: 'PEBBLE_SORT',
      placements: challenge.items.map((item) => ({
        itemId: item.id,
        category: placements[item.id],
      })),
    });
  }, [challenge.items, onComplete, placements]);

  return (
    <SketchCard className="space-y-4">
      <h2 className="font-heading text-2xl font-semibold">Pebble Sort</h2>
      <p className="text-sm text-pencil">
        Assign each pebble to its size group. These controls work with keyboard
        and touch.
      </p>
      {sortError && (
        <p aria-live="polite" className="text-sm text-pencil">
          Some sizes do not match yet. Adjust the groups and try again.
        </p>
      )}
      <ul className="space-y-3">
        {challenge.items.map((item, index) => (
          <li
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-shade p-3"
            key={item.id}
          >
            <span className="flex items-center gap-3">
              <span aria-hidden="true" className="flex h-8 w-12 items-center">
                <span
                  className="inline-block rounded-full bg-pencil"
                  style={{
                    height: `${8 + item.size * 5}px`,
                    width: `${12 + item.size * 8}px`,
                  }}
                />
              </span>
              <span>Pebble {index + 1}</span>
            </span>
            <div
              aria-label={`Choose a size for pebble ${index + 1}`}
              className="flex gap-1"
              role="group"
            >
              {(['SMALL', 'MEDIUM', 'LARGE'] as const).map((category) => (
                <button
                  aria-pressed={placements[item.id] === category}
                  className={`min-h-11 rounded-lg border px-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                    placements[item.id] === category
                      ? 'border-ink bg-ink text-paper'
                      : 'border-pencil/50 bg-paper text-ink'
                  }`}
                  disabled={completionSent.current}
                  key={category}
                  onClick={() =>
                    setPlacements((current) => ({
                      ...current,
                      [item.id]: category,
                    }))
                  }
                  type="button"
                >
                  {category.toLowerCase()}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </SketchCard>
  );
}
