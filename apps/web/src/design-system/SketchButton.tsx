import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { SketchStroke } from './SketchStroke';

type SketchButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: 'primary' | 'secondary';
};

export function SketchButton({
  children,
  className = '',
  disabled = false,
  type = 'button',
  variant = 'primary',
  ...buttonProps
}: SketchButtonProps) {
  const strokeColor = disabled ? '#666666' : '#222222';
  const innerStrokeColor = variant === 'primary' ? '#999994' : '#c4c4bf';

  return (
    <button
      {...buttonProps}
      className={`sketch-transition relative isolate inline-flex min-h-11 items-center justify-center rounded-xl px-5 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink disabled:cursor-not-allowed disabled:bg-shade disabled:text-pencil ${
        variant === 'primary' ? 'bg-ink text-paper' : 'bg-paper text-ink'
      } ${className}`}
      disabled={disabled}
      type={type}
    >
      <span className="relative z-20">{children}</span>
      <SketchStroke color={strokeColor} innerColor={innerStrokeColor} />
    </button>
  );
}
