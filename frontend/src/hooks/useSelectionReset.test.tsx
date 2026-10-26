import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useSelectionReset } from './useSelectionReset';
function Form({ school }: { school: string }) {
  const [value, setValue] = useState('');
  useSelectionReset([school], () => setValue(''));
  return <input aria-label="Name" value={value} onChange={(e) => setValue(e.target.value)} />;
}
describe('selection-bound forms', () => {
  it('keeps edits for the same school and resets them before displaying another school', () => {
    const view = render(<Form school="a" />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Alice' } });
    view.rerender(<Form school="a" />);
    expect(screen.getByLabelText('Name')).toHaveValue('Alice');
    view.rerender(<Form school="b" />);
    expect(screen.getByLabelText('Name')).toHaveValue('');
  });
});
