import { useEffect, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { trackCtaClicked } from '../lib/analytics';

// Time of the first download, then 'done' once they open Trustpilot or dismiss.
const KEY = 'efr-review-ask';
const LATER_MS = 12 * 60 * 60 * 1000;

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return 'done'; // storage blocked: a dismissal couldn't be kept, so don't ask
  }
}

function write(value: string): void {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    /* storage blocked */
  }
}

/** Ends the ask in this browser, including any other copy on the page. */
function finish(): void {
  write('done');
  window.dispatchEvent(new Event(KEY));
}

/** Starts the clock for the return-visit ask. Later downloads don't reset it. */
export function noteDownloadForReview(): void {
  if (!read()) write(String(Date.now()));
}

/**
 * The Trustpilot ask. The download modal shows it straight away; the pages show
 * it only on a return visit, once the resume has had time to be used.
 * Trustpilot requires neutral wording and the same ask for everyone, so never
 * condition this on a rating, a feedback answer or a reward.
 */
export default function ReviewAsk({ page }: { page: 'download_modal' | 'editor' | 'my_resumes' }) {
  const inModal = page === 'download_modal';
  const [show, setShow] = useState(() => {
    const state = read();
    if (state === 'done') return false;
    return inModal || (!!state && Date.now() - Number(state) > LATER_MS);
  });

  useEffect(() => {
    const hide = () => setShow(false);
    window.addEventListener(KEY, hide);
    return () => window.removeEventListener(KEY, hide);
  }, []);

  if (!show) return null;

  return (
    <section
      aria-label="Leave a review"
      className={`relative mb-6 rounded-xl border border-accent/10 bg-accent/[0.04] p-4 text-center ${
        inModal ? 'animate-dcm-review-ring' : 'px-12'
      }`}
    >
      <p className="mb-1 text-sm font-semibold text-ink">How was EasyFreeResume?</p>
      <p className="mb-3 text-xs text-ink/60">
        Leave an honest review on Trustpilot, good or bad. It helps other job seekers decide.
      </p>
      <a
        href="https://www.trustpilot.com/evaluate/easyfreeresume.com"
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          trackCtaClicked({ cta_id: 'trustpilot_review', page });
          // Next tick: a link removed during its own click doesn't open
          setTimeout(finish);
        }}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-black/[0.08] bg-white px-4 text-sm font-semibold text-ink transition-colors hover:bg-chalk-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
      >
        Write a review
        <ExternalLink className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
      {!inModal && (
        <button
          type="button"
          onClick={finish}
          aria-label="Dismiss review request"
          className="absolute right-1 top-1 inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink/60 transition-colors hover:bg-black/5 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
