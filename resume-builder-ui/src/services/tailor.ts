/** Client for the tailor-resume edge function. */
import { trackTailorCompleted, trackTailorRequested } from '../lib/analytics';
import type { TailorEdit, TailorItem } from '../utils/tailorResume';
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

/** Resolves with the rewordings for `items` (may be none). Rejects with a `TailorError`. */
export async function requestTailoring({
  job,
  items,
  confirmed,
  accessToken,
  onChallenge,
  challengeParent,
}: {
  job: string;
  items: TailorItem[];
  confirmed: string[];
  accessToken: string;
  /** Runs if the bot check asks the person for a click. */
  onChallenge?: () => void;
  /** Where that check is drawn. */
  challengeParent?: HTMLElement;
}): Promise<TailorEdit[]> {
  const turnstileToken = await getTurnstileToken(onChallenge, challengeParent);
  const keywords = confirmed.filter((k) => k.length <= 60).slice(0, 20);
  trackTailorRequested({ items: items.length, confirmed: keywords.length });

  const started = Date.now();
  let status = 0;
  let data: { success?: unknown; edits?: unknown; code?: unknown; error?: unknown } | null = null;
  try {
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/tailor-resume`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        job: job.trim().slice(0, 8000),
        items,
        confirmed: keywords,
        turnstile_token: turnstileToken,
      }),
    });
    status = response.status;
    data = await response.json();
  } catch {
    // Offline, or a gateway page instead of JSON: handled as a failure below.
  }

  if (data?.success === true && Array.isArray(data.edits)) {
    const sent = new Set(items.map((item) => item.id));
    const edits: TailorEdit[] = data.edits.filter(
      (edit: Partial<TailorEdit> | null) =>
        sent.has(edit?.id as string) && typeof edit?.text === 'string' && edit.text.trim()
    );
    trackTailorCompleted({ edits: edits.length, success: true, duration_ms: Date.now() - started });
    return edits;
  }

  const code = CODES.find((c) => c === data?.code) ?? (status === 401 ? 'auth' : 'failed');
  trackTailorCompleted({ edits: 0, success: false, code, duration_ms: Date.now() - started });
  throw new TailorError(
    code,
    typeof data?.error === 'string' ? data.error : 'Could not get suggestions. Please try again.'
  );
}
