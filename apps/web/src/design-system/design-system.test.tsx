import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Pebble } from './Pebble';
import { PebbleAmount } from './PebbleAmount';
import { SketchButton } from './SketchButton';
import { SketchInput } from './SketchInput';

describe('Pebble design system', () => {
  it('renders the Pebble mark at the requested size', () => {
    render(<Pebble decorative size={200} />);

    expect(document.querySelector('svg')).toHaveAttribute('width', '200');
    expect(document.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });

  it('formats integer amounts with thousands separators and an accessible label', () => {
    render(<PebbleAmount size={24} value={1234567n} />);

    const amount = screen.getByRole('img', { name: '1,234,567 Pebbles' });
    expect(amount).toBeInTheDocument();
    expect(amount).toHaveClass('tabular-nums');
    expect(screen.getByText('1,234,567')).toBeInTheDocument();
  });

  it('rejects unsafe floating-point values for Pebble amounts', () => {
    expect(() => render(<PebbleAmount value={1.5} />)).toThrow(
      'PebbleAmount requires a safe integer or bigint value.',
    );
  });

  it('associates input labels and error descriptions accessibly', () => {
    render(<SketchInput error="Invalid value" label="Invite code" />);

    const input = screen.getByRole('textbox', { name: 'Invite code' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Error: Invalid value')).toHaveAttribute(
      'id',
      input.getAttribute('aria-describedby'),
    );
  });

  it('keeps disabled sketch buttons unavailable to keyboard activation', () => {
    render(<SketchButton disabled>Disabled</SketchButton>);

    const button = screen.getByRole('button', { name: 'Disabled' });
    expect(button).toBeDisabled();
  });
});
