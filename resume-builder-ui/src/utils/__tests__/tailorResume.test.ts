import { describe, it, expect } from 'vitest';
import { applyEdits, collectEvidence, collectItems, collectSkills } from '../tailorResume';
import type { ExperienceSection, Section } from '../../types';

const sections: Section[] = [
  { name: 'Summary', type: 'text', content: 'Support agent who likes hard tickets.' },
  {
    name: 'Experience',
    type: 'experience',
    content: [
      { company: 'Acme Corp', title: 'Support Agent', dates: '2019 - 2023', description: ['Answered tickets', '  '] },
    ],
  },
  { name: 'Education', type: 'education', content: [{ degree: 'BSc', school: 'Hill University', year: '2019' }] },
  { name: 'Duties', type: 'bulleted-list', content: ['Trained new starters'] },
  { name: 'Skills', type: 'inline-list', content: ['Zendesk'] },
  { name: 'Awards', type: 'icon-list', content: [{ certification: 'Star', issuer: 'Acme Corp', date: '2020', icon: '' }] },
  { name: 'Languages', content: ['French', 'Spanish'] },
  { name: 'Volunteering', content: 'Ran the weekend food bank rota' },
];

const bullets = (content: string[]): Section[] => [{ name: 'Duties', type: 'bulleted-list', content }];

describe('collectItems', () => {
  it('returns prose only, with the job title or section name as context', () => {
    expect(collectItems(sections)).toEqual([
      { id: '0', text: 'Support agent who likes hard tickets.', context: 'Summary' },
      { id: '1.0.0', text: 'Answered tickets', context: 'Support Agent' },
      { id: '3.0', text: 'Trained new starters', context: 'Duties' },
      { id: '7', text: 'Ran the weekend food bank rota', context: 'Volunteering' },
    ]);
  });

  it('never includes employers or schools, even from legacy untyped sections', () => {
    const legacy = sections.map((s) =>
      s.name === 'Experience' || s.name === 'Education' ? { name: s.name, content: s.content } : s
    ) as Section[];
    for (const input of [sections, legacy]) {
      const sent = JSON.stringify(collectItems(input));
      expect(sent).toContain('Answered tickets');
      expect(sent).not.toMatch(/Acme|Hill University/);
    }
  });

  it('leaves skill lists and short legacy entries alone, however long the skill', () => {
    const skill = 'Ticket routing and triage';
    const input = [
      { name: 'Skills', type: 'inline-list', content: [skill] },
      { name: 'Tools', type: 'dynamic-column-list', content: [skill] },
      { name: 'Education', content: skill },
      { name: 'Strengths', content: ['Calm under pressure', skill] },
    ] as Section[];
    expect(collectItems(input).map((i) => i.id)).toEqual(['3.1']);
  });

  it('cuts a long section name to the context limit', () => {
    const input = [{ name: 'n'.repeat(200), type: 'text', content: 'Did a thing' }] as Section[];
    expect(collectItems(input)[0].context).toHaveLength(120);
  });

  it('passes over bullets that are not text', () => {
    const imported = [
      { name: 'Experience', type: 'experience', content: [{ company: '', title: 'Clerk', dates: '', description: [null, 7, 'Filed records'] }] },
    ] as unknown as Section[];
    expect(collectItems(imported)).toEqual([{ id: '0.0.2', text: 'Filed records', context: 'Clerk' }]);
    expect(applyEdits(imported, [{ id: '0.0.0', text: 'injected' }])).toEqual(imported);
  });

  it('skips items holding an email, link or phone number', () => {
    const content = [
      'Email me at sam@example.com',
      'Portfolio at https://sam.example',
      'See linkedin.com/in/sam',
      'Built [the site](sam.example)',
      'Call +44 7700 900123',
      'Call (555) 123-4567',
      'Portfolio at www.sam.example',
      'Portfolio available at sam.com',
      'See my work on sam.design today',
      'My site is samsmith.co.uk.',
      'LINKEDIN.COM/IN/SAM',
      'Grew revenue to 1,200,000 in 2019 - 2023 with Node.js and ASP.NET',
    ];
    expect(collectItems(bullets(content)).map((i) => i.id)).toEqual(['0.11']);
    expect(collectItems(bullets(['SAM@EXAMPLE.COM', 'SEE HTTPS://SAM.EXAMPLE']))).toEqual([]);
  });

  it('keeps to 1000 chars an item, 80 items and 15000 chars in total', () => {
    expect(collectItems(bullets(['x'.repeat(1001), 'y'.repeat(1000)])).map((i) => i.id)).toEqual(['0.1']);
    expect(collectItems(bullets(Array(90).fill('Did a thing')))).toHaveLength(80);
    const long = collectItems(bullets([...Array(30).fill('z'.repeat(599)), 'short']));
    expect(long.reduce((n, i) => n + i.text.length, 0)).toBeLessThanOrEqual(15000);
    expect(long.map((i) => i.id)).toContain('0.30');
    expect(long).toHaveLength(26);
  });
});

describe('collectEvidence', () => {
  it('adds skills, degrees, certificates and years to the lines, and no employer, school or hobby', () => {
    const hobbies = { name: 'Interests', type: 'inline-list', content: ['Chess'] } as Section;
    const sent = collectEvidence([...sections, hobbies]);
    expect(sent.map(({ id, text }) => [id, text])).toEqual([
      ['fact.1.0', 'About 4 years of work experience, as Support Agent'],
      ['fact.2.0', 'BSc'],
      ['fact.4.0', 'Zendesk'],
      ['fact.5.0', 'Star'],
      ['fact.6.0', 'French, Spanish'],
      ...collectItems(sections).map(({ id, text }) => [id, text]),
    ]);
    expect(JSON.stringify(sent)).not.toMatch(/Acme|Hill University|Chess/);
  });
});

describe('applyEdits', () => {
  it('changes only the addressed strings and leaves the input alone', () => {
    const before = structuredClone(sections);
    const expected = structuredClone(sections);
    (expected[1] as ExperienceSection).content[0].description[0] = 'Resolved tickets';
    expected[7].content = 'Organised the weekend food bank rota';

    const result = applyEdits(sections, [
      { id: '1.0.0', text: 'Resolved tickets' },
      { id: '7', text: 'Organised the weekend food bank rota' },
    ]);

    expect(result).toEqual(expected);
    expect(sections).toEqual(before);
  });

  it('ignores ids that address nothing rewordable', () => {
    const ids = ['99', '1.0.9', '1.0', '2.0', '4.0', '6.0', 'name'];
    expect(applyEdits(sections, ids.map((id) => ({ id, text: 'injected' })))).toEqual(sections);
  });
});

it('collects skill lists without hobbies, contact details or blanks', () => {
  const sections = [
    { name: 'Skills', type: 'inline-list', content: ['SQL', ' ', null, 'me@example.com'] },
    { name: 'Hobbies', type: 'inline-list', content: ['Chess'] },
    { type: 'dynamic-column-list', content: ['Excel'] },
    { name: 'Awards', type: 'bulleted-list', content: ['Won one'] },
  ] as unknown as Section[];
  expect(collectSkills(sections)).toEqual([
    { id: '0', name: 'Skills', skills: ['SQL'] },
    { id: '2', name: '', skills: ['Excel'] },
  ]);
});
