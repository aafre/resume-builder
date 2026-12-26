/**
 * Tidy text pulled out of a PDF or DOCX before it goes to the AI.
 * Keeps line breaks (they carry the layout) and anything like 03/2019 or 3.8/4.0:
 * those are dates and grades, not page numbers.
 */
export function cleanText(text: string): string {
  return text
    .replace(/Page \d+ of \d+/gi, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

/** Scans and photos come out with next to no text. Works for any language. */
export function hasReadableText(text: string): boolean {
  return text.replace(/\s/g, '').length >= 50;
}
