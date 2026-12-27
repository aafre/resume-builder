/** Which resume strings go to the AI, and how its rewrites go back. */
import type { SkillList } from '../services/tailor';
import type { ExperienceItem, Section } from '../types';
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

/** The strings to send, within the request caps: 80 items, 600 chars each, 15000 in total. */
export function collectItems(sections: Section[]): TailorItem[] {
  const items: TailorItem[] = [];
  let total = 0;
  mapProse(sections, (id, text, context) => {
    const fits = items.length < 80 && text.length <= 600 && total + text.length <= 15000;
    if (fits && text.trim() && !CONTACT.test(text) && !BARE_DOMAIN.test(text)) {
      total += text.length;
      items.push({ id, text, ...(context && { context: context.slice(0, 120) }) });
    }
    return text;
  });
  return items;
}

const isSkillList = ({ type, name, content }: Section) =>
  (type === 'inline-list' || type === 'dynamic-column-list') && Array.isArray(content) && !/hobb|interest|pastime/i.test(name);

/** The skill lists to send, within the request caps: 10 lists of 60 skills, 120 characters each. */
export function collectSkills(sections: Section[]): SkillList[] {
  return sections
    .flatMap((section, i) => {
      if (!isSkillList(section)) return [];
      const skills = (section.content as unknown[]).filter(
        (s): s is string => typeof s === 'string' && !!s.trim() && s.length <= 120 && !CONTACT.test(s) && !BARE_DOMAIN.test(s)
      );
      // Empty ones too: they can still be added to
      return [{ id: `${i}`, name: (section.name ?? '').slice(0, 120), skills: skills.slice(0, 60) }];
    })
    .slice(0, 10);
}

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
