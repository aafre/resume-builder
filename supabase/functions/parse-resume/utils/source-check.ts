/**
 * Compare the AI's output with the text it was given. No AI call: the model
 * cannot be trusted to report its own omissions.
 */

const normalize = (text: string) =>
  text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

/** Every string value in the output, except section types. */
function outputText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(outputText).join('\n');
  if (value && typeof value === 'object') {
    return Object.entries(value)
      .filter(([key]) => key !== 'type')
      .map(([, v]) => outputText(v))
      .join('\n');
  }
  return '';
}

/**
 * Source lines the output seems to have lost: most of their words appear nowhere in it.
 * ponytail: lines with fewer than 3 long words are skipped, so a lost single
 * skill goes unreported. Lower the limit if real imports show that matters.
 */
export function findMissingLines(rawText: string, resume: any): string[] {
  const output = normalize(
    outputText({ contact: resume.contact_info, sections: resume.sections })
  );
  return rawText
    .split('LINKS IN DOCUMENT:')[0]
    .split('\n')
    .filter((line) => {
      const words = normalize(line).match(/[\p{L}\p{N}]{4,}/gu) ?? [];
      const lost = words.filter((word) => !output.includes(word));
      return words.length >= 3 && lost.length > words.length / 2;
    });
}

/**
 * Lists whose items sit side by side in the source ("a • b • c") become
 * inline lists. The prompt asks for this too, but the model often ignores it.
 */
export function matchInlineLayout(rawText: string, sections: any[]): void {
  const lines = rawText.split('\n').map(normalize);

  for (const section of sections) {
    if (!['bulleted-list', 'dynamic-column-list'].includes(section?.type)) continue;
    const items: string[] = section.content.map(normalize).filter(Boolean);
    if (items.length < 3) continue;

    // Pairs of neighbours joined by a separator on one source line
    const joined = items.slice(1).filter((item, i) =>
      lines.some((line) => {
        const at = line.indexOf(items[i]);
        if (at < 0) return false;
        const rest = line.slice(at + items[i].length);
        const separator = rest.match(/^\s*[•|·,;]\s*/)?.[0];
        return separator !== undefined && rest.startsWith(item, separator.length);
      })
    );
    if (joined.length >= (items.length - 1) / 2) section.type = 'inline-list';
  }
}
