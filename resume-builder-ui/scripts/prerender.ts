/**
 * Prerender Script for SEO-critical pages
 *
 * Uses Playwright to render React SPA routes at build time, saving static HTML
 * to dist/prerendered/. Flask serves these to bot user-agents (Googlebot, etc.)
 * while normal users get the SPA.
 *
 * Usage:
 *   npx tsx scripts/prerender.ts
 *
 * Prerequisites:
 *   - npm run build (must have dist/ directory)
 *   - npx playwright install chromium (must have browser installed)
 *
 * This script:
 *   1. Starts a local static server on the built dist/ directory
 *   2. Visits each target route with Playwright
 *   3. Waits for React to hydrate and content to render
 *   4. Saves the full HTML to dist/prerendered/<path>/index.html
 *   5. Shuts down the server
 */

import { chromium, type BrowserContext } from '@playwright/test';
import * as http from 'http';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { STATIC_URLS } from '../src/data/sitemapUrls';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');
const PRERENDER_DIR = path.join(DIST_DIR, 'prerendered');
const PRODUCTION_ORIGIN = 'https://easyfreeresume.com';

/**
 * Pages we intentionally skip prerendering (low SEO value).
 */
const PRERENDER_EXCLUDE = new Set([
  '/privacy-policy',
  '/terms-of-service',
]);

/**
 * Build the prerender route list dynamically from the same data sources
 * that generate the sitemap (STATIC_URLS).
 * This prevents drift between the sitemap and prerendered pages.
 */
function buildRoutesToPrerender(): string[] {
  const routes = new Set<string>();

  // Static pages (landing, blog, audience, CV, hub pages)
  for (const url of STATIC_URLS) {
    if (!PRERENDER_EXCLUDE.has(url.loc)) {
      routes.add(url.loc);
    }
  }

  // /resume-keywords/<role> (301 into the hub) and /examples/<role> (noindexed)
  // are not prerendered since the 2026-12 recovery prune: the validator below
  // rejects noindex HTML, and the server's X-Robots-Tag covers bots.

  return Array.from(routes);
}

// Allow scoping the prerender to a subset of routes for fast local iteration
// (e.g. PRERENDER_ONLY="/" to prerender just the homepage). Comma-separated.
// When unset, prerender the full route list.
const PRERENDER_ONLY = process.env.PRERENDER_ONLY;
const ROUTES_TO_PRERENDER = PRERENDER_ONLY
  ? PRERENDER_ONLY.split(',').map((r) => r.trim()).filter(Boolean)
  : buildRoutesToPrerender();

/** Ad hosts. The browser running the prerender must never reach these. */
const AD_HOSTS = /(^|\.)(googlesyndication|doubleclick|googleadservices|fundingchoicesmessages\.google|adtrafficquality)\./;

/**
 * Ad markup that must never be saved. The inline loader in index.html injects
 * AdSense in the visitor's browser; a saved copy loads it twice, and saved
 * injected scripts lose `async`, so they block rendering.
 */
const AD_MARKUP =
  /<(?:script|iframe)\b[^>]*\ssrc="[^"]*(?:googlesyndication|doubleclick|googleadservices|fundingchoicesmessages|adtrafficquality)[^>]*>|<ins\b[^>]*adsbygoogle[^>]*>|<meta\b[^>]*origin-trial[^>]*>/i;

/**
 * Simple static file server for the dist directory.
 * Serves index.html for SPA routes (any path without a file extension).
 */
function createStaticServer(distDir: string, port: number): Promise<http.Server> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = req.url || '/';
      const urlPath = new URL(url, `http://localhost:${port}`).pathname;

      // Prevent path traversal by ensuring the resolved path is within the dist directory
      const resolvedPath = path.resolve(path.join(distDir, urlPath));
      if (!resolvedPath.startsWith(path.resolve(distDir))) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('Forbidden');
        return;
      }

      // Try to serve the exact file first
      let filePath = resolvedPath;
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath);
        const contentTypes: Record<string, string> = {
          '.html': 'text/html',
          '.js': 'application/javascript',
          '.css': 'text/css',
          '.json': 'application/json',
          '.png': 'image/png',
          '.svg': 'image/svg+xml',
          '.ico': 'image/x-icon',
          '.woff2': 'font/woff2',
          '.txt': 'text/plain',
        };
        res.setHeader('Content-Type', contentTypes[ext] || 'application/octet-stream');
        fs.createReadStream(filePath).pipe(res);
        return;
      }

      // Mock API: /api/templates — TemplateCarousel needs this during prerender
      if (urlPath === '/api/templates') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          success: true,
          templates: [
            { id: 'classic-alex-rivera', name: 'Professional', description: 'Clean, structured layout with traditional formatting and excellent space utilization.', image_url: '/docs/templates/alex_rivera.png' },
            { id: 'classic-jane-doe', name: 'Elegant', description: 'Refined design with sophisticated typography and organized section layout.', image_url: '/docs/templates/jane_doe.png' },
            { id: 'modern-no-icons', name: 'Minimalist', description: 'Clean and simple design focused on content clarity and easy readability.', image_url: '/docs/templates/modern-no-icons.png' },
            { id: 'modern-with-icons', name: 'Modern', description: 'Contemporary design enhanced with visual icons and dynamic styling elements.', image_url: '/docs/templates/modern-with-icons.png' },
          ]
        }));
        return;
      }

      // SPA fallback: serve index.html
      const indexPath = path.join(distDir, 'index.html');
      res.setHeader('Content-Type', 'text/html');
      fs.createReadStream(indexPath).pipe(res);
    });

    server.on('error', reject);
    server.listen(port, () => resolve(server));
  });
}

/**
 * Meta tag identifiers that react-helmet-async manages via data-rh="true".
 * For each identifier we check: if a data-rh version exists in the HTML,
 * remove the original non-data-rh duplicate (which came from index.html).
 * If NO data-rh version exists, keep the original as a fallback.
 */
const META_TAG_PATTERNS: { attr: string; value: string }[] = [
  // <meta name="...">
  { attr: 'name', value: 'description' },
  { attr: 'name', value: 'robots' },
  { attr: 'name', value: 'author' },
  { attr: 'name', value: 'keywords' },
  { attr: 'name', value: 'theme-color' },
  { attr: 'name', value: 'msapplication-TileColor' },
  { attr: 'name', value: 'twitter:card' },
  { attr: 'name', value: 'twitter:url' },
  { attr: 'name', value: 'twitter:title' },
  { attr: 'name', value: 'twitter:description' },
  { attr: 'name', value: 'twitter:image' },
  // <meta property="...">
  { attr: 'property', value: 'og:type' },
  { attr: 'property', value: 'og:url' },
  { attr: 'property', value: 'og:title' },
  { attr: 'property', value: 'og:description' },
  { attr: 'property', value: 'og:image' },
  { attr: 'property', value: 'og:site_name' },
];

/**
 * Post-process prerendered HTML to fix duplicate meta tags.
 *
 * react-helmet-async APPENDS new <meta> tags with data-rh="true" to <head>
 * but does NOT remove the original tags from index.html. This means Google
 * sees the generic description first (from index.html) and ignores the
 * page-specific one (from Helmet). This function strips the originals
 * when a Helmet replacement exists.
 *
 * Also replaces any localhost:PORT URLs with the production origin
 * (belt-and-suspenders for the BlogLayout.tsx fix).
 */
function cleanPrerenderedHtml(html: string, localPort: number): string {
  let cleaned = html;

  // 1. Remove duplicate non-data-rh meta tags (only when data-rh equivalent exists)
  for (const { attr, value } of META_TAG_PATTERNS) {
    // Escape special regex characters in the value (e.g., "og:title" → "og:title")
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // Check if a data-rh="true" version of this tag exists
    const helmetPattern = new RegExp(
      `<meta\\s+[^>]*${attr}="${escaped}"[^>]*data-rh="true"[^>]*/?>` +
      `|<meta\\s+[^>]*data-rh="true"[^>]*${attr}="${escaped}"[^>]*/?>`,
      'i'
    );

    if (helmetPattern.test(cleaned)) {
      // Helmet injected a replacement — remove the original (the one WITHOUT data-rh)
      // Match meta tags with this attr=value that do NOT contain data-rh
      const originalPattern = new RegExp(
        `\\s*<meta\\s+(?![^>]*data-rh)[^>]*${attr}=["']${escaped}["'][^>]*/?>`,
        'gi'
      );
      cleaned = cleaned.replace(originalPattern, '');
    }
  }

  // 2. Remove stale HTML comment blocks from index.html
  cleaned = cleaned.replace(/\s*<!-- SEO Meta Tags -->\s*/g, '\n    ');
  cleaned = cleaned.replace(/\s*<!-- Open Graph \/ Facebook -->\s*/g, '\n    ');
  cleaned = cleaned.replace(/\s*<!-- Twitter -->\s*/g, '\n    ');

  // 3. Replace any remaining localhost URLs with production origin
  const localhostPattern = new RegExp(`http://localhost:${localPort}`, 'g');
  cleaned = cleaned.replace(localhostPattern, PRODUCTION_ORIGIN);

  return cleaned;
}

/**
 * Load a saved page and fail if React rebuilt it instead of hydrating it. The
 * production bundle drops console errors, so a broken hydration is silent: the
 * page still works, but its LCP waits for JavaScript.
 */
async function assertHydratesInPlace(context: BrowserContext, port: number, route: string) {
  const file = path.join(PRERENDER_DIR, route, 'index.html');
  // Classic inline script: runs before the deferred app bundle.
  const html = fs
    .readFileSync(file, 'utf-8')
    .replace('</body>', '<script>window.__h1 = document.querySelector("h1")</script></body>');
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  const url = `http://localhost:${port}${route}`;
  await page.route(url, (request) => request.fulfill({ contentType: 'text/html', body: html }));
  await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(500);
  const kept = await page.evaluate(() => (window as unknown as { __h1: Element | null }).__h1?.isConnected);
  await page.close();
  if (!kept) throw new Error(`${route} was re-rendered on load: prerendered HTML does not match the first client render`);
}

async function prerender() {
  const port = 4173;

  // Validate dist directory exists
  if (!fs.existsSync(DIST_DIR)) {
    console.error('Error: dist/ directory not found. Run "npm run build" first.');
    process.exit(1);
  }

  console.log(`Starting static server on port ${port}...`);
  const server = await createStaticServer(DIST_DIR, port);

  // Create prerender output directory
  if (fs.existsSync(PRERENDER_DIR)) {
    fs.rmSync(PRERENDER_DIR, { recursive: true });
  }
  fs.mkdirSync(PRERENDER_DIR, { recursive: true });

  console.log(`[prerender] ${ROUTES_TO_PRERENDER.length} routes to prerender`);
  console.log('Launching browser...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'EasyFreeResume-Prerender/1.0',
  });
  await context.route((url) => AD_HOSTS.test(url.hostname), (request) => request.abort());

  let successCount = 0;
  let failCount = 0;
  const adLeaks: string[] = [];

  for (const route of ROUTES_TO_PRERENDER) {
    const page = await context.newPage();

    try {
      const url = `http://localhost:${port}${route}`;
      console.log(`  Rendering: ${route}`);

      // Navigate and wait for network to be idle (React hydration complete)
      await page.goto(url, {
        waitUntil: 'networkidle',
        timeout: 30000,
      });

      // Wait for React root to have content (not just the app shell)
      await page.waitForSelector('#root > *', { timeout: 10000 });

      // Small delay for any remaining async rendering
      await page.waitForTimeout(500);

      // The inline loader still adds its (blocked) script tag, and AdContainer
      // renders an <ins> only after mount, so neither belongs in the snapshot.
      // Nor does a toast that happened to be open, or the preload Vite adds when
      // the app imports the Supabase SDK on demand: saved, it competes with the LCP.
      await page.evaluate(() => {
        document
          .querySelectorAll('script[src*="googlesyndication"], ins.adsbygoogle, .app-toaster > *, link[rel="modulepreload"][href*="/assets/supabase-"]')
          .forEach((el) => el.remove());
      });

      // React's server renderer marks Suspense boundaries and splits adjacent
      // text nodes with comments; a DOM snapshot has neither. Without them
      // hydrateRoot throws the page away and renders it again.
      // Fiber tags (React 18): 5 host element, 6 host text, 13 Suspense.
      // No named functions in here: tsx would wrap them in an undefined helper.
      await page.evaluate(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- React internals
        const root = document.getElementById('root') as any;
        const key = Object.keys(root).find((k) => k.startsWith('__reactContainer$'))!;
        const fibers = [root[key].stateNode.current];
        while (fibers.length) {
          const fiber = fibers.pop();
          if (fiber.sibling) fibers.push(fiber.sibling);
          if (fiber.child) fibers.push(fiber.child);
          if (fiber.tag !== 13) continue;
          const nodes: ChildNode[] = [];
          const inner = [fiber.child];
          while (inner.length) {
            const f = inner.pop();
            if (f.sibling) inner.push(f.sibling);
            if (f.tag === 5 || f.tag === 6) nodes.push(f.stateNode);
            else if (f.child) inner.push(f.child);
          }
          if (!nodes.length) throw new Error('Suspense boundary rendered nothing: cannot mark it for hydration');
          nodes[0].before(document.createComment('$'));
          nodes[nodes.length - 1].after(document.createComment('/$'));
        }

        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const texts: Node[] = [];
        while (walker.nextNode()) texts.push(walker.currentNode);
        for (const t of texts) {
          if (t.nextSibling?.nodeType === Node.TEXT_NODE) (t as Text).after(document.createComment(' '));
        }
      });

      // Get the full rendered HTML
      let html = await page.content();

      // Add prerender metadata comment
      html = html.replace(
        '<head>',
        `<head>\n    <!-- Prerendered: ${new Date().toISOString()} -->`
      );

      // Strip duplicate meta tags: remove original index.html tags when
      // react-helmet-async has injected page-specific replacements (data-rh="true")
      html = cleanPrerenderedHtml(html, port);

      // Mark the root so the client entry (main.tsx) uses hydrateRoot instead of
      // createRoot. Prerendered HTML is React's real output, so hydration adopts
      // it in place and the already-painted H1 keeps LCP credit.
      html = html.replace('<div id="root">', '<div id="root" data-prerendered="true">');

      // Validate: reject prerendered pages that accidentally contain noindex
      // (Only ErrorPage and NotFound should have noindex, never valid pages)
      if (/<meta\s+name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html) && !html.includes('<!-- prerender-noindex-ok -->')) {
        throw new Error('Prerendered HTML contains noindex meta tag — page likely rendered ErrorPage or NotFound');
      }

      const adTag = html.match(AD_MARKUP);
      if (adTag) {
        adLeaks.push(route);
        throw new Error(`Prerendered HTML contains ad markup: ${adTag[0].slice(0, 200)}`);
      }

      // Save to file
      const outputPath = route === '/'
        ? path.join(PRERENDER_DIR, 'index.html')
        : path.join(PRERENDER_DIR, route.slice(1), 'index.html');

      const outputDir = path.dirname(outputPath);
      fs.mkdirSync(outputDir, { recursive: true });
      fs.writeFileSync(outputPath, html, 'utf-8');

      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const pageTitle = titleMatch ? titleMatch[1] : '(no title)';
      console.log(`  ✓ ${route} → "${pageTitle}"`);

      successCount++;
    } catch (error) {
      console.error(`  FAILED: ${route} - ${error instanceof Error ? error.message : error}`);
      failCount++;
    } finally {
      await page.close();
    }
  }

  // Every route app.py serves prerendered to all visitors (PRERENDER_TO_ALL_ROUTES).
  for (const route of [
    '/',
    '/templates',
    '/ats-resume-templates',
    '/resume-keywords',
    '/free-resume-builder-no-sign-up',
    '/free-cv-builder-no-sign-up',
  ]) {
    if (ROUTES_TO_PRERENDER.includes(route)) await assertHydratesInPlace(context, port, route);
  }

  await browser.close();
  server.close();

  console.log(`\nPrerendering complete!`);
  console.log(`  Success: ${successCount}/${ROUTES_TO_PRERENDER.length}`);
  if (failCount > 0) {
    console.log(`  Failed: ${failCount}/${ROUTES_TO_PRERENDER.length}`);
  }
  console.log(`  Output: ${PRERENDER_DIR}`);
  if (adLeaks.length > 0) {
    throw new Error(`Ad markup in prerendered HTML: ${adLeaks.join(', ')}`);
  }
}

prerender().catch((error) => {
  console.error('Prerendering failed:', error);
  process.exit(1);
});
