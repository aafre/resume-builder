/** What the resume wizard asks for, what it sends to the AI, and the resume it builds. */
import type { ExperienceItem, Section } from '../types';
import { estimateYearsExperience } from './resumeDataExtractor';
import { sendable } from './tailorResume';

export const MAX_PLACES = 6;

/** One job, project or group. Everything in it was tapped or typed by the person. */
export interface Place {
  id: string;
  title: string;
  /** `project` and `activity` go under "Projects and Activities", not "Experience". */
  kind: 'job' | 'project' | 'activity';
  where: string;
  when: string;
  tasks: string[];
  tools: string[];
  /** The option picked for each question about size or time. */
  facts: Record<string, string>;
  about: string;
  win: string;
}

export interface Answers {
  goal: string;
  level: string;
  course: string;
  school: string;
  finish: string;
  places: Place[];
  /** Places ever added. Ids are never used twice, or a new place would get a removed one's ideas. */
  made: number;
  skills: string[];
  /** What people count on them for. They go into the summary. */
  strengths: string[];
}

export const MAX_STRENGTHS = 3;

export const NO_ANSWERS: Answers = { goal: '', level: '', course: '', school: '', finish: '', places: [], made: 0, skills: [], strengths: [] };

/** What the AI wrote. Anything it left out stays in the person's own words. */
export interface Written {
  summary: string;
  places: { id: string; lines: string[] }[];
  skills: string[];
}

export const newPlace = (answers: Answers, title: string, kind: Place['kind']): Place => ({
  id: `p${answers.made + 1}`,
  title, kind, where: '', when: '', tasks: [], tools: [], facts: {}, about: '', win: '',
});

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Adds the text, or takes it out if it is there. */
export const toggle = (list: string[], text: string) =>
  list.some((t) => same(t, text)) ? list.filter((t) => !same(t, text)) : [...list, text.trim()];
export const includes = (list: string[], text: string) => list.some((t) => same(t, text));

/** Tools they tapped at each place, then the skills they tapped, once each. */
export const allSkills = ({ places, skills }: Answers) =>
  [...places.flatMap((p) => p.tools), ...skills].filter((s, i, all) => all.findIndex((t) => same(t, s)) === i);

const safe = (text: string) => (sendable(text) ? text.trim() : undefined);

/** Shared by every request. The school never goes, nor anything with contact details in it. */
export const baseRequest = ({ goal, level, course, finish }: Answers) => ({
  goal: safe(goal) ?? 'Any job',
  education: { level: level || undefined, course: safe(course), finished: safe(finish) },
  spelling: (/^en-US\b/i.test(navigator.language) ? 'US' : 'UK') as 'US' | 'UK',
});

/** A place as the AI gets it, without where it was. */
export const placeRequest = (place: Place) => ({
  id: place.id,
  title: safe(place.title) ?? 'Job',
  kind: place.kind,
  dates: safe(place.when),
  tasks: place.tasks.filter(sendable),
  tools: place.tools.filter(sendable),
  facts: Object.entries(place.facts).map(([question, option]) => `${question} ${option}`),
  about: safe(place.about),
  win: safe(place.win),
});

/** Years of paid work, or undefined when there are too few to be worth saying. */
export function yearsWorked({ places }: Answers): number | undefined {
  const years = estimateYearsExperience(places.filter((p) => p.kind === 'job').map((p) => ({ dates: p.when }) as ExperienceItem));
  return years >= 3 && years < 70 ? years : undefined;
}

/** Whether a place has enough to be worth a request. */
export const isFilled = (p: Place) => !!(p.tasks.length || p.about.trim() || p.win.trim());

// Newest job first. One with no year keeps its place at the end.
const lastYear = ({ when }: Place) =>
  /\b(?:present|current|now|today)\b/i.test(when) ? 9999 : Math.max(0, ...(when.match(/\b(?:19|20)\d{2}\b/g) ?? []).map(Number));

/** The resume so far. Also what they get if the AI cannot write it: tapped tasks already read as lines. */
export function buildResume(answers: Answers, written?: Written): Section[] {
  const { goal, level, course, school, finish, places, strengths } = answers;
  const summary = [
    goal.trim() && `Looking for work as: ${goal.trim()}.`,
    strengths.length && `Known for ${strengths.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`,
  ].filter(Boolean).join(' ');
  const entry = (p: Place) => {
    const own = [p.about, p.win, ...p.tasks].map((t) => t.trim()).filter(Boolean);
    const lines = written?.places.find((w) => w.id === p.id)?.lines;
    return {
      company: p.where.trim(),
      title: p.title.trim(),
      dates: p.when.trim(),
      // What was too private to send still belongs on the page
      description: lines ? [...lines, ...own.filter((t) => !sendable(t))] : own,
    };
  };
  const jobs = places.filter((p) => p.kind === 'job').sort((a, b) => lastYear(b) - lastYear(a)).map(entry);
  const others = places.filter((p) => p.kind !== 'job').map(entry);
  const degree = course.trim() || level;
  const education = {
    name: 'Education',
    type: 'education',
    content: [degree, school, finish].some((v) => v.trim())
      ? [{ degree, school: school.trim(), year: finish.trim(), field_of_study: '' }]
      : [],
  };
  // Years of work say more than school does
  const workFirst = yearsWorked(answers) !== undefined;

  return [
    { name: 'Professional Summary', type: 'text', content: written?.summary || summary },
    ...(workFirst ? [] : [education]),
    { name: 'Experience', type: 'experience', content: jobs },
    ...(others.length ? [{ name: 'Projects and Activities', type: 'experience', content: others }] : []),
    { name: 'Skills', type: 'inline-list', content: written ? [...written.skills, ...allSkills(answers).filter((s) => !sendable(s))] : allSkills(answers) },
    ...(workFirst ? [education] : []),
  ] as Section[];
}

/** The resume without the lines they crossed out. `cut` holds keys from `lineKey`. */
export const lineKey = (section: string, entry: number, line: number) => `${section}/${entry}/${line}`;
export function withoutCut(sections: Section[], cut: string[]): Section[] {
  const keep = (key: string) => !cut.includes(key);
  return sections.map((section) => {
    const { name, content } = section;
    if (typeof content === 'string') return keep(lineKey(name, 0, 0)) ? section : { ...section, content: '' };
    if (section.type === 'inline-list') return { ...section, content: (content as string[]).filter((_, i) => keep(lineKey(name, 0, i))) };
    if (section.type !== 'experience') return section;
    return {
      ...section,
      content: (content as ExperienceItem[]).map((job, i) => ({ ...job, description: job.description.filter((_, k) => keep(lineKey(name, i, k))) })),
    };
  }) as Section[];
}
