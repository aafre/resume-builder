import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { HelmetProvider } from 'react-helmet-async';
import { onCLS, onINP, onLCP, type Metric } from 'web-vitals/attribution';
import App, { preloadRoute } from "./App.tsx";
import { capturePrerenderPayloads } from "./utils/prerenderPayload";
import { trackWebVital } from "./lib/analytics";

import "./styles.css";

// Field web vitals → PostHog (queued until it loads). CLS attribution stays
// in the console for debugging.
const landingPath = window.location.pathname;
const reportVital = (m: Metric) =>
  trackWebVital({ name: m.name as 'CLS' | 'INP' | 'LCP', value: m.value, rating: m.rating, path: landingPath });
onCLS((metric) => {
  reportVital(metric);
  console.log('[CLS]', {
    value: metric.value,
    rating: metric.rating,
    largestShiftTarget: metric.attribution?.largestShiftTarget,
    largestShiftTime: metric.attribution?.largestShiftTime,
    loadState: metric.attribution?.loadState,
  });
});
onINP(reportVital);
onLCP(reportVital);

const rootEl = document.getElementById("root")!;

// Must run before React touches the DOM: a lazy route's Suspense fallback
// replaces #root's children while its chunk downloads, taking any prerendered
// payload tag with it. See utils/prerenderPayload.ts.
capturePrerenderPayloads();

const app = (
  <StrictMode>
    <HelmetProvider>
      <App />
    </HelmetProvider>
  </StrictMode>
);

if (rootEl.dataset.prerendered === "true") {
  // Prerendered route (e.g. "/"): the served HTML is React's real output, so
  // the H1 is already painted from HTML and is the credited LCP element.
  // hydrateRoot ADOPTS that DOM in place (no innerHTML wipe), so the H1 keeps
  // LCP credit. No flushSync here: hydration preserves the existing DOM, so
  // there is no shell-header→React-header swap and thus no 64px CLS shift.
  // If the chunk fails twice the page stays as static HTML: hydrating without it
  // would blank the page.
  // Production builds drop console output: scripts/prerender.ts is what proves
  // the first client render matches the prerendered snapshot.
  preloadRoute(landingPath)
    .catch(() => preloadRoute(landingPath))
    .then(() =>
      hydrateRoot(rootEl, app, {
        onRecoverableError: (error) => console.error("[hydration]", error),
      })
    );
} else {
  // Shell path (non-prerendered routes): flushSync forces a synchronous initial
  // render, eliminating the intermediate DOM state (shell-header gone, H1 still
  // visible) that causes the 64px CLS shift measured at ~181ms.
  flushSync(() => {
    createRoot(rootEl).render(app);
  });
}
