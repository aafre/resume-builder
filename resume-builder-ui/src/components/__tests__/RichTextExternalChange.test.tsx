import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RichTextArea } from '../RichTextArea';
import { RichTextInput } from '../RichTextInput';

// An echo is built from the parent's old data, so it undoes other lines changed in the same step.
describe.each([['RichTextInput', RichTextInput], ['RichTextArea', RichTextArea]])('%s', (_, Field) => {
  it('shows a value changed from outside without reporting it as typing', () => {
    const onChange = vi.fn();
    const { rerender } = render(<Field value="Plan routes" onChange={onChange} />);
    rerender(<Field value="Planned routes" onChange={onChange} />);
    expect(screen.getByRole('textbox')).toHaveTextContent('Planned routes');
    expect(onChange).not.toHaveBeenCalled();
  });
});
