/**
 * Analytics module — lazy-loaded PostHog integration.
 *
 * Design:
 * - PostHog JS is loaded via dynamic import (separate chunk, not in main bundle)
 * - Initialization deferred via requestIdleCallback to avoid Lighthouse impact
 * - Events queued before PostHog loads, replayed once initialized
 * - Graceful no-op when VITE_POSTHOG_KEY is not set (local dev)
 */

import type { PostHog } from 'posthog-js';
import type { Feedback } from '../components/FeedbackQuestion';
import type { TailorErrorCode } from '../services/tailor';

// ─── Config ──────────────────────────────────────────────────────────
const POSTHOG_KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const POSTHOG_HOST = (import.meta.env.VITE_POSTHOG_HOST as string) || 'https://us.i.posthog.com';
/** Must match the userAgent set in scripts/prerender.ts. */
const PRERENDER_UA = 'EasyFreeResume-Prerender';

// ─── State ───────────────────────────────────────────────────────────
let posthog: PostHog | null = null;
let initPromise: Promise<PostHog | null> | null = null;
let loadFailed = false;
const queue: Array<() => void> = [];

/**
 * Reduce a URL to origin + pathname.
 *
 * Query strings and hash fragments carry job-search filters (`q`, location,
 * salary) and auth redirect data, none of which belongs in analytics.
 */
function stripUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return '';
  }
}

// ─── Lazy loader ─────────────────────────────────────────────────────

function loadPostHog(): Promise<PostHog | null> {
  if (posthog) return Promise.resolve(posthog);
  if (!POSTHOG_KEY) return Promise.resolve(null);
  if (initPromise) return initPromise;

  initPromise = import('posthog-js').then(({ default: ph }) => {
    ph.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      defaults: '2026-01-30',
      person_profiles: 'identified_only',
      // We fire pageviews manually on route changes
      capture_pageview: false,
      capture_pageleave: true,
      persistence: 'localStorage+cookie',
      // Strip query/hash from every outbound event. sanitize_properties is
      // deprecated in favour of before_send, and before_send also lets us reach
      // the nested heatmap payload.
      before_send: (event) => {
        if (!event?.properties) return event;
        const p = event.properties;

        // Match by key suffix, not a fixed list: posthog also sends
        // $session_entry_url, $initial_current_url, $prev_pageview_url etc.,
        // and person props under $set/$set_once — which posthog puts both inside
        // properties and as siblings of it (e.g. $identify). Non-URLs like "$direct" pass through.
        for (const obj of [p, p.$set, p.$set_once, event.$set, event.$set_once]) {
          if (!obj || typeof obj !== 'object') continue;
          for (const [k, v] of Object.entries(obj)) {
            if (typeof v === 'string' && /(url|referrer)$/.test(k)) obj[k] = stripUrl(v) || v;
          }
        }

        // Heatmaps read window.location.href themselves and buffer points under
        // the full URL as an object KEY inside $heatmap_data — so top-level
        // property sanitising never sees it. posthog only masks campaign params
        // (utm_*) there, leaving arbitrary ones like ?q= intact.
        if (p.$heatmap_data && typeof p.$heatmap_data === 'object') {
          const rekeyed: Record<string, unknown[]> = {};
          for (const [url, points] of Object.entries(p.$heatmap_data)) {
            const clean = stripUrl(url) || url;
            // Distinct dirty URLs collapse to the same clean one, so merge
            // rather than overwrite or we silently drop heatmap points.
            rekeyed[clean] = rekeyed[clean]
              ? [...rekeyed[clean], ...(points as unknown[])]
              : (points as unknown[]);
          }
          p.$heatmap_data = rekeyed;
        }

        return event;
      },
      // Disable autocapture to reduce noise — we track explicit events
      autocapture: false,
      // Heatmaps — capture click/scroll patterns (no extra events)
      enable_heatmaps: true,
      // PostHog's remote config will otherwise pull in extra bundles at runtime.
      // Surveys are explicitly out of scope, dead-click autocapture was not
      // requested, and we already collect web vitals ourselves (see the
      // web-vitals CLS attribution work) — so posthog's copy is duplicate work.
      capture_performance: false,
      disable_surveys: true,
      capture_dead_clicks: false,
      // Session recording OFF. maskAllInputs only masks form inputs, but resume
      // content (name, address, employment history) also renders as plain DOM in
      // the preview pane, so recording would capture PII regardless. Keeping it
      // off also excludes rrweb — the heaviest part of posthog-js — from the chunk.
      disable_session_recording: true,
    });

    posthog = ph;

    // Flush queued calls
    for (const fn of queue) fn();
    queue.length = 0;

    return ph;
  }).catch(() => {
    // Ad blockers block posthog-js outright, and this audience likely skews
    // high on them. Without this the rejection is unhandled (console error on
    // every blocked load) and the queue accumulates for the whole session.
    loadFailed = true;
    queue.length = 0;
    return null;
  });

  return initPromise;
}

/**
 * Queue a call or execute immediately if PostHog is loaded.
 * Does NOT trigger loading — initAnalytics() handles that via
 * requestIdleCallback to avoid blocking initial paint.
 */
function run(fn: (ph: PostHog) => void): void {
  if (posthog) {
    fn(posthog);
  } else if (POSTHOG_KEY && !loadFailed) {
    queue.push(() => { if (posthog) fn(posthog); });
  }
  // No key configured, or load was blocked → silent no-op
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Start loading PostHog in the background. Call once from App on mount.
 * Uses requestIdleCallback (3s timeout) to avoid blocking initial paint.
 */
export function initAnalytics(): void {
  if (!POSTHOG_KEY || typeof window === 'undefined') return;

  // The Docker build prerenders ~118 routes by driving the real app in
  // Playwright (scripts/prerender.ts), with the key already baked in. Without
  // this guard every build fires a pageview per route into production and
  // downloads the PostHog chunk 118 times. Bail before any network happens.
  if (navigator.userAgent.includes(PRERENDER_UA)) return;

  const start = () => loadPostHog();

  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(start, { timeout: 3000 });
  } else {
    setTimeout(start, 3000);
  }
}

/**
 * Identify authenticated user by Supabase user ID.
 * Only call for non-anonymous users. PostHog handles anonymous
 * tracking automatically — do NOT call reset() on every mount.
 */
export function identifyUser(userId: string): void {
  run((ph) => ph.identify(userId));
}

/**
 * Reset PostHog identity. Call ONLY on explicit sign-out to
 * disconnect the session from the signed-in user.
 */
export function resetUser(): void {
  run((ph) => ph.reset());
}

/** Track a page view. Call on every route change. */
export function trackPageView(path: string): void {
  // Resolve the URL at invocation time, not inside run(). A queued pageview
  // executes when the idle import completes, so reading window.location there
  // would stamp the final route's URL onto every earlier route's event.
  const url = stripUrl(window.location.href) || path;
  run((ph) => {
    ph.capture('$pageview', { $current_url: url, path });
  });
}

// ─── Web vitals ──────────────────────────────────────────────────────
// Guards the Anchor/Side rail ad formats (kill if p75 INP rises >50ms).
// Filter insights to $host = easyfreeresume.com; dev shares the key.

/**
 * One Core Web Vital. `path` is the landing path: web-vitals measures per hard
 * load, so CLS/INP span every soft navigation after it.
 * sendBeacon because CLS and INP report on page hide, when XHR is dropped.
 */
export function trackWebVital(props: {
  name: 'CLS' | 'INP' | 'LCP';
  value: number;
  rating: 'good' | 'needs-improvement' | 'poor';
  path: string;
}): void {
  run((ph) => ph.capture('web_vital', props, { transport: 'sendBeacon' }));
}

// ─── Funnel events ───────────────────────────────────────────────────

export function trackResumeCreated(props: {
  template_id: string;
  method: 'blank' | 'example' | 'ai_import' | 'job_example';
}): void {
  run((ph) => ph.capture('resume_created', props));
}

export function trackPdfDownloaded(props: {
  template_id: string;
  source: 'editor' | 'my_resumes';
}): void {
  run((ph) => ph.capture('pdf_downloaded', props));
}

/** Separate from pdf_downloaded so existing funnels keep their meaning. */
export function trackWordDownloaded(props: { template_id: string }): void {
  run((ph) => ph.capture('word_downloaded', props));
}

/** Counts only: neither the job text nor the keywords leave the browser. */
export function trackKeywordMatch(props: { keywords: number; matched: number }): void {
  run((ph) => ph.capture('keyword_match_viewed', props));
}

// ─── Resume review and job match ─────────────────────────────────────
// Counts and codes only: never resume or job text.

export function trackTailorRequested(props: { task: 'review' | 'job'; items: number }): void {
  run((ph) => ph.capture('tailor_requested', props));
}

export function trackTailorCompleted(props: {
  task: 'review' | 'job';
  results: number;
  success: boolean;
  code?: TailorErrorCode;
  duration_ms: number;
}): void {
  run((ph) => ph.capture('tailor_completed', props));
}

export function trackTailorApplied(props: {
  accepted: number;
  offered: number;
  target: 'copy' | 'current';
}): void {
  run((ph) => ph.capture('tailor_applied', props));
}

/** A one-tap answer. Ids only, see components/FeedbackQuestion. */
export function trackFeedbackAnswered(props: Feedback): void {
  run((ph) => ph.capture('feedback_answered', props));
}

export function trackSignedIn(props: {
  provider: 'google' | 'linkedin' | 'email';
  /**
   * Whether this sign-in migrated an anonymous session. Deliberately NOT
   * "is_new_user": an anonymous session is created on first page load for
   * every visitor, so returning users satisfy that condition too.
   */
  anonymous_upgraded: boolean;
}): void {
  run((ph) => ph.capture('signed_in', props));
}

export function trackTemplateSelected(props: {
  template_id: string;
}): void {
  run((ph) => ph.capture('template_selected', props));
}

export function trackCtaClicked(props: {
  cta_id: string;
  page: string;
}): void {
  run((ph) => ph.capture('cta_clicked', props));
}

/**
 * Reduce an error message to a bounded, non-identifying category.
 *
 * Raw error strings must never reach the analytics provider. `/api/generate`
 * returns `str(fnfe)` / `str(ve)` — raw Python exceptions that routinely carry
 * filesystem paths and can echo resume content from validation failures — and
 * the parse-resume function returns `Text extraction failed: ${error.message}`,
 * which can include the uploaded filename. Sending those would contradict our
 * privacy policy and make the property unbounded in cardinality.
 */
export function categorizeError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('timeout') || m.includes('timed out')) return 'timeout';
  if (m.includes('failed to fetch') || m.includes('network')) return 'network';
  if (m.includes('token') || m.includes('unauthor') || m.includes('sign in')) return 'auth';
  if (m.includes('icon')) return 'missing_icons';
  if (m.includes('extraction')) return 'text_extraction';
  if (m.includes('too large') || m.includes('file size')) return 'file_too_large';
  if (m.includes('find any text')) return 'no_text';
  if (m.includes('file type') || m.includes('pdf or docx')) return 'unsupported_file_type';
  if (m.includes('low confidence')) return 'not_a_resume';
  if (m.includes('valid')) return 'validation';
  return 'other';
}

// ─── AI import funnel ────────────────────────────────────────────────
// 56% of resumes are created by uploading an existing PDF/DOCX, behind an
// ~11.7s median parse. These two events bracket that wait so abandonment
// during it is measurable; pair with resume_created{method:'ai_import'}
// to see how many parses actually become resumes.

/** Which consumer triggered the parse — the Jobs page parses only to prefill a search. */
export type ParseSource = 'resume_import' | 'job_search';

export function trackResumeUploadStarted(props: {
  file_type: string;
  file_size_kb: number;
  source: ParseSource;
}): void {
  run((ph) => ph.capture('resume_upload_started', props));
}

export function trackResumeParseCompleted(props: {
  file_type: string;
  duration_ms: number;
  success: boolean;
  source: ParseSource;
  /** Edge-function cache hit — separates ~1s cached responses from ~12s cold parses. */
  cached?: boolean;
  confidence?: number;
  error_type?: string;
}): void {
  run((ph) => ph.capture('resume_parse_completed', props));
}

/** Download is the primary conversion event — we currently cannot see it fail. */
export function trackPdfDownloadFailed(props: {
  template_id: string;
  source: 'editor' | 'my_resumes';
  error_type: string;
}): void {
  run((ph) => ph.capture('pdf_download_failed', props));
}

// ─── Job listings ────────────────────────────────────────────────────
// Job clicks per 100 pdf_downloaded is the jobs keep-or-kill metric (#818).

/** Where job listings were shown. */
export type JobContext = 'post_download' | 'jobs_page';

/** Once per rendered result set. feed_mix counts listings per job feed. */
export function trackJobImpression(props: {
  context: JobContext;
  count: number;
  feed_mix: Record<string, number>;
}): void {
  run((ph) => ph.capture('job_impression', props));
}

/** A job listing was opened. position is 1-based. */
export function trackJobClick(props: {
  context: JobContext;
  feed: string;
  position: number;
  match_score: number | null;
}): void {
  run((ph) => ph.capture('job_click', props));
}

/** A job search came back stale or refreshing because the job feeds are out of quota or failing. */
export function trackJobQuotaExhausted(props: {
  context: JobContext;
  status: 'stale' | 'refreshing';
}): void {
  run((ph) => ph.capture('job_quota_exhausted', props));
}
