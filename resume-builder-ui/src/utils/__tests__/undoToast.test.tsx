import { render, screen, fireEvent, act } from '@testing-library/react';
import { toast } from 'react-hot-toast';
import { afterEach, expect, it, vi } from 'vitest';
import AppToaster from '../../components/AppToaster';
import { toastUndo } from '../undoToast';

afterEach(() => {
  act(() => toast.remove());
  vi.useRealTimers();
});

// react-hot-toast drops the main toaster's subscription if a toast calls useToaster
it('later toasts still show and close after an undo toast is used', () => {
  vi.useFakeTimers();
  render(<AppToaster />);
  act(() => void toastUndo('Section removed', () => {}));
  const undo = screen.getByRole('button', { name: /undo/i });
  act(() => undo.focus());
  fireEvent.click(undo);
  act(() => vi.advanceTimersByTime(1500));
  expect(screen.queryByText('Section removed')).toBeNull();

  act(() => void toast.success('Saved'));
  expect(screen.getByText('Saved')).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(4000));
  act(() => vi.advanceTimersByTime(1500));
  expect(screen.queryByText('Saved')).toBeNull();
});
