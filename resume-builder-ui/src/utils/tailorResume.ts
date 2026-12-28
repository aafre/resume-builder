/** Which resume strings go to the AI, and how its rewrites go back. */
import type { SkillList } from '../services/tailor';
import type { EducationItem, ExperienceItem, IconListItem, Section } from '../types';
import { estimateYearsExperience } from './resumeDataExtractor';
import { isEducationSection, isExperienceSection } from './sectionTypeChecker';

export interface TailorItem {
  id: string;
  text: string;
  /** Job title or section name. */
  context?: string;
}

export interface TailorEdit {
  id: string;
  text: string;
}

// Email, link or phone number. An item holding one is never sent.
// ponytail: phone means 9+ digits; shorter national numbers slip through.
const CONTACT = /\S@\S+\.\w|https?:\/\/|www\.|\]\(|\.(com|org|net|io|dev|me|in|co|uk|app)\/|\+?\d(?:[\s().-]{0,2}\d){8,}/i;
// A domain with no path, such as "sam.design". Lowercase endings only, so ".NET" names pass.
const BARE_DOMAIN = /[\p{L}\p{N}]{2,}\.(com|org|net|io|dev|me|co|uk|in|app|design|ai|xyz|tech|site|info)\b/u;

/**
 * The one walk over rewordable strings, so ids cannot differ between collecting
 * and applying. Never visits contact details, employers, schools or skill lists.
 */
function mapProse(sections: Section[], visit: (id: string, text: string, context: string) => string): Section[] {
  return sections.map((section, i) => {
    const { type, name, content } = section;
    if (isEducationSection(section) || type === 'inline-list' || type === 'dynamic-column-list') return section;

    if (isExperienceSection(section)) {
      if (!Array.isArray(content)) return section;
      return {
        ...section,
        content: (content as ExperienceItem[]).map((job, j) =>
          Array.isArray(job.description)
            ? { ...job, description: job.description.map((text, k) =>
                // Imported YAML can hold null or numbers here
                typeof text === 'string' ? visit(`${i}.${j}.${k}`, text, job.title) : text
              ) }
            : job
        ),
      } as Section;
    }

    // Untyped (legacy) sections can hold skill lists, so only sentences count there.
    const typed = type === 'text' || type === 'bulleted-list';
    const one = (id: string, text: unknown) =>
      typeof text === 'string' && (typed || text.trim().split(/\s+/).length >= 4) ? visit(id, text, name) : text;
    return {
      ...section,
      content: Array.isArray(content) ? content.map((text, k) => one(`${i}.${k}`, text)) : one(`${i}`, content),
    } as Section;
  });
}

/** The strings to send, within the request caps: 80 items, 1000 chars each, 15000 in total. */
export function collectItems(sections: Section[]): TailorItem[] {
  const items: TailorItem[] = [];
  let total = 0;
  mapProse(sections, (id, text, context) => {
    const fits = items.length < 80 && text.length <= 1000 && total + text.length <= 15000;
    if (fits && text.trim() && !CONTACT.test(text) && !BARE_DOMAIN.test(text)) {
      total += text.length;
      items.push({ id, text, ...(context && { context: context.slice(0, 120) }) });
    }
    return text;
  });
  return items;
}

const HOBBY = /hobb|interest|pastime/i;
const isSkillList = ({ type, name, content }: Section) =>
  (type === 'inline-list' || type === 'dynamic-column-list') && Array.isArray(content) && !HOBBY.test(name);
export const sendable = (text: unknown): text is string =>
  typeof text === 'string' && !!text.trim() && !CONTACT.test(text) && !BARE_DOMAIN.test(text);

/** The skill lists to send, within the request caps: 10 lists of 60 skills, 120 characters each. */
export function collectSkills(sections: Section[]): SkillList[] {
  return sections
    .flatMap((section, i) => {
      if (!isSkillList(section)) return [];
      const skills = (section.content as unknown[]).filter(
        (s): s is string => sendable(s) && s.length <= 120
      );
      // Empty ones too: they can still be added to
      return [{ id: `${i}`, name: (section.name ?? '').slice(0, 120), skills: skills.slice(0, 60) }];
    })
    .slice(0, 10);
}

/**
 * Everything that can prove a job's requirement: the prose, plus skill lists, degrees,
 * certificates and how long they have worked. Never an employer, a school or an issuer.
 */
export function collectEvidence(sections: Section[]): TailorItem[] {
  const facts = sections.flatMap((section, i): TailorItem[] => {
    const { type, name, content } = section;
    if (!Array.isArray(content) || HOBBY.test(name)) return [];
    const fact = (texts: string[]) =>
      texts.map((text, n) => ({ id: `fact.${i}.${n}`, text: text.slice(0, 1000), ...(name && { context: name.slice(0, 120) }) }));
    if (isExperienceSection(section)) {
      const years = estimateYearsExperience(content as ExperienceItem[]);
      const titles = [...new Set((content as ExperienceItem[]).map((job) => job?.title).filter(sendable))].slice(0, 5);
      return years ? fact([`About ${years} years of work experience${titles.length ? `, as ${titles.join(', ')}` : ''}`]) : [];
    }
    if (isEducationSection(section)) {
      return fact(
        (content as EducationItem[]).map((e) => [e?.degree, e?.field_of_study].filter(sendable).join(', ')).filter(Boolean)
      );
    }
    if (type === 'icon-list') return fact((content as IconListItem[]).map((c) => c?.certification).filter(sendable));
    // Longer entries of an untyped list already count as prose
    const listed = isSkillList(section) ? content : type ? [] : content.filter((s) => typeof s === 'string' && s.trim().split(/\s+/).length < 4);
    const skills = (listed as unknown[]).filter(sendable);
    return skills.length ? fact([skills.join(', ')]) : [];
  });
  let total = 0;
  return [...facts, ...collectItems(sections)].filter(({ text }) => (total += text.length) <= 15000).slice(0, 80);
}

/** The section an item came from. */
export const sectionOf = (id: string) => Number(id.replace('fact.', '').split('.')[0]);

/** The list where it was, or by name once sections have moved. Two lists can share a name. */
export function findSkillList(sections: Section[], { section, list }: { section: string; list: string }): SkillList | undefined {
  const named = collectSkills(sections).filter(({ name }) => name === list);
  return named.find(({ id }) => id === section) ?? named[0];
}

/** New sections with the edited strings swapped in. Unknown ids are ignored. */
export function applyEdits(sections: Section[], edits: TailorEdit[]): Section[] {
  const next = new Map(edits.map((edit) => [edit.id, edit.text]));
  return mapProse(sections, (id, text) => next.get(id) ?? text);
}
