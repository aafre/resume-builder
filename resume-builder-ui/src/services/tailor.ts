/** Client for the tailor-resume edge function. */
import { trackTailorCompleted, trackTailorRequested } from '../lib/analytics';
import type { TailorItem } from '../utils/tailorResume';
import { getTurnstileToken } from '../utils/turnstile';

const CODES = ['invalid', 'auth', 'bot_check', 'limit_user', 'limit_ip', 'busy', 'failed'] as const;
export type TailorErrorCode = (typeof CODES)[number];

export class TailorError extends Error {
  code: TailorErrorCode;
  constructor(code: TailorErrorCode, message: string) {
    super(message);
    this.name = 'TailorError';
    this.code = code;
  }
}

/** `answer` is what the person said when asked; `term` is the job's wording for it. */
export type ReviewItem = TailorItem & { answer?: string; term?: string };

/** A line with no suggestion is a strong one. */
export interface Suggestion {
  id: string;
  verdict: 'rewrite' | 'ask';
  why: string;
  question: string | null;
  /** Always set for a rewrite; for an ask, a tighter line or null. */
  text: string | null;
}

export interface Requirement {
  term: string;
  must: boolean;
  status: 'shown' | 'partly' | 'missing';
  /** Id of the item that best shows it. */
  line: string | null;
  question: string | null;
}

interface Session {
  accessToken: string;
  /** Runs if the bot check asks the person for a click. */
  onChallenge?: () => void;
}

const filled = (value: unknown) => typeof value === 'string' && !!value.trim();

/** Resolves with the usable entries of the reply's `field`. Rejects with a `TailorError`. */
async function post<T>(
  body: { task: 'review' | 'job'; job?: string; items: ReviewItem[] },
  field: 'items' | 'requirements',
  usable: (entry: T) => boolean,
  { accessToken, onChallenge }: Session
): Promise<T[]> {
  const { task, items } = body;
  const turnstileToken = await getTurnstileToken(onChallenge);
  trackTailorRequested({ task, items: items.length });

  const started = Date.now();
  let status = 0;
  let data: Record<string, unknown> | null = null;
  try {
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/tailor-resume`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, turnstile_token: turnstileToken }),
    });
    status = response.status;
    data = await response.json();
  } catch {
    // Offline, or a gateway page instead of JSON: handled as a failure below.
  }

  const list = data?.[field];
  if (data?.success === true && Array.isArray(list)) {
    const results = (list as T[]).filter(usable);
    trackTailorCompleted({ task, results: results.length, success: true, duration_ms: Date.now() - started });
    return results;
  }

  const code = CODES.find((c) => c === data?.code) ?? (status === 401 ? 'auth' : 'failed');
  trackTailorCompleted({ task, results: 0, success: false, code, duration_ms: Date.now() - started });
  throw new TailorError(
    code,
    typeof data?.error === 'string' ? data.error : 'Could not get suggestions. Please try again.'
  );
}

/** Rewrites and questions for the weak lines among `items` (may be none). */
export function requestReview({ items, ...session }: Session & { items: ReviewItem[] }): Promise<Suggestion[]> {
  const sent = new Set(items.map((item) => item.id));
  return post<Suggestion>(
    {
      task: 'review',
      items: items.map((item) => ({ ...item, answer: item.answer?.slice(0, 300), term: item.term?.slice(0, 60) })),
    },
    'items',
    (s) =>
      sent.has(s?.id) &&
      ((s.verdict === 'rewrite' && filled(s.text)) || (s.verdict === 'ask' && filled(s.question))),
    session
  );
}

/** What the job asks for, and whether `items` show it. */
export function requestJobMatch({
  job,
  items,
  ...session
}: Session & { job: string; items: TailorItem[] }): Promise<Requirement[]> {
  return post<Requirement>(
    { task: 'job', job: job.trim().slice(0, 8000), items },
    'requirements',
    (r) => filled(r?.term) && ['shown', 'partly', 'missing'].includes(r.status),
    session
  );
}
