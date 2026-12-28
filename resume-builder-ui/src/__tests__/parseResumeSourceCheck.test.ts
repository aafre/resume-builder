import { describe, it, expect } from 'vitest';
import {
  findMissingLines,
  matchInlineLayout,
} from '../../../supabase/functions/parse-resume/utils/source-check';
import { validateResumeSchema } from '../../../supabase/functions/parse-resume/ai/validator';

const list = (type: string, content: string[]) => ({ name: 'Skills', type, content });
const typeAfter = (raw: string, section: ReturnType<typeof list>) => {
  matchInlineLayout(raw, [section]);
  return section.type;
};

describe('findMissingLines', () => {
  const raw = [
    'Acme Ltd',
    'Managed onboarding for corporate clients',
    'Improved eﬀiciency across regional teams',
    '03/2019 - 11/2021',
  ].join('\n');

  it('reports a dropped line and ignores reformatted dates and ligatures', () => {
    const resume = {
      contact_info: {},
      sections: [
        { type: 'experience', content: [{ company: 'Acme Ltd', dates: 'Mar 2019 – Nov 2021', description: ['Improved efficiency across regional teams'] }] },
      ],
    };
    expect(findMissingLines(raw, resume)).toEqual(['Managed onboarding for corporate clients']);
  });
});

describe('matchInlineLayout', () => {
  const items = ['Lease Negotiation', 'Excel (budgets, KPIs)', 'Tenant Onboarding', 'Support'];

  it('makes side-by-side items inline, whichever separator is used', () => {
    expect(typeAfter('Lease Negotiation•Excel (budgets, KPIs)•\nTenant Onboarding • Support', list('bulleted-list', items))).toBe('inline-list');
    expect(typeAfter('Java, Kotlin, Go', list('dynamic-column-list', ['Java', 'Kotlin', 'Go']))).toBe('inline-list');
  });

  it('leaves vertical lists, tables and labelled groups alone', () => {
    expect(typeAfter(items.join('\n'), list('bulleted-list', items))).toBe('bulleted-list');
    expect(typeAfter('• Java\n• Kotlin\n• Go', list('bulleted-list', ['Java', 'Kotlin', 'Go']))).toBe('bulleted-list');
    expect(typeAfter('Java Kotlin Go', list('dynamic-column-list', ['Java', 'Kotlin', 'Go']))).toBe('dynamic-column-list');
    const groups = ['Languages: Java, Go', 'Cloud: AWS, GCP', 'Tools: Git, Jira'];
    expect(typeAfter(groups.join('\n'), list('bulleted-list', groups))).toBe('bulleted-list');
  });
});

describe('validateResumeSchema', () => {
  it('keeps content the templates could not otherwise print', () => {
    const data: any = {
      contact_info: {},
      sections: [
        { name: 'Certifications', type: 'icon-list', content: [{ certification: 'PMP', issuer: 'PMI', date: '2022' }] },
        { name: 'Awards', type: 'awards', content: 'Dean list' },
        { name: 'Skills', type: 'bulleted-list', content: 'Java\nGo' },
      ],
    };
    validateResumeSchema(data);
    expect(data.sections.map((s: any) => [s.type, s.content])).toEqual([
      ['bulleted-list', ['PMP, PMI, 2022']],
      ['text', 'Dean list'],
      ['bulleted-list', ['Java', 'Go']],
    ]);
  });
});
