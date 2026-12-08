import type { HTMLAttributes, ReactNode } from 'react';
import { SketchStroke } from './SketchStroke';

type SketchCardProps = HTMLAttributes<HTMLElement> & {
  children: ReactNode;
};

export function SketchCard({
  children,
  className = '',
  ...cardProps
}: SketchCardProps) {
  return (
    <article
      {...cardProps}
      className={`sketch-transition relative isolate rounded-2xl bg-paper p-5 shadow-[0_3px_8px_rgba(34,34,34,0.06)] hover:shadow-[0_5px_12px_rgba(34,34,34,0.1)] ${className}`}
    >
      <SketchStroke color="#666666" innerColor="#c4c4bf" />
      <div className="relative z-20">{children}</div>
    </article>
  );
}
