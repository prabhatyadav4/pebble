import type { HTMLAttributes, ReactNode } from 'react';
import { SketchStroke } from './SketchStroke';

type SketchTagProps = HTMLAttributes<HTMLSpanElement> & {
  children: ReactNode;
  tone?: 'ink' | 'pencil' | 'shade';
};

export function SketchTag({
  children,
  className = '',
  tone = 'shade',
  ...tagProps
}: SketchTagProps) {
  const toneClass =
    tone === 'ink'
      ? 'bg-ink text-paper'
      : tone === 'pencil'
        ? 'bg-paper text-pencil'
        : 'bg-shade text-ink';
  const strokeColor =
    tone === 'ink' ? '#222222' : tone === 'pencil' ? '#666666' : '#999994';
  const innerStrokeColor = '#c4c4bf';

  return (
    <span
      {...tagProps}
      className={`relative isolate inline-flex min-h-8 items-center rounded-full px-3 py-1 text-xs font-semibold tracking-wide ${toneClass} ${className}`}
    >
      <span className="relative z-20">{children}</span>
      <SketchStroke
        color={strokeColor}
        innerColor={innerStrokeColor}
        shape="ellipse"
      />
    </span>
  );
}
