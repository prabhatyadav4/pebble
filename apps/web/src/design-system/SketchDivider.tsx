import type { HTMLAttributes } from 'react';

type SketchDividerProps = HTMLAttributes<HTMLHRElement>;

export function SketchDivider({
  className = '',
  ...dividerProps
}: SketchDividerProps) {
  return (
    <hr
      {...dividerProps}
      className={`border-0 border-t border-dashed border-stone ${className}`}
    />
  );
}
