/** Client for the tailor-resume edge function. */
import { trackTailorCompleted, trackTailorRequested } from '../lib/analytics';
import type { Answers, Place, Written } from '../utils/resumeWizard';
import { allSkills, baseRequest, isFilled, placeRequest, yearsWorked } from '../utils/resumeWizard';
import { sendable, type TailorItem } from '../utils/tailorResume';
import { getTurnstileToken } from '../utils/turnstile';

const CODES = ['invalid', 'auth', 'bot_check', 'limit_user', 'limit_ip', 'busy', 'failed'] as const;
export type TailorErrorCode = (typeof CODES)[number];

export class TailorError extends Error {
  code: TailorErrorCode;
  constructor(code: TailorErrorCode, message: string) {
    super(message);
    this.name = 'TailorError';
    this.code = code;
  }
}

/**
 * `role` groups the lines of one job and `current` says they still do it. `answer` is what the
 * person said when asked about a line; `term` is the job's wording for it.
 */
export type ReviewItem = TailorItem & { current?: boolean; role?: string; answer?: string; term?: string };

/** The English the person wants. Left out, the AI follows what most of the resume uses. */
export type Spelling = 'UK' | 'US';

/** A line with no suggestion is a strong one. */
export interface Suggestion {
  id: string;
  verdict: 'rewrite' | 'ask';
  why: string;
  question: string | null;
  /** Always set for a rewrite; for an ask, a tighter line or null. */
  text: string | null;
}

const FIX_KINDS = ['typo', 'tense', 'person', 'spelling', 'name'] as const;

/** A corrected slip, holding the whole line. */
export interface Fix {
  id: string;
  kind: (typeof FIX_KINDS)[number];
  text: string;
}

export interface Lead {
  /** Id of the line to move to the top of its job. */
  line: string;
  why: string;
}

/** One skill list on the resume. */
export interface SkillList {
  id: string;
  name: string;
  skills: string[];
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

export interface Review {
  items: Suggestion[];
  fixes: Fix[];
  leads: Lead[];
  skills: SkillChange[];
}

export interface Requirement {
  term: string;
  must: boolean;
  status: 'shown' | 'partly' | 'missing';
  /** Id of the item that best shows it. */
  line: string | null;
  question: string | null;
  /** Where proof of it belongs. */
  place?: 'skills' | 'summary' | 'job';
}

interface Session {
  accessToken: string;
  /** Runs if the bot check asks the person for a click. */
  onChallenge?: () => void;
}

const filled = (value: unknown) => typeof value === 'string' && !!value.trim();

export type TailorTask = 'review' | 'refine' | 'job' | 'places' | 'details' | 'talents' | 'write';

/** Resolves with the usable entries of each list named in `usable`. Rejects with a `TailorError`. */
async function post<T>(
  body: { task: TailorTask } & Record<string, unknown>,
  usable: { [K in keyof T]: T[K] extends (infer E)[] ? (entry: E) => boolean : never },
  { accessToken, onChallenge }: Session
): Promise<T> {
  const { task } = body;
  const sent = (body.items ?? body.places) as unknown[] | undefined;
  const turnstileToken = await getTurnstileToken(onChallenge);
  trackTailorRequested({ task, items: sent?.length ?? 0 });

  const started = Date.now();
  let status = 0;
  let data: Record<string, unknown> | null = null;
  try {
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/tailor-resume`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, turnstile_token: turnstileToken }),
    });
    status = response.status;
    data = await response.json();
  } catch {
    // Offline, or a gateway page instead of JSON: handled as a failure below.
  }

  const fields = Object.entries(usable) as [string, (entry: unknown) => boolean][];
  if (data?.success === true && fields.every(([name]) => Array.isArray(data?.[name]))) {
    const lists = fields.map(([name, keep]) => [name, (data?.[name] as unknown[]).filter(keep)] as const);
    const results = lists.reduce((total, [, list]) => total + list.length, 0);
    trackTailorCompleted({ task, results, success: true, duration_ms: Date.now() - started });
    return Object.fromEntries(lists) as T;
  }

  const code = CODES.find((c) => c === data?.code) ?? (status === 401 ? 'auth' : 'failed');
  trackTailorCompleted({ task, results: 0, success: false, code, duration_ms: Date.now() - started });
  throw new TailorError(
    code,
    typeof data?.error === 'string' ? data.error : 'Could not get suggestions. Please try again.'
  );
}

const isSuggestion = (sent: Set<string>) => (s: Suggestion) =>
  sent.has(s?.id) && ((s.verdict === 'rewrite' && filled(s.text)) || (s.verdict === 'ask' && filled(s.question)));

/** Tries to improve one line, strong or not. Null when there is nothing better to offer. */
export async function requestRefine({
  item,
  samples,
  spelling,
  ...session
}: Session & { item: ReviewItem; samples?: string[]; spelling?: Spelling }): Promise<Suggestion | null> {
  const { items } = await post<{ items: Suggestion[] }>(
    {
      task: 'refine',
      samples: samples?.slice(0, 3).map((sample) => sample.slice(0, 600)),
      spelling,
      items: [{ ...item, role: item.role?.slice(0, 120) }],
    },
    { items: isSuggestion(new Set([item.id])) },
    session
  );
  return items[0] ?? null;
}

/**
 * Rewrites and questions for the weak lines, small fixes and the best first line of each job
 * (each may be none). With an answer on any item, only the rewrites come back.
 */
export function requestReview({
  items,
  job,
  samples,
  spelling,
  skills = [],
  ...session
}: Session & { items: ReviewItem[]; job?: string; samples?: string[]; spelling?: Spelling; skills?: SkillList[] }): Promise<Review> {
  const sent = new Set(items.map((item) => item.id));
  const lists = new Set(skills.map((list) => list.id));
  return post<Review>(
    {
      task: 'review',
      job: job?.trim().slice(0, 8000) || undefined,
      samples: samples?.slice(0, 3).map((sample) => sample.slice(0, 600)),
      spelling,
      skills,
      items: items.map((item) => ({
        ...item,
        role: item.role?.slice(0, 120),
        answer: item.answer?.slice(0, 300),
        term: item.term?.slice(0, 60),
      })),
    },
    {
      items: isSuggestion(sent),
      fixes: (f) => sent.has(f?.id) && FIX_KINDS.includes(f.kind) && filled(f.text),
      leads: (l) => sent.has(l?.line) && typeof l.why === 'string',
      skills: (s) =>
        lists.has(s?.list) && filled(s.name) &&
        ((s.action === 'add' && sent.has(s.line ?? '')) || (s.action === 'remove' && (filled(s.same) || filled(s.why)))),
    },
    session
  );
}

/** What the job asks for, and whether `items` show it. */
export async function requestJobMatch({
  job,
  items,
  ...session
}: Session & { job: string; items: TailorItem[] }): Promise<Requirement[]> {
  const { requirements } = await post<{ requirements: Requirement[] }>(
    { task: 'job', job: job.trim().slice(0, 8000), items },
    { requirements: (r) => filled(r?.term) && ['shown', 'partly', 'missing'].includes(r.status) },
    session
  );
  return requirements;
}

/** Somewhere they may have picked up experience. */
export interface PlaceIdea {
  label: string;
  title: string;
  kind: Place['kind'];
}

/** What people commonly did in one place, to tap. */
export interface Details {
  id: string;
  prompt: string;
  tasks: string[];
  tools: string[];
  asks: { question: string; options: string[] }[];
  /** A question about what got better because of them. Paid jobs only. */
  win: string | null;
}

/** Up to ten places to tap. `seen` are ideas they were already shown. */
export async function requestPlaces(answers: Answers, seen: string[], session: Session): Promise<PlaceIdea[]> {
  const jobs = answers.places.filter((p) => p.kind === 'job').map(placeRequest).map(({ title, dates }) => ({ title, dates }));
  const { places } = await post<{ places: PlaceIdea[] }>(
    { task: 'places', ...baseRequest(answers), jobs, seen: seen.slice(-40) },
    { places: (p) => filled(p?.label) && filled(p.title) },
    session
  );
  return places;
}

/** Things to tap for each place. One that failed is left out. */
export async function requestDetails(answers: Answers, places: Place[], session: Session): Promise<Details[]> {
  const { details } = await post<{ details: Details[] }>(
    { task: 'details', ...baseRequest(answers), places: places.map(placeRequest) },
    { details: (d) => filled(d?.id) && [d.tasks, d.tools, d.asks].every(Array.isArray) },
    session
  );
  return details;
}

/** Skills to tap, and what people may count on them for. */
export async function requestTalents(answers: Answers, session: Session): Promise<{ skills: string[]; strengths: string[] }> {
  return post<{ skills: string[]; strengths: string[] }>(
    { task: 'talents', ...baseRequest(answers), places: answers.places.map(placeRequest), have: allSkills(answers).filter(sendable) },
    { skills: filled, strengths: filled },
    session
  );
}

export async function requestResume(answers: Answers, session: Session): Promise<Written> {
  const { summary, places, skills } = await post<{ summary: string[]; places: Written['places']; skills: string[] }>(
    {
      task: 'write',
      ...baseRequest(answers),
      places: answers.places.filter(isFilled).map(placeRequest),
      skills: allSkills(answers).filter(sendable),
      strengths: answers.strengths,
      years: yearsWorked(answers),
    },
    { summary: filled, places: (p) => filled(p?.id) && Array.isArray(p.lines) && p.lines.every(filled), skills: filled },
    session
  );
  return { summary: summary[0] ?? '', places, skills };
}
