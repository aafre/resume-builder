import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import { trackTailorApplied } from '../lib/analytics';
import { requestJobMatch, requestReview, TailorError, type Fix, type Requirement } from '../services/tailor';
import type { Section } from '../types';
import {
  applyChange, describeChange, endLikeOthers, evenStops, lineKey, placeInRole, REVIEW_KEY, reviewItems,
  type Change, type History,
} from '../utils/resumeReview';
import { collectItems } from '../utils/tailorResume';
import { readWords } from '../utils/wordMorph';

export type Note =
  | { kind: 'rewrite'; why: string; text: string }
  /** `text` is a tighter line that needs no answer, when there is one. */
  | { kind: 'ask'; why: string; question: string; text: string | null };

/** A corrected line. `kinds` say why; 'stop' is a final full stop evened out here. */
export type LineFix = { text: string; kinds: (Fix['kind'] | 'stop')[] };

type Phase = 'idle' | 'reading' | 'ready';
type Snapshot = { words: ReturnType<typeof readWords>; delay: number };
type SectionsUpdate = Dispatch<SetStateAction<Section[]>>;
type Wanted = Requirement & { lineText: string | null };

/** What outlives a refresh, per resume and per tab. */
interface Saved {
  v: 1;
  notes: [string, Note][];
  leads: [string, string][];
  fixes: [string, LineFix][];
  read: string[];
  job: string;
  requirements: Wanted[] | null;
  history: History;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- parsed storage, checked field by field */
const isText = (v: unknown): v is string => typeof v === 'string';
const mayBeText = (v: unknown) => v == null || isText(v);
const isList = (v: unknown, ok: (entry: any) => unknown) => Array.isArray(v) && v.every(ok);
const isPairs = (v: unknown, ok: (value: any) => unknown) =>
  isList(v, (pair) => Array.isArray(pair) && isText(pair[0]) && ok(pair[1]));

const isChange = (c: any) => {
  if (c?.kind === 'move') return isText(c.line) && Number.isInteger(c.from);
  if (c?.kind === 'add') return [c.role, c.line, c.term].every(isText);
  return (
    (c?.kind === 'rewrite' || c?.kind === 'fix') &&
    isList(c.lines, (l) => [l?.id, l?.before, l?.after].every(isText))
  );
};

const isSaved = (s: any): s is Saved =>
  s?.v === 1 &&
  isPairs(s.notes, (n) =>
    mayBeText(n?.why) &&
    ((n?.kind === 'rewrite' && isText(n.text)) || (n?.kind === 'ask' && isText(n.question) && mayBeText(n.text)))
  ) &&
  isPairs(s.leads, isText) &&
  isPairs(s.fixes, (f) => isText(f?.text) && isList(f.kinds, isText)) &&
  isList(s.read, isText) &&
  isText(s.job) &&
  (s.requirements === null ||
    isList(s.requirements, (r) =>
      isText(r?.term) && ['shown', 'partly', 'missing'].includes(r.status) && mayBeText(r.question) && mayBeText(r.lineText)
    )) &&
  isList(s.history?.done, isChange) &&
  isList(s.history?.undone, isChange);
/* eslint-enable @typescript-eslint/no-explicit-any */

function loadReview(resumeId: string | undefined): Saved | null {
  if (!resumeId) return null;
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(REVIEW_KEY + resumeId) ?? 'null');
    return isSaved(saved) ? saved : null;
  } catch {
    return null; // storage blocked, or not ours
  }
}

function useCoachState(sections: Section[], setSections: SectionsUpdate, resumeId?: string) {
  const { session } = useAuth();
  const [saved] = useState(() => loadReview(resumeId));
  const [phase, setPhase] = useState<Phase>(saved ? 'ready' : 'idle');
  const [message, setMessage] = useState('');
  const [run, setRun] = useState(saved ? 1 : 0);
  const [notes, setNotes] = useState<ReadonlyMap<string, Note>>(() => new Map(saved?.notes));
  const [allLeads, setLeads] = useState<ReadonlyMap<string, string>>(() => new Map(saved?.leads));
  const [fixes, setFixes] = useState<ReadonlyMap<string, LineFix>>(() => new Map(saved?.fixes));
  const [read, setRead] = useState<ReadonlySet<string>>(() => new Set(saved?.read));
  const [job, setJob] = useState(saved?.job ?? '');
  const [requirements, setRequirements] = useState<Wanted[] | null>(saved?.requirements ?? null);
  const [history, setHistory] = useState<History>(saved?.history ?? { done: [], undone: [] });
  /** The last undo or redo, for screen readers. `n` makes a repeat count as news. */
  const [said, setSaid] = useState({ text: '', n: 0 });
  const lines = useRef(new Map<string, HTMLElement>());
  const snapshots = useRef(new Map<string, Snapshot>());
  // Toast buttons outlive the render that made them, so undo reads from here
  const latest = useRef({ sections, history });
  useLayoutEffect(() => {
    latest.current = { sections, history };
  });

  useEffect(() => {
    if (!resumeId || !run) return;
    const review: Saved = {
      v: 1, notes: [...notes], leads: [...allLeads], fixes: [...fixes], read: [...read], job, requirements, history,
    };
    try {
      sessionStorage.setItem(REVIEW_KEY + resumeId, JSON.stringify(review));
    } catch {
      // storage full or blocked: the review lasts until the page closes
    }
  }, [resumeId, run, notes, allLeads, fixes, read, job, requirements, history]);

  const token = useCallback(() => {
    if (!session) throw new Error('Still getting ready. Try again in a moment.');
    return session.access_token;
  }, [session]);
  const explain = (error: unknown) =>
    error instanceof TailorError || error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  const onChallenge = () => setMessage('Quick check: tick the box at the bottom of the screen.');

  /** Remembers where each word stood, so it can travel once the text changes. */
  const show = (change: Change, back: boolean, scroll: boolean) => {
    let pairs: [from: string, to: string][] = [];
    if (change.kind === 'move' || (change.kind === 'add' && back)) pairs = [[change.line, change.line]];
    else if (change.kind !== 'add') {
      pairs = change.lines.map(({ before, after }) => (back ? [after, before] : [before, after]));
    }
    const found = pairs.flatMap(([from, to]) => {
      const el = lines.current.get(lineKey(from));
      return el ? [{ el, from: lineKey(from), to: lineKey(to) }] : [];
    });
    const inSight = (el: HTMLElement) => {
      const { top } = el.getBoundingClientRect();
      return top > -80 && top < innerHeight;
    };
    if (scroll && found.length && !found.some(({ el }) => inSight(el))) {
      found[0].el.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    for (const { el, from, to } of found) {
      // The wave runs down the screen; lines out of sight just change.
      if (from === to || !inSight(el)) continue;
      const delay = pairs.length > 1 ? Math.max(0, el.getBoundingClientRect().top) * 0.6 : 0;
      snapshots.current.set(to, { words: readWords(el), delay });
    }
  };

  /** Suggestions stay under the old wording, for undo. These follow the line to the new one. */
  const carry = (change: Change) => {
    if (change.kind === 'move') return;
    const added = change.kind === 'add' ? [change.line] : change.lines.map(({ after }) => after);
    setRead((current) => new Set([...current, ...added.map(lineKey)]));
    if (change.kind === 'add') return;
    const copy = <T,>(map: ReadonlyMap<string, T>) => {
      const next = new Map(map);
      for (const { before, after } of change.lines) {
        const value = map.get(lineKey(before));
        if (value !== undefined) next.set(lineKey(after), value);
      }
      return next;
    };
    setLeads(copy);
    if (change.kind === 'fix') setNotes(copy);
  };

  const perform = (change: Change, back: boolean, scroll: boolean): Change | null => {
    const result = applyChange(latest.current.sections, change, back);
    if (!result) return null;
    show(result.change, back, scroll);
    setSections((current) => applyChange(current, change, back)?.sections ?? current);
    if (!back) carry(result.change);
    latest.current.sections = result.sections;
    return result.change;
  };

  const record = (next: History) => {
    latest.current.history = next;
    setHistory(next);
  };

  /** A new change. It ends whatever could have been redone. */
  const commit = (change: Change) => {
    const made = perform(change, false, false);
    if (made) record({ done: [...latest.current.history.done, made], undone: [] });
    return made;
  };

  /** Undo (`back`) or redo: the latest one, or for undo the change given. */
  const step = (back: boolean, target?: Change) => {
    const { done, undone } = latest.current.history;
    const from = back ? done : undone;
    const change = target ?? from[from.length - 1];
    const at = from.lastIndexOf(change);
    if (at < 0) return;
    const made = perform(change, back, true);
    const rest = from.filter((_, i) => i !== at);
    if (!made) {
      toast('That line has changed since, so it stays as it is.', { id: 'review-stale' });
      // Left on top it would block everything under it
      if (at === from.length - 1) record(back ? { done: rest, undone } : { done, undone: rest });
      return;
    }
    record(back ? { done: rest, undone: [...undone, made] } : { done: [...done, made], undone: rest });
    setSaid(({ n }) => ({ text: `${back ? 'Undone' : 'Redone'}: ${describeChange(made)}`, n: n + 1 }));
  };
  const undo = (change?: Change) => step(true, change);
  const redo = () => step(false);

  // Text fields keep their own undo, so these only act outside them
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      const back = key === 'z' && !event.shiftKey;
      const forward = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.shiftKey);
      if (!back && !forward) return;
      if (!latest.current.history[back ? 'done' : 'undone'].length) return;
      const field = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
      if ((event.target as Element).closest?.(field)) return;
      // The closed nav sheet stays in the page, marked data-open="false"
      if (document.querySelector('[role="dialog"]:not([data-open="false"]), [role="alertdialog"], dialog[open]')) return;
      event.preventDefault();
      step(back);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const setNote = (key: string, note: Note | null) =>
    setNotes((current) => {
      const next = new Map(current);
      if (note) next.set(key, note);
      else next.delete(key);
      return next;
    });

  const review = async (jobText = job) => {
    if (phase === 'reading') return;
    const items = reviewItems(sections);
    if (!items.length) return setMessage('Add a summary or a few bullet points first, then come back.');
    setMessage('');
    setPhase('reading');
    const posting = jobText.trim().length >= 50 ? jobText.trim().slice(0, 8000) : undefined;
    try {
      const accessToken = token();
      const [result, wanted] = await Promise.all([
        requestReview({ items, job: posting, accessToken, onChallenge }),
        posting ? requestJobMatch({ job: posting, items: collectItems(sections), accessToken, onChallenge }) : null,
      ]);
      const text = new Map(items.map((item) => [item.id, item.text]));
      const bullets = new Set(items.filter((item) => item.role).map((item) => item.id));
      const ended = (id: string, line: string) => (bullets.has(id) ? endLikeOthers(items, line) : line);
      setNotes(
        new Map(
          result.items.map(({ id, verdict, why, question, text: better }): [string, Note] => [
            lineKey(text.get(id)!),
            verdict === 'ask'
              ? { kind: 'ask', why, question: question!, text: better && ended(id, better) }
              : { kind: 'rewrite', why, text: ended(id, better!) },
          ])
        )
      );
      const slips = new Map(result.fixes.map((fix) => [lineKey(text.get(fix.id)!), fix]));
      const even = evenStops(items, new Map([...slips].map(([key, fix]) => [key, fix.text])));
      setFixes(
        new Map(
          [...even].map(([key, fixed]): [string, LineFix] => {
            const slip = slips.get(key);
            return [key, { text: fixed, kinds: [...(slip ? [slip.kind] : []), ...(slip?.text === fixed ? [] : ['stop' as const])] }];
          })
        )
      );
      setLeads(new Map(result.leads.map((lead) => [lineKey(text.get(lead.line)!), lead.why])));
      setRead(new Set(items.map((item) => lineKey(item.text))));
      setRequirements(wanted && wanted.map((r) => ({ ...r, lineText: (r.line && text.get(r.line)) || null })));
      setRun((n) => n + 1);
      setMessage('');
      setPhase('ready');
    } catch (error) {
      setMessage(explain(error));
      setPhase(run ? 'ready' : 'idle');
    }
  };

  /** Writes a line from what the person said. Rejects with a readable message. */
  const write = async (item: { text: string; context?: string; answer: string; term?: string }, bullet = true): Promise<string> => {
    const current = reviewItems(sections);
    const samples = current
      .filter(({ role, text }) => role && read.has(lineKey(text)) && !notes.has(lineKey(text)) && !kept.has(lineKey(text)))
      .slice(0, 3)
      .map(({ text }) => text);
    const { items } = await requestReview({ items: [{ id: '0', ...item }], samples, accessToken: token() });
    const text = items[0]?.text;
    if (!text) throw new Error('That answer did not give enough to write a line. Add a little more detail.');
    return bullet ? endLikeOthers(current, text) : text;
  };

  const answer = async (line: string, said: string) => {
    const item = reviewItems(sections).find(({ text }) => lineKey(text) === lineKey(line));
    if (!item) return;
    const text = await write({ text: item.text, context: item.context, answer: said }, !!item.role);
    setNote(lineKey(line), { kind: 'rewrite', why: 'Written from your answer', text });
  };

  const keep = (line: string) => {
    const key = lineKey(line);
    const better = notes.get(key)?.text;
    if (!better) return;
    const swaps = collectItems(latest.current.sections).flatMap(({ id, text }) =>
      lineKey(text) === key ? [{ id, before: text, after: better }] : []
    );
    if (!commit({ kind: 'rewrite', lines: swaps })) return;
    // Anything already filed under the new wording is out of date
    setNote(lineKey(better), null);
    setFixes((current) => new Map([...current].filter(([before]) => before !== lineKey(better))));
    trackTailorApplied({ kind: 'rewrite', count: 1 });
  };

  /** Lines that read as AI wrote them, each with the change that did it. */
  const kept = useMemo(
    () =>
      new Map(
        history.done.flatMap((change) =>
          change.kind === 'rewrite' ? change.lines.map(({ after }) => [lineKey(after), change] as const) : []
        )
      ),
    [history]
  );
  const typed = useMemo(() => new Map(collectItems(sections).map(({ text }) => [lineKey(text), text])), [sections]);
  /** Fixes for lines that still need them. */
  const liveFixes = useMemo(
    () => new Map([...fixes].filter(([before, { text }]) => typed.has(before) && typed.get(before) !== text)),
    [fixes, typed]
  );
  // A line already first in its job has nowhere to move
  const leads = useMemo(
    () => new Map([...allLeads].filter(([line]) => placeInRole(sections, line) > 0)),
    [allLeads, sections]
  );

  /** Applies the small fixes for these lines, or for every line. */
  const fix = (keys: Iterable<string> = liveFixes.keys()) => {
    const chosen = new Set(keys);
    const swaps = collectItems(latest.current.sections).flatMap(({ id, text }) => {
      const better = chosen.has(lineKey(text)) ? liveFixes.get(lineKey(text))?.text : undefined;
      return better === undefined || better === text ? [] : [{ id, before: text, after: better }];
    });
    const made = swaps.length ? commit({ kind: 'fix', lines: swaps }) : null;
    if (made) trackTailorApplied({ kind: 'fix', count: chosen.size });
    return made;
  };

  const lead = (line: string) => {
    const made = commit({ kind: 'move', line, from: placeInRole(latest.current.sections, line) });
    if (made) trackTailorApplied({ kind: 'lead', count: 1 });
    return made;
  };

  const add = (role: string, line: string, term: string) => {
    if (commit({ kind: 'add', role, line, term })) trackTailorApplied({ kind: 'gap', count: 1 });
  };

  const open = useMemo(() => [...typed.keys()].filter((key) => leads.has(key) || notes.has(key)), [typed, notes, leads]);
  const strong = useMemo(
    () => [...typed.keys()].filter((key) => read.has(key) && !notes.has(key)).length,
    [typed, read, notes]
  );

  const goTo = (line: string) => {
    const el = lines.current.get(lineKey(line));
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    (el.querySelector<HTMLElement>('[data-coach-first]') ?? el.querySelector<HTMLElement>('.ProseMirror'))?.focus({ preventScroll: true });
  };

  return {
    phase, message, run, notes, leads, fixes: liveFixes, read, job, setJob, requirements, open, strong,
    history, kept, said: said.text, saidCount: said.n,
    review, write, answer, keep, undo, redo, fix, lead, add, goTo,
    dismissFix: (key: string) => setFixes((current) => new Map([...current].filter(([line]) => line !== key))),
    dismiss: (line: string) => {
      setNote(lineKey(line), null);
      setLeads((current) => new Map([...current].filter(([key]) => key !== lineKey(line))));
    },
    register: useCallback((key: string, el: HTMLElement | null) => {
      if (el) lines.current.set(key, el);
      else lines.current.delete(key);
    }, []),
    takeSnapshot: useCallback((key: string) => {
      const snapshot = snapshots.current.get(key);
      snapshots.current.delete(key);
      return snapshot;
    }, []),
  };
}

export type ResumeCoach = ReturnType<typeof useCoachState>;

const CoachContext = createContext<ResumeCoach | null>(null);

/** Key it by `resumeId`, so one resume's review is never saved under another's. */
export function ResumeCoachProvider({ sections, setSections, resumeId, children }: {
  sections: Section[];
  setSections: SectionsUpdate;
  /** Without one, nothing is stored. */
  resumeId?: string;
  children: ReactNode;
}) {
  return <CoachContext.Provider value={useCoachState(sections, setSections, resumeId)}>{children}</CoachContext.Provider>;
}

/** Null outside the editor, where lines are plain. */
export const useResumeCoach = () => useContext(CoachContext);
