import { useId, type InputHTMLAttributes } from 'react';
import { SketchStroke } from './SketchStroke';

type SketchInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
};

export function SketchInput({
  className = '',
  disabled = false,
  error,
  hint,
  id,
  label,
  ...inputProps
}: SketchInputProps) {
  const generatedId = useId();
  const inputId = id ?? `sketch-input-${generatedId}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const descriptionIds =
    [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-2">
      <label className="block font-medium text-ink" htmlFor={inputId}>
        {label}
      </label>
      <div className="relative isolate focus-within:z-20 focus-within:rounded-xl focus-within:ring-2 focus-within:ring-ink focus-within:ring-offset-2 focus-within:ring-offset-paper">
        <input
          {...inputProps}
          aria-describedby={descriptionIds}
          aria-invalid={error ? true : undefined}
          className={`sketch-transition min-h-12 w-full rounded-xl bg-paper px-4 py-3 text-ink placeholder:text-pencil focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-shade disabled:text-pencil ${className}`}
          disabled={disabled}
          id={inputId}
        />
        <SketchStroke
          color={error ? '#222222' : '#666666'}
          innerColor="#c4c4bf"
        />
      </div>
      {hint && (
        <p className="text-sm text-pencil" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="text-sm font-medium text-ink" id={errorId}>
          Error: {error}
        </p>
      )}
    </div>
  );
}
