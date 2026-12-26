import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { trackCtaClicked } = vi.hoisted(() => ({ trackCtaClicked: vi.fn() }));
vi.mock('../lib/analytics', () => ({ trackCtaClicked }));

import ReviewAsk, { noteDownloadForReview } from '../components/ReviewAsk';

const HOUR = 60 * 60 * 1000;
const link = () => screen.queryByRole('link', { name: /write a review/i });
const visit = (page: 'download_modal' | 'editor' | 'my_resumes') => {
  cleanup();
  render(<ReviewAsk page={page} />);
};

describe('ReviewAsk', () => {
  beforeEach(() => {
    localStorage.clear();
    trackCtaClicked.mockClear();
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => vi.useRealTimers());

  it('asks on a return visit, not before a download or in the same sitting', () => {
    visit('editor');
    expect(link()).toBeNull();

    noteDownloadForReview();
    visit('editor');
    expect(link()).toBeNull();

    vi.setSystemTime(Date.now() + 10 * HOUR);
    noteDownloadForReview(); // a second download must not restart the clock
    vi.setSystemTime(Date.now() + 3 * HOUR);
    visit('editor');
    expect(link()).not.toBeNull();
  });

  it('asks in the download modal straight away, with no dismiss button', () => {
    noteDownloadForReview();
    visit('download_modal');
    expect(link()).not.toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('hides every copy on the page once Trustpilot is opened', async () => {
    noteDownloadForReview();
    vi.setSystemTime(Date.now() + 48 * HOUR);
    render(<><ReviewAsk page="editor" /><ReviewAsk page="download_modal" /></>);
    const links = screen.getAllByRole('link', { name: /write a review/i });
    expect(links).toHaveLength(2);
    fireEvent.click(links[1]);
    expect(links[1]).toBeInTheDocument(); // still there for the browser to follow
    await waitFor(() => expect(link()).toBeNull());
  });

  it('tracks the click with its page, then never asks again', async () => {
    noteDownloadForReview();
    visit('download_modal');
    fireEvent.click(link()!);
    expect(trackCtaClicked).toHaveBeenCalledWith({ cta_id: 'trustpilot_review', page: 'download_modal' });
    await waitFor(() => expect(link()).toBeNull());

    vi.setSystemTime(Date.now() + 48 * HOUR);
    noteDownloadForReview();
    for (const page of ['download_modal', 'editor', 'my_resumes'] as const) {
      visit(page);
      expect(link()).toBeNull();
    }
  });

  it('stays dismissed', () => {
    noteDownloadForReview();
    vi.setSystemTime(Date.now() + 48 * HOUR);
    visit('my_resumes');
    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(link()).toBeNull();
    visit('editor');
    expect(link()).toBeNull();
  });
});
