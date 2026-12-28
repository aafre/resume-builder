import { toastWarning } from './toasts';

// Scripts the PDF fonts can't draw, checked by rendering (2026-12-28).
// Missing glyphs print as blank gaps, so we warn before the user ships one.
// modern (wkhtmltopdf): falls back to DejaVu Sans, which covers Latin, Greek,
//   Cyrillic, Hebrew and Arabic, but not the scripts below.
// classic (Typst, its embedded fonts): draws Latin, Greek, Cyrillic, Armenian, Hebrew,
//   Devanagari and core Arabic. Not the scripts below, nor Urdu, Sindhi or Pashto letters.
const CJK_THAI = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}`;
const MODERN = new RegExp(`[${CJK_THAI}\\p{Script=Devanagari}]`, 'u');
const INDIC_AND_OTHERS = String.raw`\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Myanmar}\p{Script=Ethiopic}\p{Script=Khmer}`;
// Arabic letters beyond the core alphabet and Persian
const ARABIC_EXTENDED = String.raw`\u0620\u063B-\u063F\u066E-\u0673\u0675-\u0678\u067C\u067D\u0681\u0682\u0685\u0688-\u0690\u0692-\u0697\u0699-\u06A3\u06A5-\u06A8\u06AA-\u06AE\u06B0-\u06BD\u06BF-\u06CB\u06CD-\u06EF\u06FA-\u06FF\u0750-\u077F`;
const CLASSIC = new RegExp(`[${CJK_THAI}${INDIC_AND_OTHERS}${ARABIC_EXTENDED}]`, 'u');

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
