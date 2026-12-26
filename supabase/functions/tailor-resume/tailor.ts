/**
 * Request parsing and reply checks for tailor-resume.
 * No Deno or npm imports, so vitest can import it.
 */

export interface TailorItem {
  id: string;
  /** Empty in a review only when an answer is to become a new line. */
  text: string;
  context?: string;
  /** What the person said when asked about this line. Review only. */
  answer?: string;
  /** The job's wording for what they were asked about. Review only. */
  term?: string;
}

export type TailorRequest = { items: TailorItem[]; turnstile_token: string | null } & (
  | { task: 'review' }
  | { task: 'job'; job: string }
);

export interface Suggestion {
  id: string;
  verdict: 'rewrite' | 'ask';
  why: string;
  question: string | null;
  text: string | null;
}

export interface Requirement {
  term: string;
  must: boolean;
  status: 'shown' | 'partly' | 'missing';
  line: string | null;
  question: string | null;
}

export const ERRORS = {
  invalid: [400, "That request couldn't be read. A job description needs at least 50 characters."],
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
const isOptional = (value: unknown, max: number): value is string | undefined =>
  value === undefined || isText(value, max);

/** The request with only the known fields, or null if anything is out of bounds. */
export function parseRequest(body: string): TailorRequest | null {
  let data: any;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }

  const { task, job, items, turnstile_token = null } = data ?? {};
  if (task !== 'review' && task !== 'job') return null;
  if (turnstile_token !== null && typeof turnstile_token !== 'string') return null;
  if (!Array.isArray(items) || items.length < 1 || items.length > 80) return null;

  const clean: TailorItem[] = [];
  for (const item of items) {
    const { id, text, context, answer, term } = item ?? {};
    if (!isText(id, 100) || !id || !isText(text, 600) || !isOptional(context, 120)) return null;
    const next: TailorItem = { id, text: text.trim() ? text : '', context };
    if (task === 'review') {
      if (!isOptional(answer, 300) || !isOptional(term, 60)) return null;
      if (answer?.trim()) next.answer = answer;
      if (term?.trim()) next.term = term;
    }
    if (!next.text && !next.answer) return null;
    clean.push(next);
  }
  if (new Set(clean.map((i) => i.id)).size !== clean.length) return null;
  if (clean.reduce((total, i) => total + i.text.length, 0) > 15000) return null;

  if (task === 'review') return { task, items: clean, turnstile_token };
  if (typeof job !== 'string' || job.trim().length < 50 || job.trim().length > 8000) return null;
  return { task, job: job.trim(), items: clean, turnstile_token };
}

// "Node.js", ".NET", "C++", "C#" stay whole; "/", "-" and "&" split.
const WORD = /\.?[\p{L}\p{M}\p{N}]+(?:\.[\p{L}\p{M}\p{N}]+)*[+#]*/gu;
// Chinese, Japanese and Korean run into "Docker" with no space between them.
const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]+/gu;
const TOOL_SHAPE = /[\p{N}+#]|.\.|^\.|.\p{Lu}/u;
// One token per word, or per character where words are not spaced apart.
const TOKEN = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]|[^\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]+/gu;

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
    .flatMap((line) =>
      Array.from(line.matchAll(WORD), ({ 0: word, index }) => ({
        word,
        key: word.toLowerCase().replace(/(?!^)\./g, ''),
        opens: /(?:^|[.!?…]\s)[^\p{L}\p{N}]*$/u.test(line.slice(0, index)),
      }))
    );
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

/** At most two words the line did not have, and not at least a fifth shorter. */
function barelyChanges(before: string, after: string): boolean {
  const tokens = (text: string) => words(text).flatMap((w) => w.key.match(TOKEN) ?? []);
  const old = tokens(before);
  const next = tokens(after);
  const spare = [...old];
  let added = 0;
  for (const key of next) {
    const at = spare.indexOf(key);
    if (at < 0) added++;
    else spare.splice(at, 1);
  }
  return added <= 2 && next.length > old.length * 0.8;
}

/**
 * Whether a rewrite says only what the person said, and says it differently enough to show.
 *
 * ponytail: a word-shape check, not meaning. It misses an invented tool that is lowercase or
 * opens a sentence, a number written as a word, and a number reused for something else. It
 * over-drops German, which capitalises every noun. The person still accepts each one by hand.
 */
function usable(next: string, item: TailorItem): boolean {
  const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
  // 600 is the item cap: a longer line could not be sent back.
  if (next.length > 600 || squash(next) === squash(item.text)) return false;

  const source = [item.text, item.context, item.answer, item.term].join('\n');
  const known = new Set(numbers(source));
  if (numbers(next).some((n) => !known.has(n))) return false;

  const own = new Set(words(source).map((w) => w.key));
  const invented = words(next).some(
    ({ word, key, opens }) =>
      /\p{L}/u.test(word) && // bare numbers are the number check's job
      !has(own, key) &&
      (TOOL_SHAPE.test(word) || (!opens && /^\p{Lu}/u.test(word)))
  );
  return !invented && (!!item.answer || !barelyChanges(item.text, next));
}

const trimmed = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/** The model's review, keeping only what can be shown. A line left out counts as strong. */
export function cleanReview(raw: unknown[], items: TailorItem[]): Suggestion[] {
  const unseen = new Map(items.map((i) => [i.id, i]));
  const kept: Suggestion[] = [];

  for (const entry of raw) {
    const { id, verdict, why, question, text } = (entry ?? {}) as Record<string, unknown>;
    const item = unseen.get(id as string);
    if (!item) continue;
    unseen.delete(item.id);

    const next = trimmed(text);
    const rewrite = next && usable(next, item) ? next : null;
    const base = { id: item.id, why: trimmed(why) ?? '' };

    if (verdict === 'rewrite' && rewrite) {
      kept.push({ ...base, verdict, question: null, text: rewrite });
    } else if (verdict === 'ask' && !item.answer) {
      const ask = trimmed(question);
      // A digit in a question suggests a figure to the person.
      if (ask && !/\p{Nd}/u.test(ask)) kept.push({ ...base, verdict, question: ask, text: rewrite });
    }
  }
  return kept;
}

/** The model's requirements, keeping those the job really names. */
export function cleanRequirements(
  raw: unknown[],
  { job, items }: { job: string; items: TailorItem[] }
): Requirement[] {
  const flat = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const posting = flat(job);
  const ids = new Set(items.map((i) => i.id));
  const seen = new Set<string>();
  const kept: Requirement[] = [];

  for (const entry of raw) {
    const { term, must, status, line, question } = (entry ?? {}) as Record<string, unknown>;
    const name = trimmed(term);
    // 60 is the cap on an item's term, which this comes back as.
    if (!name || name.length > 60) continue;
    if (status !== 'shown' && status !== 'partly' && status !== 'missing') continue;
    const key = flat(name);
    if (seen.has(key) || !posting.includes(key)) continue;
    seen.add(key);

    const best = status !== 'missing' && ids.has(line as string) ? (line as string) : null;
    const proven = status === 'shown' && !best ? 'missing' : status;
    kept.push({
      term: name,
      must: must === true,
      status: proven,
      line: best,
      question: proven === 'shown' ? null : trimmed(question),
    });
  }
  return kept;
}
