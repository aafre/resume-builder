import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { trackTailorApplied } from '../lib/analytics';
import { requestJobMatch, requestReview, TailorError, type Fix, type Requirement } from '../services/tailor';
import type { Section } from '../types';
import { addLine, endLikeOthers, evenStops, lineKey, moveLine, placeInRole, reviewItems } from '../utils/resumeReview';
import { applyEdits, collectItems } from '../utils/tailorResume';
import { readWords } from '../utils/wordMorph';

export type Note =
  | { kind: 'rewrite'; why: string; text: string }
  /** `text` is a tighter line that needs no answer, when there is one. */
  | { kind: 'ask'; why: string; question: string; text: string | null }
  | { kind: 'kept'; before: string };

/** A corrected line. `kinds` say why; 'stop' is a final full stop evened out here. */
export type LineFix = { text: string; kinds: (Fix['kind'] | 'stop')[] };

type Phase = 'idle' | 'reading' | 'ready';
type Snapshot = { words: ReturnType<typeof readWords>; delay: number };
type SectionsUpdate = Dispatch<SetStateAction<Section[]>>;

function useCoachState(sections: Section[], setSections: SectionsUpdate) {
  const { session } = useAuth();
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('');
  const [run, setRun] = useState(0);
  const [notes, setNotes] = useState<ReadonlyMap<string, Note>>(new Map());
  const [leads, setLeads] = useState<ReadonlyMap<string, string>>(new Map());
  const [fixes, setFixes] = useState<ReadonlyMap<string, LineFix>>(new Map());
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  const [job, setJob] = useState('');
  const [requirements, setRequirements] = useState<(Requirement & { lineText: string | null })[] | null>(null);
  const lines = useRef(new Map<string, HTMLElement>());
  const snapshots = useRef(new Map<string, Snapshot>());

  const token = useCallback(() => {
    if (!session) throw new Error('Still getting ready. Try again in a moment.');
    return session.access_token;
  }, [session]);
  const explain = (error: unknown) =>
    error instanceof TailorError || error instanceof Error ? error.message : 'Something went wrong. Please try again.';
  const onChallenge = () => setMessage('Quick check: tick the box at the bottom of the screen.');

  /** Swaps whole lines, remembering where each word stood so it can travel. */
  const swap = useCallback(
    (changes: ReadonlyMap<string, string>) => {
      for (const [before, after] of changes) {
        const line = lines.current.get(before);
        if (!line) continue;
        const { top } = line.getBoundingClientRect();
        // The wave runs down the screen; lines out of sight just change.
        if (top > -80 && top < innerHeight) {
          const delay = changes.size > 1 ? Math.max(0, top) * 0.6 : 0;
          snapshots.current.set(lineKey(after), { words: readWords(line), delay });
        }
      }
      setSections((current) =>
        applyEdits(
          current,
          collectItems(current).flatMap(({ id, text }) => {
            const next = changes.get(lineKey(text));
            return next === undefined ? [] : [{ id, text: next }];
          })
        )
      );
    },
    [setSections]
  );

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
      .filter(({ role, text }) => role && read.has(lineKey(text)) && !notes.has(lineKey(text)))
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
    const note = notes.get(key);
    if (!note || note.kind === 'kept' || !note.text) return;
    const better = note.text;
    swap(new Map([[key, better]]));
    setNotes((current) => {
      const next = new Map(current);
      next.delete(key);
      return next.set(lineKey(better), { kind: 'kept', before: line });
    });
    setRead((current) => new Set(current).add(lineKey(better)));
    // A lead or a fix belongs to the old wording
    setLeads((current) => {
      const why = current.get(key);
      const next = new Map(current);
      next.delete(key);
      return why ? next.set(lineKey(better), why) : next;
    });
    setFixes((current) => new Map([...current].filter(([before]) => before !== key)));
    trackTailorApplied({ kind: 'rewrite', count: 1 });
  };

  const undo = (line: string) => {
    const note = notes.get(lineKey(line));
    if (note?.kind !== 'kept') return;
    swap(new Map([[lineKey(line), note.before]]));
    setNote(lineKey(line), null);
  };

  /** Fixes for lines that still read as they did. */
  const present = useMemo(() => new Set(collectItems(sections).map(({ text }) => lineKey(text))), [sections]);
  const liveFixes = useMemo(() => new Map([...fixes].filter(([before]) => present.has(before))), [fixes, present]);

  /** Applies the small fixes for these lines, or for every line. Returns the way back. */
  const fix = (keys: Iterable<string> = liveFixes.keys()) => {
    const chosen = new Map([...keys].flatMap((key) => (liveFixes.has(key) ? [[key, liveFixes.get(key)!] as const] : [])));
    const changes = new Map([...chosen].map(([key, { text }]) => [key, text]));
    // Suggestions follow the line to its corrected text
    const rekey = <T,>(map: ReadonlyMap<string, T>, pairs: ReadonlyMap<string, string>) =>
      new Map([...map].map(([key, value]): [string, T] => [lineKey(pairs.get(key) ?? key), value]));
    // The keys have their spacing flattened, so undo needs the lines as they were typed
    const typed = new Map(collectItems(sections).map(({ text }) => [lineKey(text), text]));
    const back = new Map([...changes].map(([before, after]) => [lineKey(after), typed.get(before) ?? before]));
    const move = (pairs: ReadonlyMap<string, string>) => {
      swap(pairs);
      setNotes((current) => rekey(current, pairs));
      setLeads((current) => rekey(current, pairs));
      setRead((current) => new Set([...current].map((key) => lineKey(pairs.get(key) ?? key))));
    };
    move(changes);
    setFixes((current) => new Map([...current].filter(([key]) => !chosen.has(key))));
    trackTailorApplied({ kind: 'fix', count: changes.size });
    return () => {
      move(back);
      setFixes((current) => new Map([...current, ...chosen]));
    };
  };

  const lead = (line: string) => {
    const place = placeInRole(sections, line);
    setSections((current) => moveLine(current, line, 0));
    setLeads((current) => new Map([...current].filter(([key]) => key !== lineKey(line))));
    trackTailorApplied({ kind: 'lead', count: 1 });
    return () => setSections((current) => moveLine(current, line, place));
  };

  const add = (role: string, line: string) => {
    setSections((current) => addLine(current, role, line));
    setRead((current) => new Set(current).add(lineKey(line)));
    trackTailorApplied({ kind: 'gap', count: 1 });
  };

  const open = useMemo(
    () => [...present].filter((key) => leads.has(key) || (notes.has(key) && notes.get(key)!.kind !== 'kept')),
    [present, notes, leads]
  );
  const strong = useMemo(
    () => [...present].filter((key) => read.has(key) && (!notes.has(key) || notes.get(key)!.kind === 'kept')).length,
    [present, read, notes]
  );

  const goTo = (line: string) => {
    const el = lines.current.get(lineKey(line));
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    (el.querySelector<HTMLElement>('[data-coach-first]') ?? el.querySelector<HTMLElement>('.ProseMirror'))?.focus({ preventScroll: true });
  };

  return {
    phase, message, run, notes, leads, fixes: liveFixes, read, job, setJob, requirements, open, strong,
    review, write, answer, keep, undo, fix, lead, add, goTo,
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

export function ResumeCoachProvider({ sections, setSections, children }: {
  sections: Section[];
  setSections: SectionsUpdate;
  children: ReactNode;
}) {
  return <CoachContext.Provider value={useCoachState(sections, setSections)}>{children}</CoachContext.Provider>;
}

/** Null outside the editor, where lines are plain. */
export const useResumeCoach = () => useContext(CoachContext);
