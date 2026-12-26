/**
 * Request parsing and edit checks for tailor-resume.
 * No Deno or npm imports, so vitest can import it.
 */

export interface TailorItem {
  id: string;
  text: string;
  context?: string;
}

export interface TailorRequest {
  job: string;
  items: TailorItem[];
  confirmed: string[];
  turnstile_token: string | null;
}

export interface TailorEdit {
  id: string;
  text: string;
}

export const ERRORS = {
  invalid: [400, "That request couldn't be read. Check that the job description has at least 50 characters."],
  auth: [401, 'Your session has ended. Refresh the page and try again.'],
  bot_check: [403, "Couldn't verify your browser, please refresh and try again."],
  limit_user: [429, "You've reached today's limit for suggestions. Try again tomorrow."],
  limit_ip: [429, "Your network has reached today's limit for suggestions. Try again tomorrow."],
  busy: [503, "Suggestions aren't available right now. Please try again later."],
  failed: [502, "Suggestions couldn't be written just now. Please try again."],
} as const;

export type TailorErrorCode = keyof typeof ERRORS;

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max;

/** The request with only the known fields, or null if anything is out of bounds. */
export function parseRequest(body: string): TailorRequest | null {
  let data: any;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }

  const { job, items, confirmed, turnstile_token = null } = data ?? {};
  if (typeof job !== 'string' || job.trim().length < 50 || job.trim().length > 8000) return null;
  if (turnstile_token !== null && typeof turnstile_token !== 'string') return null;
  if (!Array.isArray(confirmed) || confirmed.length > 20 || !confirmed.every((c) => isText(c, 60))) return null;
  if (!Array.isArray(items) || items.length < 1 || items.length > 80) return null;

  const clean: TailorItem[] = [];
  for (const item of items) {
    const { id, text, context } = item ?? {};
    if (!isText(id, 100) || !id || !isText(text, 600) || !text.trim()) return null;
    if (context !== undefined && !isText(context, 120)) return null;
    clean.push({ id, text, context });
  }
  if (new Set(clean.map((i) => i.id)).size !== clean.length) return null;
  if (clean.reduce((total, i) => total + i.text.length, 0) > 15000) return null;

  return { job: job.trim(), items: clean, confirmed: confirmed.filter((c) => c.trim()), turnstile_token };
}

// "Node.js", ".NET", "C++", "C#" stay whole; "/", "-" and "&" split.
const WORD = /\.?[\p{L}\p{M}\p{N}]+(?:\.[\p{L}\p{M}\p{N}]+)*[+#]*/gu;
// Chinese, Japanese and Korean run into "Docker" with no space between them.
const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]+/gu;
const TOOL_SHAPE = /[\p{N}+#]|.\.|^\.|.\p{Lu}/u;
const LIST_ITEM = /^\s*[-*•·▪◦]\s+\S+(?:\s+\S+){0,2}\s*$/;

interface Word {
  word: string;
  key: string;
  /** First word of a line or sentence, where a capital says nothing about the word */
  opens: boolean;
}

function words(text: string): Word[] {
  return text
    .normalize('NFKC')
    .replace(CJK, ' $& ')
    .split('\n')
    .flatMap((line) => {
      // A short bullet such as "- Kubernetes" is a list entry, not a sentence.
      const listItem = LIST_ITEM.test(line);
      return Array.from(line.matchAll(WORD), ({ 0: word, index }) => ({
        word,
        key: word.toLowerCase().replace(/(?!^)\./g, ''),
        opens: !listItem && /(?:^|[.!?…]\s)[^\p{L}\p{N}]*$/u.test(line.slice(0, index)),
      }));
    });
}

const has = (set: Set<string>, key: string) =>
  set.has(key) || set.has(`${key}s`) || set.has(key.replace(/s$/, ''));

/** Numbers with any %, +, x, k, m or bn attached: "1,000" equals "1000", "20 per cent" equals "20%". */
function numbers(text: string): string[] {
  const plain = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s*(?:%|\bper ?cent\b)/g, '%')
    .replace(/(?<=\p{Nd})[,.](?=\p{Nd}{3}(?!\p{Nd}))/gu, '');
  return plain.match(/\p{Nd}+(?:[.,]\p{Nd}+)*(?:%|\+|(?:k|m|bn|x)(?![\p{L}\p{N}]))?/gu) ?? [];
}

/**
 * Drops any edit that could put something in the resume the person did not write.
 *
 * ponytail: a word-shape check, not meaning. It misses invented numbers written as
 * words, a number reused for something else, lowercase tool names the job also
 * writes in lowercase, and terms the job never mentions. It over-drops German,
 * which capitalises every noun. The person still accepts each edit by hand.
 */
export function cleanEdits(
  raw: unknown[],
  { job, items, confirmed }: Pick<TailorRequest, 'job' | 'items' | 'confirmed'>
): TailorEdit[] {
  const originals = new Map(items.map((i) => [i.id, i.text]));
  const own = new Set(
    words([...items.flatMap((i) => [i.text, i.context ?? '']), ...confirmed].join('\n')).map((w) => w.key)
  );

  const inJob = new Set<string>();
  const lowercased = new Set<string>();
  const capitalised = new Set<string>();
  for (const { word, key, opens } of words(job)) {
    inJob.add(key);
    if (word === word.toLowerCase()) lowercased.add(key);
    else if (!opens && /^\p{Lu}.*\p{Ll}/u.test(word)) capitalised.add(key);
  }

  const addsJobTerm = (text: string) =>
    words(text).some(
      ({ word, key, opens }) =>
        /\p{L}/u.test(word) && // bare numbers are the number check's job
        !has(own, key) &&
        has(inJob, key) &&
        (TOOL_SHAPE.test(word) ||
          (!opens && /^\p{Lu}/u.test(word)) ||
          (capitalised.has(key) && !lowercased.has(key)))
    );

  const addsNumber = (text: string, original: string) => {
    // "ISO 9001" may be added if the person confirmed it, without licensing 9001 elsewhere.
    const rest = confirmed.reduce((t, c) => t.split(c.toLowerCase()).join(' '), text.toLowerCase());
    const known = new Set(numbers(original));
    return numbers(rest).some((n) => !known.has(n));
  };

  const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
  const seen = new Set<string>();
  const edits: TailorEdit[] = [];

  for (const edit of raw) {
    const { id, text } = (edit ?? {}) as Partial<TailorEdit>;
    if (typeof id !== 'string' || typeof text !== 'string') continue;
    const original = originals.get(id);
    if (original === undefined || seen.has(id)) continue;
    seen.add(id);

    const next = text.trim();
    if (!next || squash(next) === squash(original)) continue;
    if (next.length > original.length * 1.6 + 40) continue;
    if (addsNumber(next, original) || addsJobTerm(next)) continue;
    edits.push({ id, text: next });
  }
  return edits;
}
