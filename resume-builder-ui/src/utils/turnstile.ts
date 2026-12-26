/**
 * On-demand loader + helpers for Cloudflare Turnstile (invisible bot check).
 *
 * No-op everywhere when VITE_TURNSTILE_SITE_KEY is unset (e.g. local dev,
 * or before the owner creates the widget): no script is injected, no token
 * requested, callers get `null` and behave exactly as before Turnstile
 * existed.
 */

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
const TURNSTILE_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptPromise: Promise<void> | null = null;

function ensureScriptLoaded(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve) => {
    const script = document.createElement('script');
    script.src = TURNSTILE_SRC;
    script.async = true;
    script.defer = true;
    script.setAttribute('data-turnstile-loader', '');
    script.addEventListener('load', () => resolve(), { once: true });
    // On error, resolve anyway so callers don't hang; token/pre-clearance simply won't happen.
    script.addEventListener('error', () => resolve(), { once: true });
    document.head.appendChild(script);
  });
  return scriptPromise;
}

const TOKEN_TIMEOUT_MS = 15_000;
// Once Cloudflare asks for a click, give the person time to actually do it.
const INTERACTIVE_TIMEOUT_MS = 120_000;

/**
 * Managed mode escalates risky visitors to a click challenge. The widget must
 * be on screen for that (display:none makes it unsolvable, so import 403s);
 * appearance:'interaction-only' keeps it empty unless a click is needed.
 * A dialog passes `parent`: on document.body its focus trap keeps Tab out.
 */
function mountWidgetContainer(parent?: HTMLElement): HTMLDivElement {
  const container = document.createElement('div');
  container.setAttribute('data-turnstile-widget', '');
  if (!parent) {
    Object.assign(container.style, {
      position: 'fixed',
      bottom: '16px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '2147483647',
    });
  }
  (parent ?? document.body).appendChild(container);
  return container;
}

/**
 * Get a single-use Turnstile token for the resume import request.
 * Resolves `null` immediately (no script loaded) when no site key is
 * configured, or if the widget fails/expires/times out before solving.
 * `onChallenge` runs if Cloudflare asks the person for a click.
 */
export function getTurnstileToken(
  onChallenge?: () => void,
  parent?: HTMLElement
): Promise<string | null> {
  if (!SITE_KEY || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  return ensureScriptLoaded().then(
    () =>
      new Promise<string | null>((resolve) => {
        if (!window.turnstile) {
          resolve(null);
          return;
        }

        const container = mountWidgetContainer(parent);

        let widgetId: string;
        let done = false;
        // Callbacks are the only resolve path - cap the wait so a silent widget can't hang import.
        let timer = setTimeout(() => finish(null), TOKEN_TIMEOUT_MS);
        const finish = (token: string | null) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          try {
            window.turnstile?.remove(widgetId);
          } catch {
            // widget already gone - ignore
          }
          container.remove();
          resolve(token);
        };

        widgetId = window.turnstile.render(container, {
          sitekey: SITE_KEY,
          appearance: 'interaction-only',
          callback: (token: string) => finish(token),
          'error-callback': () => finish(null),
          'expired-callback': () => finish(null),
          'before-interactive-callback': () => {
            clearTimeout(timer);
            timer = setTimeout(() => finish(null), INTERACTIVE_TIMEOUT_MS);
            onChallenge?.();
          },
        });
      })
  );
}

/**
 * Mount a persistent, invisible Turnstile widget so the browser earns
 * Cloudflare pre-clearance (the `cf_clearance` cookie) for the jobs API WAF
 * rule. No backend change needed; a passed widget just sets the cookie for
 * subsequent same-origin fetches. Idempotent: every caller shares one promise,
 * which resolves once the widget solves/fails/times out (never rejects), so
 * callers can await it before the first WAF-protected request. Resolves
 * immediately when no site key is configured.
 */
let preClearancePromise: Promise<void> | null = null;
export function ensureTurnstilePreClearance(): Promise<void> {
  if (!SITE_KEY || typeof document === 'undefined') return Promise.resolve();
  if (preClearancePromise) return preClearancePromise;
  preClearancePromise = ensureScriptLoaded().then(
    () =>
      new Promise<void>((resolve) => {
        if (!window.turnstile) return resolve();
        const container = mountWidgetContainer();
        let timer = setTimeout(resolve, TOKEN_TIMEOUT_MS);
        const widgetId = window.turnstile.render(container, {
          sitekey: SITE_KEY,
          appearance: 'interaction-only',
          callback: () => {
            clearTimeout(timer);
            resolve();
          },
          'error-callback': () => {
            clearTimeout(timer);
            resolve();
          },
          'before-interactive-callback': () => {
            clearTimeout(timer);
            // In the editor jobs are a side feature: never put a challenge over
            // someone's resume. Drop it; the next jobs request tries again.
            if (window.location.pathname.startsWith('/editor')) {
              window.turnstile?.remove(widgetId);
              container.remove();
              preClearancePromise = null;
              resolve();
              return;
            }
            timer = setTimeout(resolve, INTERACTIVE_TIMEOUT_MS);
          },
        });
      })
  );
  return preClearancePromise;
}
