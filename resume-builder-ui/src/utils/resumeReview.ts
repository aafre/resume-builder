/** Turns the resume into review items, and accepted suggestions back into sections. */
import type { ReviewItem } from '../services/tailor';
import type { ExperienceItem, Section } from '../types';
import { isExperienceSection } from './sectionTypeChecker';
import { collectItems } from './tailorResume';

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

export function addLine(sections: Section[], role: string, line: string): Section[] {
  return mapDescriptions(sections, (lines, id) => (id === role ? [...lines, line] : lines));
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
