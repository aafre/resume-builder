import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import { trackTailorApplied } from '../lib/analytics';
import {
  requestJobMatch, requestRefine, requestReview, TailorError, type Fix, type Requirement, type SkillChange, type Spelling, type Suggestion,
} from '../services/tailor';
import type { Section } from '../types';
import {
  applyChange, describeChange, endLikeOthers, evenStops, lineKey, placeInRole, REVIEW_KEY, reviewItems,
  type Change, type History, type LineSwap,
} from '../utils/resumeReview';
import { collectEvidence, collectItems, collectSkills, findSkillList, sectionOf } from '../utils/tailorResume';
import { chromeHeight } from '../utils/chromeHeight';
import { readWords } from '../utils/wordMorph';

export type Note =
  | { kind: 'rewrite'; why: string; text: string }
  /** `text` is a tighter line that needs no answer, when there is one. */
  | { kind: 'ask'; why: string; question: string; text: string | null };

/** A corrected line. `kinds` say why; 'stop' is a final full stop evened out here. */
export type LineFix = { text: string; kinds: (Fix['kind'] | 'stop')[] };

/** A skill to add or remove. `section` is where the list was, `list` its name and `proof` the line that shows it. */
export type SkillTip = Pick<SkillChange, 'action' | 'list' | 'name' | 'same' | 'why'> & { section: string; proof: string | null };

type Phase = 'idle' | 'reading' | 'ready';
type Snapshot = { words: ReturnType<typeof readWords>; delay: number };
type SectionsUpdate = Dispatch<SetStateAction<Section[]>>;
/** What proves it best: a line, or a whole section such as the skills. */
type Wanted = Requirement & { lineText: string | null; section: { at: number; name: string } | null };
/** What an answer to a job's question came to: a line, and skills it names with the list for them. */
export interface Draft {
  line: string | null;
  skills: string[];
  list: { section: string; list: string } | null;
}

/** What outlives a refresh, per resume and per tab. */
interface Saved {
  v: 1;
  /** False when only single lines were rewritten. */
  reviewed: boolean;
  notes: [string, Note][];
  leads: [string, string][];
  fixes: [string, LineFix][];
  skills: SkillTip[];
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
  if (c?.kind === 'skill') return ['add', 'remove'].includes(c.action) && [c.section, c.list].every(isText) && isList(c.names, isText) && mayBeText(c.term);
  return (
    (c?.kind === 'rewrite' || c?.kind === 'fix') &&
    isList(c.lines, (l) => [l?.id, l?.before, l?.after].every(isText))
  );
};

const isSaved = (s: any): s is Saved =>
  s?.v === 1 &&
  typeof s.reviewed === 'boolean' &&
  isPairs(s.notes, (n) =>
    mayBeText(n?.why) &&
    ((n?.kind === 'rewrite' && isText(n.text)) || (n?.kind === 'ask' && isText(n.question) && mayBeText(n.text)))
  ) &&
  isPairs(s.leads, isText) &&
  isPairs(s.fixes, (f) => isText(f?.text) && isList(f.kinds, isText)) &&
  isList(s.skills, (k) => ['add', 'remove'].includes(k?.action) && [k.section, k.list, k.name, k.why].every(isText) && mayBeText(k.same) && mayBeText(k.proof)) &&
  isList(s.read, isText) &&
  isText(s.job) &&
  (s.requirements === null ||
    isList(s.requirements, (r) =>
      isText(r?.term) && ['shown', 'partly', 'missing'].includes(r.status) && mayBeText(r.question) && mayBeText(r.lineText) &&
      (r.section === null || (Number.isInteger(r.section?.at) && isText(r.section.name)))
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

const ASKED_KEY = `${REVIEW_KEY}job-asked`;
const SPELLING_KEY = 'efr-spelling';

function stored(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null; // storage blocked
  }
}

function store(storage: () => Storage, key: string, value: string) {
  try {
    storage().setItem(key, value);
  } catch {
    // storage full or blocked: it lasts until the page closes
  }
}

const loadSpelling = (): Spelling | undefined => {
  const value = stored(() => localStorage, SPELLING_KEY);
  return value === 'UK' || value === 'US' ? value : undefined;
};

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Rings what "See line" went to, long enough to be found after the scroll. It fades, and nothing moves. */
function pointOut(el: HTMLElement) {
  const ring = { boxShadow: '0 0 0 3px #007a48, 0 0 0 9px rgba(0, 212, 126, 0.35)', borderRadius: '0.5rem' };
  // jsdom has no animations
  el.animate?.([ring, { ...ring, offset: 0.75 }, { ...ring, boxShadow: '0 0 0 3px transparent, 0 0 0 9px transparent' }], 3200);
}

function useCoachState(sections: Section[], setSections: SectionsUpdate, resumeId?: string) {
  const { session } = useAuth();
  const [saved] = useState(() => loadReview(resumeId));
  const [phase, setPhase] = useState<Phase>(saved?.reviewed ? 'ready' : 'idle');
  const [message, setMessage] = useState('');
  const [run, setRun] = useState(saved?.reviewed ? 1 : 0);
  const [notes, setNotes] = useState<ReadonlyMap<string, Note>>(() => new Map(saved?.notes));
  const [allLeads, setLeads] = useState<ReadonlyMap<string, string>>(() => new Map(saved?.leads));
  const [fixes, setFixes] = useState<ReadonlyMap<string, LineFix>>(() => new Map(saved?.fixes));
  const [allSkills, setSkills] = useState<SkillTip[]>(saved?.skills ?? []);
  const [read, setRead] = useState<ReadonlySet<string>>(() => new Set(saved?.read));
  const [job, setJob] = useState(saved?.job ?? '');
  const [requirements, setRequirements] = useState<Wanted[] | null>(saved?.requirements ?? null);
  const [history, setHistory] = useState<History>(saved?.history ?? { done: [], undone: [] });
  const [spelling, setSpelling] = useState(loadSpelling);
  /** Whether they have been offered the job post step in this tab. */
  const [jobAsked, setJobAsked] = useState(() => stored(() => sessionStorage, ASKED_KEY) !== null);
  /** Single lines being rewritten now. */
  const [refining, setRefining] = useState<ReadonlySet<string>>(new Set());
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
    if (!resumeId) return;
    const key = REVIEW_KEY + resumeId;
    const review: Saved = {
      v: 1, reviewed: run > 0, notes: [...notes], leads: [...allLeads], fixes: [...fixes], skills: allSkills, read: [...read], job, requirements, history,
    };
    // A first line rewritten and then dismissed must not come back
    const blank = !run && !notes.size && !history.done.length && !history.undone.length;
    if (!blank || stored(() => sessionStorage, key)) store(() => sessionStorage, key, JSON.stringify(review));
  }, [resumeId, run, notes, allLeads, fixes, allSkills, read, job, requirements, history]);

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
    if (change.kind === 'skill') return;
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
    if (change.kind === 'move' || change.kind === 'skill') return;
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
    let at = target ? from.lastIndexOf(target) : from.length - 1;
    if (at < 0 && target?.kind === 'rewrite') {
      // Undoing one of its lines split it; the rest still holds the same line objects
      at = from.findIndex((c) => c.kind === 'rewrite' && c.lines.every((line) => target.lines.includes(line)));
    }
    if (at < 0) return;
    const change = from[at];
    const made = perform(change, back, true);
    const rest = from.filter((_, i) => i !== at);
    if (!made) {
      toast(`That ${change.kind === 'skill' ? 'skill' : 'line'} has changed since, so it stays as it is.`, { id: 'review-stale' });
      // Left on top it would block everything under it
      if (at === from.length - 1) record(back ? { done: rest, undone } : { done, undone: rest });
      return;
    }
    record(back ? { done: rest, undone: [...undone, made] } : { done: [...done, made], undone: rest });
    setSaid(({ n }) => ({ text: `${back ? 'Undone' : 'Redone'}: ${describeChange(made)}`, n: n + 1 }));
  };
  const undo = (change?: Change) => step(true, change);
  /** Takes back one line, even when it was changed together with others. */
  const undoLine = (line: string) => {
    const change = kept.get(lineKey(line));
    const { done, undone } = latest.current.history;
    const at = change ? done.lastIndexOf(change) : -1;
    if (at < 0 || change?.kind !== 'rewrite') return;
    const mine = (swap: LineSwap) => lineKey(swap.after) === lineKey(line);
    const rest = change.lines.filter((swap) => !mine(swap));
    if (!rest.length) return step(true, change);
    const one: Change = { ...change, lines: change.lines.filter(mine) };
    latest.current.history = { done: [...done.slice(0, at), { ...change, lines: rest }, one, ...done.slice(at + 1)], undone };
    step(true, one);
  };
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

  type Item = ReturnType<typeof reviewItems>[number];
  const toNote = ({ verdict, why, question, text }: Suggestion, item: Item, all: Item[]): Note => {
    // Only a job's bullets follow each other's full stops
    const ended = text && item.role ? endLikeOthers(all, text) : text;
    return verdict === 'ask' ? { kind: 'ask', why, question: question!, text: ended } : { kind: 'rewrite', why, text: ended! };
  };

  const review = async (jobText = job) => {
    if (phase === 'reading') return;
    const items = reviewItems(sections);
    if (!items.length) return setMessage('Add a summary or a few bullet points first, then come back.');
    setMessage('');
    setPhase('reading');
    const lists = collectSkills(sections);
    const posting = jobText.trim().length >= 50 ? jobText.trim().slice(0, 8000) : undefined;
    try {
      const accessToken = token();
      const [result, wanted] = await Promise.all([
        requestReview({ items, job: posting, spelling, skills: lists, accessToken, onChallenge }),
        posting ? requestJobMatch({ job: posting, items: collectEvidence(sections), accessToken, onChallenge }) : null,
      ]);
      const text = new Map(items.map((item) => [item.id, item.text]));
      const byId = new Map(items.map((item) => [item.id, item]));
      setNotes(
        new Map(
          result.items.map((found) => [lineKey(text.get(found.id)!), toNote(found, byId.get(found.id)!, items)] as const)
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
      setSkills(
        result.skills.map(({ action, list, name, line, same, why }) => ({
          action, section: list, list: lists.find(({ id }) => id === list)!.name, name, same, why, proof: (line && text.get(line)) || null,
        }))
      );
      setRead(new Set(items.map((item) => lineKey(item.text))));
      setRequirements(
        wanted &&
          wanted.map((r) => ({
            ...r,
            lineText: (r.line && text.get(r.line)) || null,
            section: r.line ? { at: sectionOf(r.line), name: sections[sectionOf(r.line)]?.name ?? '' } : null,
          }))
      );
      setRun((n) => n + 1);
      setMessage('');
      setPhase('ready');
    } catch (error) {
      setMessage(explain(error));
      setPhase(run ? 'ready' : 'idle');
    }
  };

  /** Strong lines in the person's own words, for the AI to match. */
  const voice = (items: Item[], but = '') =>
    items
      .filter(({ role, text }) => {
        const key = lineKey(text);
        return role && key !== but && read.has(key) && !notes.has(key) && !kept.has(key);
      })
      .slice(0, 3)
      .map(({ text }) => text);

  /** Tries to improve one line, strong or not. The result waits under it like any suggestion. False when there is none. */
  const refine = async (line: string): Promise<boolean> => {
    const key = lineKey(line);
    const items = reviewItems(sections);
    const item = items.find(({ text }) => lineKey(text) === key);
    if (!item || refining.has(key) || read.has(key) || phase === 'reading') return false;
    setRefining((current) => new Set([...current, key]));
    try {
      const found = await requestRefine({
        item, samples: voice(items, key), spelling, accessToken: token(),
        onChallenge: () => toast('Quick check: tick the box at the bottom of the screen.', { id: 'refine' }),
      });
      if (found) {
        setNote(key, toNote(found, item, items));
        setSaid(({ n }) => ({ text: found.text ? 'AI suggestion ready under the line' : 'This line could say more. Add a detail under it', n: n + 1 }));
      } else {
        // Nothing beats it, so it gets the strong tick instead of another try
        setRead((current) => new Set([...current, key]));
        toast('This line already reads well.', { id: 'refine' });
      }
      return !!found;
    } catch (error) {
      toast(explain(error), { id: 'refine' });
      return false;
    } finally {
      setRefining((current) => new Set([...current].filter((other) => other !== key)));
    }
  };

  /** Writes a line from what the person said. Rejects with a readable message. */
  const write = async (item: { text: string; context?: string; answer: string; term?: string }, bullet = true): Promise<string> => {
    const current = reviewItems(sections);
    const { items } = await requestReview({ items: [{ id: '0', ...item }], samples: voice(current), spelling, accessToken: token() });
    const text = items[0]?.text;
    if (!text) throw new Error('That answer did not give enough to write a line. Add a little more detail.');
    return bullet ? endLikeOthers(current, text) : text;
  };

  /** Turns an answer about a job's requirement into a line, and picks out the skills it names. */
  const draft = async (item: { context?: string; answer: string; term: string }): Promise<Draft> => {
    const lists = collectSkills(sections);
    const current = reviewItems(sections);
    const { items, skills: named } = await requestReview({
      items: [{ id: '0', text: '', ...item }], samples: voice(current), spelling, skills: lists, accessToken: token(),
    });
    const text = items[0]?.text;
    const target = lists.find(({ id }) => id === named[0]?.list);
    if (!text && !target) throw new Error('That answer did not give enough to write a line. Add a little more detail.');
    return {
      line: text ? endLikeOthers(current, text) : null,
      skills: target ? named.filter(({ list }) => list === target.id).map(({ name }) => name) : [],
      list: target ? { section: target.id, list: target.name } : null,
    };
  };

  const answer = async (line: string, said: string) => {
    const item = reviewItems(sections).find(({ text }) => lineKey(text) === lineKey(line));
    if (!item) return;
    const text = await write({ text: item.text, context: item.context, answer: said }, !!item.role);
    setNote(lineKey(line), { kind: 'rewrite', why: 'Written from your answer', text });
  };

  /** Takes the suggestions for these lines, as one change. */
  const keep = (keys: string[]) => {
    const swaps = collectItems(latest.current.sections).flatMap(({ id, text }) => {
      const better = keys.includes(lineKey(text)) ? notes.get(lineKey(text))?.text : null;
      return better ? [{ id, before: text, after: better }] : [];
    });
    const made = swaps.length ? commit({ kind: 'rewrite', lines: swaps }) : null;
    if (!made) return null;
    // Anything already filed under the new wording is out of date
    const written = new Set(swaps.map(({ after }) => lineKey(after)));
    const drop = <T,>(current: ReadonlyMap<string, T>) => new Map([...current].filter(([key]) => !written.has(key)));
    setNotes(drop);
    setFixes(drop);
    trackTailorApplied({ kind: 'rewrite', count: keys.length });
    return made;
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

  /** Skill suggestions that still make sense for the lists as they are now. */
  const skills = useMemo(() => {
    const all = collectSkills(sections).flatMap((list) => list.skills);
    return allSkills.filter((tip) => {
      const { action, name, same } = tip;
      const mine = findSkillList(sections, tip)?.skills;
      if (!mine) return false;
      if (action === 'add') return !all.some((skill) => skill.toLowerCase() === name.toLowerCase());
      return mine.includes(name) && (!same || all.filter((skill) => skill === same).length > (same === name ? 1 : 0));
    });
  }, [allSkills, sections]);

  const addSkills = (list: { section: string; list: string }, names: string[], term: string) => {
    if (commit({ kind: 'skill', action: 'add', ...list, names, term })) trackTailorApplied({ kind: 'gap', count: names.length });
  };

  const changeSkill = ({ action, section, list, name }: SkillTip) => {
    const made = commit({ kind: 'skill', action, section, list, names: [name] });
    if (made) trackTailorApplied({ kind: 'skill', count: 1 });
    return made;
  };

  const open = useMemo(() => [...typed.keys()].filter((key) => leads.has(key) || notes.has(key)), [typed, notes, leads]);
  const improvable = useMemo(() => [...typed.keys()].filter((key) => notes.get(key)?.text), [typed, notes]);
  /** Every line AI may read, in page order, and what the review made of it. */
  const outline = useMemo(
    () => [...typed].map(([key, text]) => ({ key, text, state: notes.has(key) ? 'weak' : read.has(key) ? 'strong' : 'unread' } as const)),
    [typed, read, notes]
  );
  const strong = outline.filter(({ state }) => state === 'strong').length;

  const goTo = (line: string) => {
    const el = lines.current.get(lineKey(line));
    if (!el) return;
    const behavior = calm() ? 'auto' : 'smooth';
    // On a phone the line and its suggestion end just above the dock (scroll margin in CoachLine)
    if (innerWidth < 1024) (el.parentElement ?? el).scrollIntoView({ block: 'end', behavior });
    else el.scrollIntoView({ block: 'center', behavior });
    // The suggestion sits beside the field. A field would open the keyboard on a phone, so it comes last.
    const target = el.parentElement?.querySelector<HTMLElement>('[data-coach-first]') ?? el.querySelector<HTMLElement>('button') ?? el;
    if (target === el) el.tabIndex = -1;
    target.focus({ preventScroll: true });
    pointOut(el);
  };

  /** Goes to what proves a requirement: its line, or the section when that is a list or a degree. */
  const goToProof = ({ lineText, section }: Pick<Wanted, 'lineText' | 'section'>) => {
    if (lineText && lines.current.has(lineKey(lineText))) return goTo(lineText);
    if (!section) return;
    // Sections can move after a review
    const at = sections[section.at]?.name === section.name ? section.at : sections.findIndex(({ name }) => name === section.name);
    const el = document.querySelector<HTMLElement>(`[data-section="${at}"]`);
    if (!el) return;
    scrollTo({ top: el.getBoundingClientRect().top + scrollY - chromeHeight() - 16, behavior: calm() ? 'auto' : 'smooth' });
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    pointOut(el);
  };

  return {
    phase, message, run, notes, leads, fixes: liveFixes, skills, read, job, setJob, requirements, open, strong,
    outline, improvable, refining, spelling, jobAsked, /** A line the review called strong gets no rewrite button. */
    canRefine: (line: string) => typed.has(lineKey(line)) && !read.has(lineKey(line)),
    roleOf: (line: string) => reviewItems(sections).find(({ text }) => lineKey(text) === lineKey(line))?.role,
    hasSkillList: collectSkills(sections).length > 0,
    history, kept, said: said.text, saidCount: said.n,
    review, refine, draft, answer, keep, undo, undoLine, redo, fix, lead, add, addSkills, changeSkill, goTo, goToProof,
    markJobAsked: () => {
      setJobAsked(true);
      store(() => sessionStorage, ASKED_KEY, '1');
    },
    chooseSpelling: (next: Spelling | undefined) => {
      setSpelling(next);
      store(() => localStorage, SPELLING_KEY, next ?? '');
      // They follow the old choice
      setFixes((current) => new Map([...current].filter(([, { kinds }]) => !kinds.includes('spelling'))));
      if (run) setMessage('Press Review again to use this spelling across your resume.');
    },
    dismissFix: (key: string) => setFixes((current) => new Map([...current].filter(([line]) => line !== key))),
    dismissSkill: (tip: SkillTip) => setSkills((current) => current.filter((other) => other !== tip)),
    dismiss: (line: string) => {
      const key = lineKey(line);
      // Turned down, not strong: it can be tried again
      if (notes.has(key)) setRead((current) => new Set([...current].filter((other) => other !== key)));
      setNote(key, null);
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
