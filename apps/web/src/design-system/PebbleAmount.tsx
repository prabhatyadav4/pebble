import { Pebble } from './Pebble';

type PebbleAmountProps = {
  value: bigint | number;
  size?: number;
  className?: string;
};

const pebbleNumberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

export function PebbleAmount({
  value,
  size = 28,
  className = '',
}: PebbleAmountProps) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw new RangeError(
      'PebbleAmount requires a safe integer or bigint value.',
    );
  }

  const formattedValue = pebbleNumberFormatter.format(value);

  return (
    <span
      aria-label={`${formattedValue} Pebbles`}
      className={`inline-flex items-center gap-2 font-heading font-semibold tabular-nums text-ink ${className}`}
      role="img"
      style={{ fontSize: `${size}px`, lineHeight: 1.1 }}
    >
      <Pebble decorative size={size} />
      <span aria-hidden="true">{formattedValue}</span>
    </span>
  );
}
