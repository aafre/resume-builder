/** Turns the three answers of someone with no resume into one, with or without AI's wording. */
import type { Section } from '../types';
import { sendable } from './tailorResume';

/** What they can tap to say what they have done. `activity` ones go under "Activities", not "Experience". */
export const KINDS = [
  { kind: 'job', label: 'Paid job', title: '', hint: 'e.g. served customers, took payments, closed up on Sundays' },
  { kind: 'family', label: 'Family business', title: 'Shop Assistant', hint: 'e.g. stacked shelves, unloaded deliveries, still help on weekends' },
  { kind: 'babysitting', label: 'Babysitting', title: 'Babysitter', hint: 'e.g. two kids after school, made dinner, helped with homework' },
  { kind: 'caring', label: 'Caring at home', title: 'Carer', hint: 'e.g. cooked and shopped for my gran, took her to appointments' },
  { kind: 'volunteering', label: 'Volunteering', title: 'Volunteer', hint: 'e.g. charity shop on Saturdays, ran the till, sorted donations' },
  { kind: 'project', label: 'School project', title: 'School Project', hint: 'e.g. built a website for the drama club, 4 of us, took 6 weeks', activity: true },
  { kind: 'club', label: 'Club', title: 'Club Member', hint: 'e.g. chess club treasurer, collected fees, ran a bake sale', activity: true },
  { kind: 'sport', label: 'Sport', title: 'Team Member', hint: 'e.g. captain for 2 seasons, planned training', activity: true },
] as const;

export const MAX_DONE = 8;

export interface Done {
  id: string;
  kind: (typeof KINDS)[number]['kind'];
  title: string;
  where: string;
  when: string;
  notes: string;
}

export interface Answers {
  goal: string;
  course: string;
  school: string;
  finish: string;
  done: Done[];
}

export const NO_ANSWERS: Answers = { goal: '', course: '', school: '', finish: '', done: [] };

/** Lines AI wrote for one entry, or for "summary" or "skills". */
export interface Block {
  id: string;
  lines: string[];
}

const kindOf = ({ kind }: Done) => KINDS.find((k) => k.kind === kind)!;
const titleOf = (done: Done) => done.title.trim() || kindOf(done).label;

/** What AI gets: never the "where", school or date fields, nor a note with contact details in it. */
export function startRequest({ goal, course, done }: Answers) {
  const study = sendable(course) ? course.trim() : undefined;
  return {
    goal: goal.trim(),
    ...(study && { study }),
    items: done
      .filter((d) => sendable(d.notes) && sendable(titleOf(d)))
      .map((d) => ({ id: d.id, text: d.notes.trim(), context: titleOf(d) })),
  };
}

export function buildFirstResume({ course, school, finish, done }: Answers, blocks: Block[]): Section[] {
  const lines = (id: string) => blocks.find((b) => b.id === id)?.lines ?? [];
  // Whatever AI did not write stays in their own words, so nothing they typed is lost
  const entry = (d: Done) => ({
    company: d.where.trim(),
    title: titleOf(d),
    dates: d.when.trim(),
    description: lines(d.id).length ? lines(d.id) : d.notes.split('\n').map((n) => n.trim()).filter(Boolean),
  });
  const activity = (d: Done) => 'activity' in kindOf(d);
  const activities = done.filter(activity).map(entry);
  const studied = [course, school, finish].some((v) => v.trim());

  return [
    { name: 'Professional Summary', type: 'text', content: lines('summary')[0] ?? '' },
    {
      name: 'Education',
      type: 'education',
      content: studied ? [{ degree: course.trim(), school: school.trim(), year: finish.trim(), field_of_study: '' }] : [],
    },
    { name: 'Experience', type: 'experience', content: done.filter((d) => !activity(d)).map(entry) },
    ...(activities.length ? [{ name: 'Activities', type: 'experience', content: activities }] : []),
    { name: 'Skills', type: 'inline-list', content: lines('skills') },
  ] as Section[];
}
