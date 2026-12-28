/**
 * Request parsing and reply checks for tailor-resume.
 * No Deno or npm imports, so vitest can import it.
 */

export interface TailorItem {
  id: string;
  /** Empty in a review only when an answer is to become a new line. */
  text: string;
  context?: string;
  /** Whether they still do this job. Review only. */
  current?: boolean;
  /** Groups the lines of one job, so one can be picked to go first. Review only. */
  role?: string;
  /** What the person said when asked about this line. Review only. */
  answer?: string;
  /** The job's wording for what they were asked about. Review only. */
  term?: string;
}

/** Longest line taken in or given back. */
const MAX_LINE = 1000;

type Spelling = 'UK' | 'US';

/** One list on the resume, such as "Skills". */
export interface SkillList {
  id: string;
  name: string;
  skills: string[];
}

export type TailorRequest = { items: TailorItem[]; turnstile_token: string | null } & (
  /** `samples` are strong lines by the same person, to match their voice. */
  | { task: 'review'; job?: string; samples?: string[]; spelling?: Spelling; skills?: SkillList[] }
  /** Always tries each line, where a review may call it strong. */
  | { task: 'refine'; samples?: string[]; spelling?: Spelling }
  | { task: 'job'; job: string }
  /** A first resume. Each item's text is their rough note about one thing they have done. */
  | { task: 'start'; goal: string; study?: string }
);

export interface Suggestion {
  id: string;
  verdict: 'rewrite' | 'ask';
  why: string;
  question: string | null;
  text: string | null;
}

const KINDS = ['typo', 'tense', 'person', 'spelling', 'name'] as const;

export interface Fix {
  id: string;
  kind: (typeof KINDS)[number];
  text: string;
}

export interface Lead {
  /** Id of the line to move to the top of its job */
  line: string;
  why: string;
}

export interface SkillChange {
  action: 'add' | 'remove';
  /** Id of the list to change. */
  list: string;
  name: string;
  /** Add: id of the line that proves it. */
  line: string | null;
  /** Remove: the skill that says the same and stays. Null when it does not fit the job. */
  same: string | null;
  why: string;
}

export interface Requirement {
  term: string;
  must: boolean;
  status: 'shown' | 'partly' | 'missing';
  line: string | null;
  question: string | null;
  /** Where proof of it belongs. */
  place: 'skills' | 'summary' | 'job';
}

/** What was written for one item, or for "summary" or "skills". */
export interface Block {
  id: string;
  lines: string[];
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

function parseSkills(lists: unknown): SkillList[] | null {
  if (!Array.isArray(lists) || lists.length > 10) return null;
  const clean: SkillList[] = [];
  for (const list of lists) {
    const { id, name, skills } = list ?? {};
    if (!isText(id, 100) || !id || !isText(name, 120)) return null;
    if (!Array.isArray(skills) || skills.length > 60 || !skills.every((s) => isText(s, 120))) return null;
    clean.push({ id, name, skills });
  }
  return new Set(clean.map((l) => l.id)).size === clean.length ? clean : null;
}

/** The request with only the known fields, or null if anything is out of bounds. */
export function parseRequest(body: string): TailorRequest | null {
  let data: any;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }

  const { task, job, goal, study, items, samples, spelling, skills, turnstile_token = null } = data ?? {};
  if (task !== 'review' && task !== 'refine' && task !== 'job' && task !== 'start') return null;
  if (turnstile_token !== null && typeof turnstile_token !== 'string') return null;
  if (!Array.isArray(items) || items.length < 1 || items.length > 80) return null;

  const clean: TailorItem[] = [];
  for (const item of items) {
    const { id, text, context, current, role, answer, term } = item ?? {};
    if (!isText(id, 100) || !id || !isText(text, MAX_LINE) || !isOptional(context, 120)) return null;
    const next: TailorItem = { id, text: text.trim() ? text : '', context };
    if (task === 'review' || task === 'refine') {
      if (!isOptional(answer, 300) || !isOptional(term, 60) || !isOptional(role, 120)) return null;
      if (current !== undefined && typeof current !== 'boolean') return null;
      if (current !== undefined) next.current = current;
      if (role?.trim()) next.role = role;
      if (task === 'review' && answer?.trim()) next.answer = answer;
      if (task === 'review' && term?.trim()) next.term = term;
    }
    if (!next.text && !next.answer) return null;
    clean.push(next);
  }
  if (new Set(clean.map((i) => i.id)).size !== clean.length) return null;
  if (clean.reduce((total, i) => total + i.text.length, 0) > 15000) return null;

  if (task === 'start') {
    if (!isText(goal, 120) || !goal.trim() || !isOptional(study, 200) || clean.length > 8) return null;
    // These would be taken for the blocks that belong to the whole resume
    if (clean.some((i) => i.id === 'summary' || i.id === 'skills')) return null;
    return { task, goal: goal.trim(), ...(study?.trim() && { study: study.trim() }), items: clean, turnstile_token };
  }

  const posting = typeof job === 'string' ? job.trim() : '';
  const readable = posting.length >= 50 && posting.length <= 8000;
  if (task === 'job') return readable ? { task, job: posting, items: clean, turnstile_token } : null;

  if (spelling !== undefined && spelling !== 'UK' && spelling !== 'US') return null;
  if (samples !== undefined && !(Array.isArray(samples) && samples.length <= 3 && samples.every((s) => isText(s, 600)))) {
    return null;
  }
  const voice = { ...(samples && { samples }), ...(spelling && { spelling }) };
  if (task === 'refine') return { task, items: clean, ...voice, turnstile_token };

  if (job !== undefined && !readable) return null;
  const lists = skills === undefined ? [] : parseSkills(skills);
  if (!lists) return null;
  return { task, items: clean, ...(posting && { job: posting }), ...voice, ...(skills && { skills: lists }), turnstile_token };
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

/**
 * At most two new words, and not much shorter. A line that opens the same and is only cut
 * back has mostly lost something, so it must come out far shorter to count.
 */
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
  return added <= 2 && next.length > old.length * (next[0] === old[0] ? 0.55 : 0.8);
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
  // A longer line could not be sent back.
  if (next.length > MAX_LINE || squash(next) === squash(item.text)) return false;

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

/** The model's review, keeping only what can be shown, with at most `maxAsks` questions. */
export function cleanReview(raw: unknown[], items: TailorItem[], maxAsks = Infinity): Suggestion[] {
  const unseen = new Map(items.map((i) => [i.id, i]));
  const kept: Suggestion[] = [];
  let asks = 0;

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
      // A figure the line does not have would put words in the person's mouth.
      const own = numbers(item.text);
      if (!ask || !numbers(ask).every((n) => own.includes(n))) continue;
      if (++asks <= maxAsks) kept.push({ ...base, verdict, question: ask, text: rewrite });
      else if (rewrite) kept.push({ ...base, verdict: 'rewrite', question: null, text: rewrite });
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
    const { term, must, status, line, question, place } = (entry ?? {}) as Record<string, unknown>;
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
      place: place === 'skills' || place === 'summary' ? place : 'job',
    });
  }
  return kept;
}

// Numbers and currency marks, in order.
const figures = (text: string) => [...numbers(text), ...(text.match(/\p{Sc}/gu) ?? [])].join(' ');

/** Single-character edits that turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/** A slip or an ending, not another word: "recieved" for "received", "Plan" for "Planned". */
function sameWord(a: string, b: string): boolean {
  const [short, long] = [a, b]
    .map((word) => word.toLowerCase().replace(/ie(?=[ds]$)/, 'y'))
    .sort((x, y) => x.length - y.length);
  if (short.length > 2 && long.startsWith(short) && long.length - short.length <= 3) return true;
  const edits = distance(short, long);
  return edits <= 1 || (edits === 2 && short.length > 2);
}

// The only words a fix may add or take out whole.
const SMALL = new Set(
  'a an the of to in on at for from by with and is are was were has have had i my me we our us'.split(' ')
);
const NEGATION = /\b(?:not?|never|nor|without|cannot|\w+n['’]?t)\b/gi;

/** Whether `after` only corrects words: each new one is a form of an old one, or a small word. */
function onlySlips(before: string, after: string): boolean {
  // Apostrophes go first, so "teams" to "team's" is not two new words.
  const list = (text: string) => words(text.replace(/(?<=\p{L})['’](?=\p{L})/gu, '')).map((w) => w.word);
  const spare = list(before);
  const take = (at: number) => at >= 0 && spare.splice(at, 1).length > 0;
  const small = (word: string) => SMALL.has(word.toLowerCase());
  const kept = new Set(list(after).map((word) => word.toLowerCase()));
  const added = list(after).filter((word) => !take(spare.indexOf(word)));
  return (
    (before.match(NEGATION)?.length ?? 0) === (after.match(NEGATION)?.length ?? 0) &&
    added.every((word) => take(spare.findIndex((old) => sameWord(old, word))) || small(word)) &&
    // What is left was taken out: small words and doubled ones only
    spare.every((word) => small(word) || kept.has(word.toLowerCase()))
  );
}

/** "I manage" becomes "Manage": a new first word keeps the old line's capital. */
function keepCapital(before: string, after: string): string {
  if (!/^\P{L}*\p{Lu}/u.test(before) || words(before)[0]?.key === words(after)[0]?.key) return after;
  return after.replace(/\p{L}/u, (letter) => letter.toUpperCase());
}

/**
 * The model's proofreading, keeping only corrections. A rewritten line needs none.
 *
 * ponytail: spelling distance, not grammar. It over-drops "taught" for "teach" and two
 * words joined into one. It lets through a short word swapped for another one letter away
 * and a new word order. Small words and negations are English only.
 */
export function cleanFixes(raw: unknown[], items: TailorItem[], suggestions: Suggestion[]): Fix[] {
  const unseen = new Map(items.map((i) => [i.id, i]));
  const rewritten = new Set(suggestions.filter((s) => s.verdict === 'rewrite').map((s) => s.id));
  const kept: Fix[] = [];

  for (const entry of raw) {
    const { id, kind, text } = (entry ?? {}) as Record<string, unknown>;
    const item = unseen.get(id as string);
    if (!item) continue;
    unseen.delete(item.id);

    const next = trimmed(text);
    if (!next || next.length > MAX_LINE || rewritten.has(item.id) || !KINDS.includes(kind as Fix['kind'])) continue;
    const fixed = keepCapital(item.text, next);
    if (fixed === item.text || figures(fixed) !== figures(item.text) || !onlySlips(item.text, fixed)) continue;
    kept.push({ id: item.id, kind: kind as Fix['kind'], text: fixed });
  }
  return kept;
}

/** The model's picks for first line, at most one a job and never the line already there. */
export function cleanLeads(raw: unknown[], items: TailorItem[]): Lead[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const first = new Map<string, string>();
  for (const { id, role } of items) if (role && !first.has(role)) first.set(role, id);
  const led = new Set<string>();
  const kept: Lead[] = [];

  for (const entry of raw) {
    const { line, why } = (entry ?? {}) as Record<string, unknown>;
    const item = byId.get(line as string);
    if (!item?.role || first.get(item.role) === item.id || led.has(item.role)) continue;
    const reason = trimmed(why) ?? '';
    const own = new Set(numbers(item.text));
    if (numbers(reason).some((n) => !own.has(n))) continue;
    led.add(item.role);
    kept.push({ line: item.id, why: reason });
  }
  return kept;
}

/**
 * The model's skill changes, keeping an addition only when the line it names holds those very words,
 * and a removal only when it repeats a skill that stays or, with a job, comes with a reason.
 */
export function cleanSkills(raw: unknown[], lists: SkillList[], items: TailorItem[], job?: string): SkillChange[] {
  const keyOf = (text: string) => ` ${words(text).map((w) => w.key).join(' ')} `;
  const all = lists.flatMap((l) => l.skills);
  const kept: SkillChange[] = [];
  const seen = new Set<string>();
  const gone = new Set<string>();

  for (const entry of raw) {
    const { action, list, name, line, same, why } = (entry ?? {}) as Record<string, unknown>;
    const target = lists.find((l) => l.id === list);
    const skill = trimmed(name);
    if (!target || !skill || !keyOf(skill).trim()) continue;
    const key = keyOf(skill);
    if (seen.has(key)) continue;

    if (action === 'add') {
      const proof = items.find((i) => i.id === line);
      if (skill.length > 60 || words(skill).length > 4 || !proof || isHobby(proof) || !keyOf(proof.text).includes(key)) continue;
      if (all.some((s) => keyOf(s).includes(key))) continue;
      seen.add(key);
      kept.push({ action, list: target.id, name: skill, line: proof.id, same: null, why: '' });
    } else if (action === 'remove' && target.skills.includes(skill)) {
      const twin = trimmed(same);
      const reason = trimmed(why) ?? '';
      // An exact repeat names itself, so it has to be there twice
      const stays = twin && !gone.has(twin) && all.filter((s) => s === twin).length > (twin === skill ? 1 : 0);
      if (twin ? !stays : !job || !reason) continue;
      seen.add(key);
      if (twin !== skill) gone.add(skill);
      kept.push({ action, list: target.id, name: skill, line: null, same: twin, why: reason });
    }
  }
  const most = (action: SkillChange['action']) => kept.filter((k) => k.action === action).slice(0, 5);
  return [...most('add'), ...most('remove')];
}

/** The model's first resume, keeping only lines that say no more than the person did. */
export function cleanBlocks(raw: unknown[], { goal, study, items }: { goal: string; study?: string; items: TailorItem[] }): Block[] {
  const all = [study, ...items.flatMap((i) => [i.context, i.text])].join('\n');
  // Text is empty so that the note counts as what they answered
  const sources = new Map<string, { item: TailorItem; most: number }>([
    ['summary', { item: { id: 'summary', text: '', answer: all, context: goal }, most: 1 }],
    ['skills', { item: { id: 'skills', text: '', answer: all }, most: 8 }],
    ...items.map((i) => [i.id, { item: { id: i.id, text: '', answer: i.text, context: i.context }, most: 4 }] as const),
  ]);
  const kept: Block[] = [];
  for (const entry of raw) {
    const { id, lines } = (entry ?? {}) as Record<string, unknown>;
    const source = sources.get(id as string);
    if (!source || !Array.isArray(lines)) continue;
    sources.delete(id as string);
    const good = lines.map(trimmed).filter((l): l is string => !!l && usable(l, source.item));
    const unique = good.filter((l, i) => good.findIndex((g) => g.toLowerCase() === l.toLowerCase()) === i);
    if (unique.length) kept.push({ id: id as string, lines: unique.slice(0, source.most) });
  }
  return kept;
}

/** Each job's lines, for the jobs with more than one. */
function leadRoles(items: TailorItem[]) {
  const roles = new Map<string, { id: string; title: string; lines: { id: string; text: string }[] }>();
  for (const { id, text, context = '', role } of items) {
    if (!role) continue;
    const found = roles.get(role) ?? { id: role, title: context, lines: [] };
    roles.set(role, found);
    found.lines.push({ id, text });
  }
  return [...roles.values()].filter((r) => r.lines.length > 1);
}

/** More questions than this reads as homework. */
const MAX_ASKS = 5;

// ponytail: English headings only. In another language the prompt has to notice.
const isHobby = ({ role, context }: TailorItem) => !role && /\b(?:hobb(?:y|ies)|interests|pastimes?)\b/i.test(context ?? '');

export type PromptName = 'start' | 'review' | 'refine' | 'fix' | 'lead' | 'job' | 'skills' | 'compare';

/** Sends one prompt and resolves with the list in the reply. */
export type Ask = (prompt: PromptName, data: object) => Promise<unknown[]>;

/** Extras: losing one must not lose the reply. */
const optional = (ask: Ask) => (prompt: PromptName, data: object) =>
  ask(prompt, data).catch((error) => {
    // Name and status only: messages can quote the reply.
    console.error(`tailor-resume ${prompt} failed:`, error?.status ?? error?.name);
    return [] as unknown[];
  });

/**
 * Drops every rewrite that a second look, not told which one is new, does not pick over the
 * person's own line. A question whose tighter line goes stays a question.
 */
async function onlyStronger(suggestions: Suggestion[], items: TailorItem[], ask: Ask): Promise<Suggestion[]> {
  const byId = new Map(items.map((i) => [i.id, i]));
  // Every other pair is swapped, so a liking for "a" or "b" cannot decide
  const pairs = suggestions
    .filter((s) => s.text)
    .map(({ id, text }, i) => {
      const { text: old, context } = byId.get(id)!;
      return { id, context, ...(i % 2 ? { a: text, b: old } : { a: old, b: text }) };
    });
  if (!pairs.length) return suggestions;
  const verdicts = (await optional(ask)('compare', { pairs })) as { id?: unknown; better?: unknown }[];
  if (!verdicts.length) return suggestions; // the check failed, so the person decides
  const wins = new Set(
    pairs.flatMap(({ id }, i) => (verdicts.find((v) => v?.id === id)?.better === (i % 2 ? 'a' : 'b') ? [id] : []))
  );
  return suggestions.flatMap((s) => (!s.text || wins.has(s.id) ? [s] : s.verdict === 'ask' ? [{ ...s, text: null }] : []));
}

/** The reply to a request, from as many prompts as it needs. */
export async function runTask(request: TailorRequest, ask: Ask) {
  const { items } = request;
  if (request.task === 'job') {
    const list = await ask('job', { job: request.job, items });
    return { requirements: cleanRequirements(list, request) };
  }

  if (request.task === 'start') {
    const { goal, study } = request;
    const list = await ask('start', { goal, study, items });
    return { blocks: cleanBlocks(list, request) };
  }

  const { samples, spelling } = request;
  if (request.task === 'refine') {
    const list = await ask('refine', { items: items.map(({ id, text, context }) => ({ id, text, context })), samples, spelling });
    return { items: await onlyStronger(cleanReview(list, items), items, ask) };
  }

  const extra = optional(ask);
  // With an answer this is a follow-up on a line, not a review of the whole resume.
  const whole = !items.some((i) => i.answer);
  const roles = whole ? leadRoles(items) : [];
  // Hobbies get typo fixes and nothing else
  const judged = whole ? items.filter((i) => !isHobby(i)) : items;

  const lists = request.skills?.length ? request.skills : null;
  // An answer can name skills too: "Python, Go and Rust"
  const proof = whole ? judged : items.flatMap(({ id, answer }) => (answer ? [{ id, text: answer }] : []));

  const review = async () => {
    if (!judged.length) return [];
    const list = await ask('review', {
      items: judged.map(({ id, text, context, answer, term }) => ({ id, text, context, answer, term })),
      samples,
      spelling,
    });
    const found = cleanReview(list, judged, MAX_ASKS);
    return whole ? onlyStronger(found, judged, ask) : found;
  };

  const [suggestions, fixed, led, skilled] = await Promise.all([
    review(),
    whole
      ? extra('fix', { items: items.map(({ id, text, context, current }) => ({ id, text, context, current })), spelling })
      : [],
    roles.length ? extra('lead', { roles, job: request.job }) : [],
    lists && proof.length
      ? extra('skills', { lists, items: proof.map(({ id, text }) => ({ id, text })), job: request.job })
      : [],
  ]);
  const skills = cleanSkills(skilled, lists ?? [], proof, request.job).filter((s) => whole || s.action === 'add');
  return {
    items: suggestions,
    fixes: cleanFixes(fixed, items, suggestions),
    leads: cleanLeads(led, items),
    ...(request.skills && { skills }),
  };
}
