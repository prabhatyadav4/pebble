import type { ReactNode } from 'react';
import { SketchStroke } from './SketchStroke';

type SketchBoxProps = {
  children: ReactNode;
  className?: string;
};

export function SketchBox({ children, className = '' }: SketchBoxProps) {
  return (
    <div className={`relative isolate rounded-xl p-5 ${className}`}>
      <SketchStroke />
      <div className="relative z-20">{children}</div>
    </div>
  );
}
