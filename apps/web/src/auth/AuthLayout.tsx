import type { ReactNode } from 'react';
import { SketchCard } from '../design-system/SketchCard';
import { SketchTag } from '../design-system/SketchTag';

export function AuthLayout({
  children,
  description,
  title,
}: {
  children: ReactNode;
  description: string;
  title: string;
}) {
  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div className="space-y-3">
        <SketchTag tone="ink">Your Pebble account</SketchTag>
        <h1 className="font-heading text-4xl font-semibold">{title}</h1>
        <p className="text-pencil">{description}</p>
      </div>
      <SketchCard>
        <div className="space-y-5">{children}</div>
      </SketchCard>
    </div>
  );
}
