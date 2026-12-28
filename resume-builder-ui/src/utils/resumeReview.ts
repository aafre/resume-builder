/** Turns the resume into review items, and accepted suggestions back into sections. */
import type { ReviewItem } from '../services/tailor';
import type { ExperienceItem, Section } from '../types';
import { isExperienceSection } from './sectionTypeChecker';
import { applyEdits, collectItems, findSkillList, type TailorEdit } from './tailorResume';

/** Suggestions are looked up by a line's text, so an edited line sheds its suggestion. */
export const lineKey = (text: string) => text.replace(/\s+/g, ' ').trim();

export interface Role {
  id: string;
  title: string;
  /** For the screen only: names the employer, which is never sent. */
  label: string;
}

export function listRoles(sections: Section[]): Role[] {
  return sections.flatMap((section, i) =>
    isExperienceSection(section) && Array.isArray(section.content)
      ? (section.content as ExperienceItem[]).map((job, j) => ({
          id: `${i}.${j}`,
          title: job.title ?? '',
          label: [job.title, job.company].filter(Boolean).join(', ') || `Experience ${j + 1}`,
        }))
      : []
  );
}

export interface Place {
  id: string;
  /** What a new line there is about: the job title or section name. */
  title: string;
  label: string;
  kind: 'job' | 'list' | 'text';
}

/** Everywhere a new line can go: jobs first, then other lists such as projects, then text such as the summary. */
export function listPlaces(sections: Section[]): Place[] {
  const others = (type: string, kind: 'list' | 'text') =>
    sections.flatMap((section, i) =>
      section.type === type && !/hobb|interest|pastime/i.test(section.name)
        ? [{ id: `${i}`, title: section.name ?? '', label: section.name || `Section ${i + 1}`, kind }]
        : []
    );
  return [
    ...listRoles(sections).map((role) => ({ ...role, kind: 'job' as const })),
    ...others('bulleted-list', 'list'),
    ...others('text', 'text'),
  ];
}

function jobAt(sections: Section[], role: string): ExperienceItem | undefined {
  const [i, j] = role.split('.').map(Number);
  return (sections[i]?.content as ExperienceItem[] | undefined)?.[j];
}

export function reviewItems(sections: Section[]): ReviewItem[] {
  return collectItems(sections).map((item) => {
    const [i, j, k] = item.id.split('.');
    if (k === undefined) return item;
    const role = `${i}.${j}`;
    return { ...item, role, current: /present|current|now|today/i.test(jobAt(sections, role)?.dates ?? '') };
  });
}

function mapDescriptions(sections: Section[], change: (lines: string[], role: string) => string[]): Section[] {
  return sections.map((section, i) =>
    isExperienceSection(section) && Array.isArray(section.content)
      ? ({
          ...section,
          content: (section.content as ExperienceItem[]).map((job, j) => {
            if (!Array.isArray(job.description)) return job;
            const description = change(job.description, `${i}.${j}`);
            return description === job.description ? job : { ...job, description };
          }),
        } as Section)
      : section
  );
}

const placeOf = (lines: string[], key: string) =>
  lines.findIndex((text) => typeof text === 'string' && lineKey(text) === key);

/** Where the line stands within its job, or -1. */
export function placeInRole(sections: Section[], line: string): number {
  let place = -1;
  mapDescriptions(sections, (lines) => {
    if (place < 0) place = placeOf(lines, lineKey(line));
    return lines;
  });
  return place;
}

/** Moves the line to `to` within its job. */
export function moveLine(sections: Section[], line: string, to: number): Section[] {
  return mapDescriptions(sections, (lines) => {
    const at = placeOf(lines, lineKey(line));
    if (at < 0 || at === to) return lines;
    const rest = lines.filter((_, k) => k !== at);
    return [...rest.slice(0, to), lines[at], ...rest.slice(to)];
  });
}

/** The lines of a job ("1.0") or of a bulleted section ("3"). */
function linesAt(sections: Section[], place: string): unknown[] | null {
  const section = sections[Number(place)];
  const lines = place.includes('.') ? jobAt(sections, place)?.description : section?.type === 'bulleted-list' ? section.content : null;
  return Array.isArray(lines) ? lines : null;
}

function withLines(sections: Section[], place: string, change: (lines: string[]) => string[]): Section[] {
  if (place.includes('.')) return mapDescriptions(sections, (lines, id) => (id === place ? change(lines) : lines));
  return sections.map((section, i) =>
    `${i}` === place ? ({ ...section, content: change(section.content as string[]) } as Section) : section
  );
}

export function addLine(sections: Section[], place: string, line: string): Section[] {
  return withLines(sections, place, (lines) => [...lines, line]);
}

/** Adds a sentence to the end of a text section, or takes it back while it still ends the text. */
function applySentence(sections: Section[], change: Extract<Change, { kind: 'add' }>, back: boolean) {
  const i = Number(change.role);
  const text = sections[i]?.content;
  if (sections[i]?.type !== 'text' || typeof text !== 'string' || (back && !text.endsWith(change.line))) return null;
  const content = back
    ? text.slice(0, -change.line.length).replace(/ $/, '')
    : `${text}${!text || /\s$/.test(text) ? '' : ' '}${change.line}`;
  return { sections: sections.map((section, k) => (k === i ? ({ ...section, content } as Section) : section)), change };
}

/** Session storage prefix for one resume's review; sign-out clears every key under it. */
export const REVIEW_KEY = 'efr-review-';

/** Session storage key of the unfinished wizard. Here so that signing out does not load the wizard. */
export const WIZARD_KEY = 'resume-steps';

/** One rewritten line, as typed on both sides. `id` is where it stood when it changed. */
export interface LineSwap {
  id: string;
  before: string;
  after: string;
  /** Lines that already read like `after`. They are the person's, so undo leaves that many alone. */
  twins?: number;
}

export type Change =
  | { kind: 'rewrite' | 'fix'; lines: LineSwap[] }
  | { kind: 'move'; line: string; from: number }
  /** `role` is where it went: a job, a bulleted section or a text section. */
  | { kind: 'add'; role: string; line: string; term: string; twins?: number }
  /** `section` is where the list was and `list` its name. `at` is where a removed skill stood. `term` is the job's wording it answers. */
  | { kind: 'skill'; action: 'add' | 'remove'; section: string; list: string; names: string[]; at?: number; term?: string };

export interface History {
  done: Change[];
  undone: Change[];
}

export const describeChange = (change: Change) => {
  if (change.kind === 'move') return 'moved a line up';
  if (change.kind === 'add') return 'added a line';
  if (change.kind === 'skill') {
    const many = change.names.length;
    return `${change.action === 'add' ? 'added' : 'removed'} ${many === 1 ? 'a skill' : `${many} skills`}`;
  }
  const n = change.lines.length;
  return `${change.kind === 'fix' ? 'fixed' : 'rewrote'} ${n === 1 ? 'a line' : `${n} lines`}`;
};

/**
 * Swaps whole lines, one item per entry, so an identical line the person wrote is left alone.
 * Returns the entries that found their line.
 */
export function swapLines(sections: Section[], lines: LineSwap[], back = false): { sections: Section[]; matched: LineSwap[] } {
  const items = collectItems(sections);
  const used = new Set<string>();
  const holds = (text: string, line: LineSwap) => lineKey(text) === lineKey(back ? line.after : line.before);
  // Lines still in their own place are claimed first, so no other entry can take them
  const inPlace = lines.map((line) => {
    const item = items.find(({ id, text }) => id === line.id && holds(text, line));
    if (item) used.add(item.id);
    return item;
  });
  const edits: TailorEdit[] = [];
  const matched = lines.flatMap((line, i) => {
    const others = items.filter(({ id, text }) => !used.has(id) && holds(text, line));
    const item = inPlace[i] ?? (others.length > (back ? (line.twins ?? 0) : 0) ? others[0] : undefined);
    if (!item) return [];
    used.add(item.id);
    edits.push({ id: item.id, text: back ? line.before : line.after });
    return [back ? line : { ...line, twins: items.filter(({ text }) => lineKey(text) === lineKey(line.after)).length }];
  });
  return { sections: applyEdits(sections, edits), matched };
}

/** Adds or removes skills, or takes that back. The returned change holds only what moved. Null when nothing could. */
function applySkill(sections: Section[], change: Extract<Change, { kind: 'skill' }>, back: boolean) {
  const list = findSkillList(sections, change);
  if (!list) return null;
  const i = Number(list.id);
  const skills = sections[i].content as unknown[];
  const content = [...skills];
  let at = change.at;
  let names: string[];
  if ((change.action === 'add') !== back) {
    // Undoing a removal may put back a second identical one; adding never makes one
    names = back ? change.names : change.names.filter((name) => !skills.includes(name));
    content.splice(back ? (at ?? skills.length) : skills.length, 0, ...names);
  } else {
    names = change.names.filter((name) => {
      // The last one, so of two identical skills the first keeps its place
      const k = content.lastIndexOf(name);
      if (k < 0) return false;
      content.splice(k, 1);
      if (!back) at = k;
      return true;
    });
  }
  if (!names.length) return null;
  return {
    sections: sections.map((section, k) => (k === i ? ({ ...section, content } as Section) : section)),
    change: { ...change, names, at },
  };
}

/**
 * Makes a change, or takes it back. Lines edited since stay as they are, and the
 * returned change holds only what moved. Null when nothing could.
 */
export function applyChange(sections: Section[], change: Change, back = false): { sections: Section[]; change: Change } | null {
  if (change.kind === 'skill') return applySkill(sections, change, back);
  if (change.kind === 'move') {
    const at = placeInRole(sections, change.line);
    // No longer on top means the person has moved it since
    if (at < 0 || (back && at > 0)) return null;
    return { sections: moveLine(sections, change.line, back ? change.from : 0), change };
  }
  if (change.kind === 'add') {
    if (sections[Number(change.role)]?.type === 'text') return applySentence(sections, change, back);
    const lines = linesAt(sections, change.role);
    if (!lines) return null;
    const same = lines.flatMap((text, k) => (typeof text === 'string' && lineKey(text) === lineKey(change.line) ? [k] : []));
    if (!back) return { sections: addLine(sections, change.role, change.line), change: { ...change, twins: same.length } };
    if (same.length <= (change.twins ?? 0)) return null;
    // The added line went to the end, so an identical one higher up is the person's
    const at = same[same.length - 1];
    return {
      sections: withLines(sections, change.role, (all) => all.filter((_, k) => k !== at)),
      change,
    };
  }
  const { sections: next, matched } = swapLines(sections, change.lines, back);
  if (!matched.length) return null;
  return { sections: next, change: { ...change, lines: matched } };
}

/** Final full stops follow whatever most of the person's own bullets do. */
export function evenStops(items: ReviewItem[], fixed: Map<string, string>): Map<string, string> {
  const next = new Map(fixed);
  const bullets = items
    .filter((item) => item.role && !/[.!?]\s/.test(item.text.trim()))
    .map((item) => ({ key: lineKey(item.text), text: (fixed.get(lineKey(item.text)) ?? item.text).trim() }));
  const stopped = bullets.filter(({ text }) => /[^.]\.$/.test(text)).length;
  if (!stopped || stopped === bullets.length) return next;
  const add = stopped * 2 > bullets.length;
  for (const { key, text } of bullets) {
    const ends = /[^.]\.$/.test(text);
    if (add && /[\p{L}\p{N}%)]$/u.test(text)) next.set(key, `${text}.`);
    else if (!add && ends) next.set(key, text.slice(0, -1));
  }
  return next;
}

/** Ends a new line the way most of the person's bullets end. */
export function endLikeOthers(items: ReviewItem[], line: string): string {
  const bullets = items.filter((item) => item.role);
  const stopped = bullets.filter(({ text }) => /[^.]\.$/.test(text.trim())).length;
  if (/[.!?]\s/.test(line)) return line;
  const bare = line.replace(/([^.])\.$/, '$1');
  return stopped * 2 > bullets.length && /[\p{L}\p{N}%)]$/u.test(bare) ? `${bare}.` : bare;
}

/** The words a fix swaps, for showing "recieved" next to "received". One entry per place. */
export function changedWords(before: string, after: string): { from: string; to: string }[] {
  const a = lineKey(before).split(' ');
  const b = lineKey(after).split(' ');
  // Longest run of shared words from each pair of positions
  const shared = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      shared[i][j] = a[i] === b[j] ? shared[i + 1][j + 1] + 1 : Math.max(shared[i + 1][j], shared[i][j + 1]);
    }
  }
  const swaps: { from: string; to: string }[] = [];
  let from: string[] = [];
  let to: string[] = [];
  const close = () => {
    if (from.length || to.length) swaps.push({ from: from.join(' '), to: to.join(' ') });
    from = [];
    to = [];
  };
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      close();
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && shared[i + 1][j] >= shared[i][j + 1])) from.push(a[i++]);
    else to.push(b[j++]);
  }
  close();
  return swaps;
}
