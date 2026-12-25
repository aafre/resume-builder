// The two one-tap questions: answering sends ids, and the exit one only shows
// when someone leaves the editor without a download, once per browser.
import { StrictMode } from 'react';
import { render, renderHook, screen, fireEvent, act } from '@testing-library/react';
import { Toaster, toast } from 'react-hot-toast';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const trackFeedbackAnswered = vi.fn();
vi.mock('../lib/analytics', async (orig) => ({
  ...(await orig<typeof import('../lib/analytics')>()),
  trackFeedbackAnswered: (p: unknown) => trackFeedbackAnswered(p),
}));

import FeedbackQuestion from '../components/FeedbackQuestion';
import { useEditorEffects } from '../hooks/editor/useEditorEffects';
import { retireExitQuestion } from '../utils/toasts';

/** Mount the editor's effects, move to `to`, unmount. */
function leaveEditor(to: string, hasDownloaded = false) {
  window.history.pushState({}, '', '/editor/abc');
  const { unmount } = renderHook(
    () =>
      useEditorEffects({
        showAdvancedMenu: false,
        closeAdvancedMenu: () => {},
        handleOpenPreview: async () => {},
        isAnonymous: true,
        contactInfo: { name: 'A', location: '', email: '', phone: '' },
        templateId: 'modern',
        saveStatus: 'saved',
        saveNow: async () => null,
        savedResumeId: null,
        cloudResumeId: null,
        session: null,
        authInProgress: false,
        hasDownloaded,
      }),
    { wrapper: StrictMode },
  );
  window.history.pushState({}, '', to);
  act(() => unmount());
}

const exitQuestion = () => screen.queryByText('What stopped you downloading?');

beforeEach(() => {
  localStorage.clear();
  trackFeedbackAnswered.mockClear();
  act(() => toast.remove());
});

describe('FeedbackQuestion', () => {
  it('sends the question and answer ids, then says thanks', () => {
    render(<FeedbackQuestion question="post_download" />);
    fireEvent.click(screen.getByRole('button', { name: 'I needed a Word file' }));

    expect(trackFeedbackAnswered).toHaveBeenCalledWith({ question: 'post_download', answer: 'word' });
    expect(screen.getByText('Thanks, that helps.')).toHaveFocus();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('leaving the editor', () => {
  it('asks once per browser when nothing was downloaded', async () => {
    render(<Toaster />);
    leaveEditor('/templates');
    expect(await screen.findByText('What stopped you downloading?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Need Word' }));
    expect(trackFeedbackAnswered).toHaveBeenCalledWith({ question: 'exit_without_download', answer: 'word' });
    expect(await screen.findByText('Thanks, that helps.')).toBeInTheDocument();
    expect(exitQuestion()).toBeNull();

    leaveEditor('/templates');
    expect(exitQuestion()).toBeNull();
  });

  it.each([
    ['moving within the editor', () => leaveEditor('/editor/other')],
    ['downloading this session', () => leaveEditor('/templates', true)],
    ['downloading on an earlier visit', () => { retireExitQuestion(); leaveEditor('/templates'); }],
  ])('stays quiet after %s', (_, leave) => {
    render(<Toaster />);
    leave();
    expect(exitQuestion()).toBeNull();
  });
});
