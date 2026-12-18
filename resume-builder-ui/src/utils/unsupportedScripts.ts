import { toastWarning } from './toasts';

// Scripts the PDF fonts can't draw, checked by rendering on DEV (2026-12-18).
// Missing glyphs print as blank gaps, so we warn before the user ships one.
// modern (wkhtmltopdf): falls back to DejaVu Sans, which covers Latin, Greek,
//   Cyrillic, Hebrew and Arabic, but not the scripts below.
// classic (xelatex + Latin Modern Roman): Latin only.
const ALL = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Devanagari}\p{Script=Thai}`;
const MODERN = new RegExp(`[${ALL}]`, 'u');
const CLASSIC = new RegExp(
  `[${ALL}\\p{Script=Greek}\\p{Script=Cyrillic}\\p{Script=Hebrew}\\p{Script=Arabic}]`,
  'u'
);

/** First character the template's PDF font can't render, or null. */
export function findUnsupportedChar(text: string, templateId: string): string | null {
  return text.match(templateId.startsWith('classic') ? CLASSIC : MODERN)?.[0] ?? null;
}

// Once per template per page session: preview refreshes on every edit.
const warned = new Set<string>();

/** Non-blocking heads-up before a preview or download; never stops the PDF. */
export function warnUnsupportedChars(text: string, templateId: string): void {
  if (warned.has(templateId)) return;
  const ch = findUnsupportedChar(text, templateId);
  if (!ch) return;
  warned.add(templateId);
  toastWarning(
    `Some characters (like "${ch}") aren't supported by this template yet and will be missing from the PDF.`
  );
}
