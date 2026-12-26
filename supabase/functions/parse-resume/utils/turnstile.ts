/**
 * Cloudflare Turnstile server-side verification.
 *
 * Fail-closed once configured: TURNSTILE_SECRET set + missing/invalid token
 * = rejected. Fail-open until configured: no TURNSTILE_SECRET (e.g. this
 * function deployed before the secret is set) = verification skipped, so
 * rollout order (deploy code, then set secret) never breaks imports.
 */

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type TurnstileResult = 'ok' | 'rejected' | 'unreachable';

/**
 * @param token - `turnstile_token` sent by the client (may be null/empty).
 * @param secret - TURNSTILE_SECRET env value.
 * @param remoteip - client IP, if known (optional per Cloudflare's API).
 * @returns 'unreachable' on network or parse errors, so each caller picks what an outage means.
 */
export async function checkTurnstileToken(
  token: string | null | undefined,
  secret: string,
  remoteip: string | null
): Promise<TurnstileResult> {
  if (!token) {
    console.warn('Turnstile: no token sent (client widget failed or timed out)');
    return 'rejected';
  }

  try {
    const body = new URLSearchParams({ secret, response: token });
    if (remoteip) body.set('remoteip', remoteip);

    const res = await fetch(VERIFY_URL, { method: 'POST', body });
    const data = await res.json();
    if (data.success !== true) {
      console.warn('Turnstile: siteverify rejected token:', data['error-codes']);
    }
    return data.success === true ? 'ok' : 'rejected';
  } catch (error) {
    console.error('Turnstile verification request failed:', error);
    return 'unreachable';
  }
}

/**
 * parse-resume's check: fails open on 'unreachable', since a Cloudflare outage must
 * never block legitimate imports; its daily rate limit (#838) is the backstop.
 */
export async function verifyTurnstileToken(
  token: string | null | undefined,
  secret: string,
  remoteip: string | null
): Promise<boolean> {
  return (await checkTurnstileToken(token, secret, remoteip)) !== 'rejected';
}
