import { useId, useState, type InputHTMLAttributes } from 'react';
import { SketchStroke } from './SketchStroke';

type SketchInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
  showPasswordToggle?: boolean;
};

export function SketchInput({
  className = '',
  disabled = false,
  error,
  hint,
  id,
  label,
  showPasswordToggle = false,
  type = 'text',
  ...inputProps
}: SketchInputProps) {
  const generatedId = useId();
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const inputId = id ?? `sketch-input-${generatedId}`;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const descriptionIds =
    [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const canTogglePassword = showPasswordToggle && type === 'password';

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
          className={`sketch-transition min-h-12 w-full rounded-xl bg-paper px-4 py-3 text-ink placeholder:text-pencil focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-shade disabled:text-pencil ${canTogglePassword ? 'pr-16' : ''} ${className}`}
          disabled={disabled}
          id={inputId}
          type={canTogglePassword && isPasswordVisible ? 'text' : type}
        />
        {canTogglePassword && (
          <button
            aria-controls={inputId}
            aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
            aria-pressed={isPasswordVisible}
            className="absolute right-3 top-1/2 z-20 -translate-y-1/2 rounded-md px-2 py-1 text-sm font-medium text-ink underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ink"
            onClick={() => setIsPasswordVisible((visible) => !visible)}
            type="button"
          >
            {isPasswordVisible ? 'Hide' : 'Show'}
          </button>
        )}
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
