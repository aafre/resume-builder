/**
 * Resume wizard: ideas to tap for someone with nothing to import, then a resume from what they
 * tapped or typed. Request parsing and reply checks. No Deno or npm imports, so vitest can import it.
 */
import { isText, trimmed, usable, words, type Ask } from './tailor.ts';

const KINDS = ['job', 'project', 'activity'] as const;
type Kind = (typeof KINDS)[number];

/** Every call to the AI gets these. */
interface Base {
  goal: string;
  education: { level?: string; course?: string; finished?: string };
  spelling: 'UK' | 'US';
}

/** One job, project or group, holding only what the person tapped or typed. */
interface Done {
  id: string;
  title: string;
  kind: Kind;
  dates?: string;
  tasks: string[];
  tools: string[];
  /** Answers about size or time, each with its question */
  facts: string[];
  about?: string;
  win?: string;
}

export type WizardRequest = Base & { turnstile_token: string | null } & (
  /** `jobs` are typed past jobs; `seen` are ideas already offered. */
  | { task: 'places'; jobs: { title: string; dates?: string }[]; seen: string[] }
  | { task: 'details'; places: Done[] }
  | { task: 'talents'; places: Done[]; have: string[] }
  /** `years` is how long they have worked in all, when that is worth saying. */
  | { task: 'write'; places: Done[]; skills: string[]; strengths: string[]; years?: number }
);

export interface PlaceIdea {
  label: string;
  title: string;
  kind: Kind;
}

export interface Details {
  id: string;
  prompt: string;
  tasks: string[];
  tools: string[];
  asks: { question: string; options: string[] }[];
  win: string | null;
}

const MAX_PLACES = 6;

/** Undefined when blank, null when it is not text or too long. */
const optional = (value: unknown, max: number) =>
  value === undefined || value === null ? undefined : isText(value, max) ? value.trim() || undefined : null;

/** The trimmed strings, or null when it is not a list of them within the caps. */
function strings(value: unknown, most: number, max: number): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > most || !value.every((v) => isText(v, max))) return null;
  return value.map((v) => v.trim()).filter(Boolean);
}

function parseDone(value: unknown): Done | null {
  const { id, title, kind, ...rest } = (value ?? {}) as Record<string, unknown>;
  if (!isText(id, 40) || !id || !isText(title, 80) || !title.trim() || !KINDS.includes(kind as Kind)) return null;
  const dates = optional(rest.dates, 40);
  const about = optional(rest.about, 300);
  const win = optional(rest.win, 300);
  const tasks = strings(rest.tasks, 20, 200);
  const tools = strings(rest.tools, 20, 60);
  const facts = strings(rest.facts, 4, 240);
  if (dates === null || about === null || win === null || !tasks || !tools || !facts) return null;
  return { id, title: title.trim(), kind: kind as Kind, dates, tasks, tools, facts, about, win };
}

/** The request with only the known fields, or null if it is not the wizard's or is out of bounds. */
export function parseWizard(body: string): WizardRequest | null {
  let data: any;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  const { task, goal, education, spelling, turnstile_token = null } = data ?? {};
  if (!isText(goal, 120) || !goal.trim() || (spelling !== 'UK' && spelling !== 'US')) return null;
  if (turnstile_token !== null && typeof turnstile_token !== 'string') return null;
  const level = optional(education?.level, 60);
  const course = optional(education?.course, 160);
  const finished = optional(education?.finished, 40);
  if (level === null || course === null || finished === null) return null;
  const base = { goal: goal.trim(), education: { level, course, finished }, spelling, turnstile_token } as const;

  if (task === 'places') {
    const seen = strings(data.seen, 40, 80);
    const { jobs = [] } = data;
    if (!seen || !Array.isArray(jobs) || jobs.length > MAX_PLACES) return null;
    const clean: { title: string; dates?: string }[] = [];
    for (const job of jobs) {
      const title = optional(job?.title, 80);
      const dates = optional(job?.dates, 40);
      if (!title || dates === null) return null;
      clean.push({ title, dates });
    }
    return { task, ...base, jobs: clean, seen };
  }

  if (!Array.isArray(data?.places) || data.places.length > MAX_PLACES) return null;
  const places = data.places.map(parseDone) as (Done | null)[];
  if (!places.every((p): p is Done => !!p) || new Set(places.map((p) => p.id)).size !== places.length) return null;

  if (task === 'details') return places.length ? { task, ...base, places } : null;
  if (task === 'talents') {
    const have = strings(data.have, 80, 60);
    return have && { task, ...base, places, have };
  }
  if (task === 'write') {
    const { years } = data;
    const skills = strings(data.skills, 80, 60);
    const strengths = strings(data.strengths, 3, 60);
    if (!skills || !strengths || (years !== undefined && !(Number.isInteger(years) && years > 0 && years < 70))) return null;
    return { task, ...base, places, skills, strengths, ...(years && { years }) };
  }
  return null;
}

const keyOf = (text: string) => words(text).map((w) => w.key).join(' ');

/** Short texts, once each, leaving out what is too long and anything already in `not`. */
function pick(raw: unknown, most: number, max: number, not: string[] = []): string[] {
  const seen = new Set(not.map(keyOf));
  const kept: string[] = [];
  for (const entry of Array.isArray(raw) ? raw : []) {
    const text = trimmed(entry);
    if (!text || text.length > max || seen.has(keyOf(text)) || kept.length === most) continue;
    seen.add(keyOf(text));
    kept.push(text);
  }
  return kept;
}

export function cleanPlaces(raw: unknown, not: string[]): PlaceIdea[] {
  const list = (Array.isArray(raw) ? raw : []).filter(
    (p) => trimmed(p?.title) && p.title.length <= 60 && KINDS.includes(p?.kind)
  );
  const labels = pick(list.map((p) => p.label), 10, 40, not);
  return labels.map((label) => {
    const { title, kind } = list.find((p) => trimmed(p.label) === label);
    return { label, title: title.trim(), kind };
  });
}

/** A figure in a task would be one the person never gave. The options are theirs to pick, so those keep them. */
export function cleanDetails(id: string, raw: any): Details {
  const asks = (Array.isArray(raw?.asks) ? raw.asks : []).flatMap((ask: any) => {
    const question = trimmed(ask?.question);
    const options = pick(ask?.options, 4, 60);
    return question && question.length <= 160 && options.length > 1 ? [{ question, options }] : [];
  });
  const short = (value: unknown) => trimmed(value)?.slice(0, 200) ?? null;
  return {
    id,
    prompt: short(raw?.prompt) ?? '',
    tasks: pick(raw?.tasks, 12, 90).filter((task) => !/\p{Nd}/u.test(task)),
    tools: pick(raw?.tools, 8, 40),
    asks: asks.slice(0, 2),
    win: short(raw?.win),
  };
}

// A resume never says what was left blank, which the model once did when it had little to go on
const TELLS_GAPS = /\b(?:no|not|none|without)\b.*\b(?:provided|given|listed|supplied|mentioned|specified|stated)\b/i;

/** The model's resume, keeping only what says no more than the person did. Skills it left out go back in. */
export function cleanResume(raw: any, request: Extract<WizardRequest, { task: 'write' }>) {
  const { goal, education, places, skills, strengths, years } = request;
  const own = (p: Done) => [p.title, p.dates, p.about, p.win, ...p.tasks, ...p.tools, ...p.facts].filter(Boolean).join('\n');
  // Text is empty so that what they said counts as an answer
  const says = (answer: string, line: string, context?: string) => usable(line, { id: '', text: '', answer, context });

  const everything = [...Object.values(education), ...places.map(own), ...skills, ...strengths, years && `${years} years`].filter(Boolean).join('\n');
  // One bad sentence must not cost the other two
  const summary = (trimmed(raw?.summary) ?? '')
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => sentence && !TELLS_GAPS.test(sentence) && says(everything, sentence, goal))
    .join(' ')
    .replace(/[\p{L}\p{N}]$/u, '$&.');

  const written = new Map<unknown, unknown>((Array.isArray(raw?.places) ? raw.places : []).map((p: any) => [p?.id, p?.lines]));
  const lines = places.map((p) => ({ id: p.id, lines: pick(written.get(p.id), 5, 400).filter((line) => says(own(p), line)) }));

  const known = new Set(words(skills.join('\n')).map((w) => w.key));
  const ordered = pick(raw?.skills, 80, 60).filter((skill) => words(skill).every((w) => known.has(w.key)));
  // "Power BI" is already there in "Microsoft Power BI"
  const missing = skills.filter((skill) => !ordered.some((o) => ` ${keyOf(o)} `.includes(` ${keyOf(skill)} `)));
  return {
    summary,
    places: lines.filter((p) => p.lines.length),
    skills: [...ordered, ...pick(missing, 80, 60)],
  };
}

/** The reply to a wizard request. `today` is a date in words. */
export async function runWizard(request: WizardRequest, ask: Ask, today: string) {
  const { goal, education, spelling } = request;
  const base = { goal, education, today, spelling };
  // These prompts reply with an object, which arrives as the only entry
  const send = async (prompt: Parameters<Ask>[0], data: object) => (await ask(prompt, { ...base, ...data }))[0] as any;

  if (request.task === 'places') {
    const { jobs, seen } = request;
    const reply = await send('places', { ...(jobs.length && { jobs }), ...(seen.length && { seen }) });
    return { places: cleanPlaces(reply?.places, [...seen, ...jobs.map((j) => j.title)]) };
  }

  if (request.task === 'details') {
    const settled = await Promise.allSettled(
      request.places.map(async ({ id, title, kind, dates, about }) =>
        cleanDetails(id, await send('place', { place: { title, kind, years: dates, own: about } }))
      )
    );
    const details = settled.flatMap((s) => (s.status === 'fulfilled' && s.value.tasks.length ? [s.value] : []));
    const failed = settled.find((s) => s.status === 'rejected');
    // One place without ideas can be tried again; none at all is a failure
    if (!details.length) throw failed?.reason ?? new Error('No details');
    return { details };
  }

  if (request.task === 'talents') {
    const { places, have } = request;
    const reply = await send('talents', { places: places.map(({ title, tasks, tools }) => ({ title, tasks, tools })), have });
    return { skills: pick(reply?.skills, 18, 40, have), strengths: pick(reply?.strengths, 8, 60) };
  }

  const { places, skills, strengths, years } = request;
  const reply = await send('write', { places, skills, ...(strengths.length && { strengths }), years });
  const { summary, ...rest } = cleanResume(reply, request);
  return { summary: summary ? [summary] : [], ...rest };
}
