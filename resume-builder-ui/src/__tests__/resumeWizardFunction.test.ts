import { describe, expect, it, vi } from 'vitest';
import { cleanDetails, cleanPlaces, parseWizard, runWizard } from '../../../supabase/functions/tailor-resume/wizard';

const place = { id: 'p1', title: 'Volunteer', kind: 'job', tasks: ['Ran the till'], tools: ['Excel'], facts: ['How many? 20 to 50 customers'] };
const parse = (over: Record<string, unknown> = {}) =>
  parseWizard(JSON.stringify({ task: 'write', goal: ' Barista ', education: { course: 'Art', school: 'Riverside' }, spelling: 'UK', places: [place], skills: ['Card payments', 'Excel'], ...over }));

describe('wizard requests', () => {
  it('keeps the known fields and nothing else', () => {
    expect(parse({ places: [{ ...place, where: 'Corner Shop', dates: ' ' }], extra: 1 })).toEqual({
      task: 'write', goal: 'Barista', education: { course: 'Art' }, spelling: 'UK', places: [place], skills: ['Card payments', 'Excel'], strengths: [], turnstile_token: null,
    });
  });

  it.each([
    ['no goal', { goal: ' ' }],
    ['an unknown task', { task: 'start' }],
    ['no spelling', { spelling: undefined }],
    ['seven places', { places: Array.from({ length: 7 }, (_, i) => ({ ...place, id: `p${i}` })) }],
    ['two places with one id', { places: [place, place] }],
    ['an unknown kind', { places: [{ ...place, kind: 'boss' }] }],
    ['a task that is not text', { places: [{ ...place, tasks: [5] }] }],
    ['a long answer', { places: [{ ...place, about: 'x'.repeat(301) }] }],
    ['four strengths', { strengths: ['a', 'b', 'c', 'd'] }],
    ['years that are not a number', { years: '27' }],
    ['details for no place', { task: 'details', places: [] }],
    ['a past job with no title', { task: 'places', jobs: [{ dates: '2020' }] }],
  ])('refuses %s', (_name, over) => expect(parse(over)).toBeNull());

  it('leaves review requests alone', () => {
    expect(parseWizard(JSON.stringify({ task: 'review', items: [{ id: '1', text: 'Ran the till' }] }))).toBeNull();
  });
});

describe('wizard replies', () => {
  it('drops broken, repeated and already shown ideas', () => {
    const idea = { label: 'Shop job', title: 'Shop Assistant', kind: 'job' };
    expect(cleanPlaces([idea, { ...idea, title: 'Other' }, { ...idea, label: 'Sports team' }, { label: 'Club', title: 'Club', kind: 'x' }, null], ['sports team'])).toEqual([idea]);
    expect(cleanPlaces('no', [])).toEqual([]);
  });

  it('drops tasks with a figure and questions with nothing to choose', () => {
    expect(cleanDetails('p1', { prompt: 'What shop?', tasks: ['Served customers', 'Served 50 customers', 7], tools: null, asks: [{ question: 'How often?', options: ['weekly'] }, { question: 'How many?', options: ['1 to 5', '6 to 10'] }], win: '' })).toEqual({
      id: 'p1', prompt: 'What shop?', tasks: ['Served customers'], tools: [], asks: [{ question: 'How many?', options: ['1 to 5', '6 to 10'] }], win: null,
    });
  });

  it('keeps only what the person said, sentence by sentence, and every skill they tapped', async () => {
    const ask = vi.fn().mockResolvedValue([{
      summary: 'Art student with till experience. Managed 90 people at Google. Seeking work as a barista.',
      places: [{ id: 'p1', lines: ['Ran the till for 20 to 50 customers', 'Trained 12 starters', 'Ran Salesforce reports'] }, { id: 'x', lines: ['Made up'] }],
      skills: ['Excel', 'Leadership'],
    }]);
    await expect(runWizard(parse()!, ask, '28 December 2026')).resolves.toEqual({
      summary: ['Art student with till experience. Seeking work as a barista.'],
      places: [{ id: 'p1', lines: ['Ran the till for 20 to 50 customers'] }],
      skills: ['Excel', 'Card payments'],
    });
    expect(ask.mock.calls[0][1]).toMatchObject({ goal: 'Barista', today: '28 December 2026', spelling: 'UK' });
  });

  it('does not list a skill again inside a longer one', async () => {
    const ask = vi.fn().mockResolvedValue([{ skills: ['Microsoft Excel'] }]);
    expect(await runWizard(parse({ skills: ['Excel', 'Microsoft Excel', 'SQL'] })!, ask, '')).toMatchObject({ skills: ['Microsoft Excel', 'SQL'] });
  });

  it('lets the summary say how long they have worked, and no other count', async () => {
    const ask = vi.fn().mockResolvedValue([{ summary: 'Manager with 27 years of work. Over 30 years in retail.', places: [], skills: [] }]);
    expect(await runWizard(parse({ years: 27 })!, ask, '')).toMatchObject({ summary: ['Manager with 27 years of work.'] });
  });

  it('never says what was left blank', async () => {
    const ask = vi.fn().mockResolvedValue([{ summary: 'Art graduate ready to start as a barista. No work history, tools, or additional skills were provided', places: [], skills: [] }]);
    expect(await runWizard(parse()!, ask, '')).toMatchObject({ summary: ['Art graduate ready to start as a barista.'] });
  });

  it('offers strengths, and passes on the ones they picked', async () => {
    const ask = vi.fn().mockResolvedValueOnce([{ skills: ['Latte art'], strengths: ['staying calm', 'staying calm', 5] }]).mockResolvedValueOnce([{ summary: 'Known for staying calm', places: [], skills: [] }]);
    expect(await runWizard(parse({ task: 'talents' })!, ask, '')).toEqual({ skills: ['Latte art'], strengths: ['staying calm'] });
    expect(await runWizard(parse({ strengths: ['staying calm'] })!, ask, '')).toMatchObject({ summary: ['Known for staying calm.'] });
    expect(ask.mock.calls[1][1]).toMatchObject({ strengths: ['staying calm'] });
  });

  it('gives the places that worked when one fails, and fails when none did', async () => {
    const request = parse({ task: 'details', places: [place, { ...place, id: 'p2' }] })!;
    const ask = vi.fn().mockResolvedValueOnce([{ tasks: ['Served customers'] }]).mockRejectedValue(new Error('down'));
    expect(await runWizard(request, ask, '')).toMatchObject({ details: [{ id: 'p1' }] });
    await expect(runWizard(request, ask, '')).rejects.toThrow('down');
  });
});
