import { describe, expect, it } from 'vitest';
import type { Section } from '../../types';
import { addLine, changedWords, endLikeOthers, evenStops, lineKey, moveLine, placeInRole, reviewItems } from '../resumeReview';

const sections = [
  { name: 'Summary', type: 'text', content: 'Calm planner' },
  {
    name: 'Experience',
    type: 'experience',
    content: [
      { company: 'Acme', title: 'Planner', dates: '2021 - Present', description: ['Plan routes', 'Cut delays', 'Train staff'] },
      { company: 'Bolt', title: 'Picker', dates: '2018 - 2020', description: ['Picked orders'] },
    ],
  },
] as unknown as Section[];
const lines = (from: Section[], job = 0) => (from[1].content as { description: string[] }[])[job].description;

describe('reviewItems', () => {
  it('groups lines by job, marks the current one and never sends the employer', () => {
    const items = reviewItems(sections);
    expect(items.map(({ text, role, current }) => [text, role, current])).toEqual([
      ['Calm planner', undefined, undefined],
      ['Plan routes', '1.0', true],
      ['Cut delays', '1.0', true],
      ['Train staff', '1.0', true],
      ['Picked orders', '1.1', false],
    ]);
    expect(JSON.stringify(items)).not.toMatch(/Acme|Bolt/);
  });
});

describe('moveLine', () => {
  it('moves a line to the top of its own job and back again', () => {
    const place = placeInRole(sections, 'Train staff');
    const moved = moveLine(sections, 'Train staff', 0);
    expect(lines(moved)).toEqual(['Train staff', 'Plan routes', 'Cut delays']);
    expect(lines(moved, 1)).toEqual(['Picked orders']);
    expect(lines(moveLine(moved, 'Train staff', place))).toEqual(lines(sections));
  });
});

describe('addLine', () => {
  it('adds to the chosen job only', () => {
    const next = addLine(sections, '1.1', 'Ran stock counts');
    expect(lines(next, 1)).toEqual(['Picked orders', 'Ran stock counts']);
    expect(lines(next)).toEqual(lines(sections));
  });
});

describe('evenStops', () => {
  const even = (texts: string[], fixed: [string, string][] = []) =>
    Object.fromEntries(evenStops(texts.map((text, i) => ({ id: `${i}`, role: '1.0', text })), new Map(fixed)));

  it('follows whatever most lines do', () => {
    expect(even(['One.', 'Two.', 'Three'])).toEqual({ Three: 'Three.' });
    expect(even(['One', 'Two', 'Three.'])).toEqual({ 'Three.': 'Three' });
    expect(even(['One', 'Two'])).toEqual({});
  });

  it('builds on a correction to the same line', () => {
    expect(even(['One.', 'Two.', 'Thre'], [['Thre', 'Three']])).toEqual({ Thre: 'Three.' });
  });
});

describe('endLikeOthers', () => {
  const end = (line: string, ...texts: string[]) => endLikeOthers(texts.map((text, i) => ({ id: `${i}`, role: '1.0', text })), line);

  it('adds or drops the full stop to match', () => {
    expect(end('Trained staff.', 'One', 'Two', 'Three.')).toBe('Trained staff');
    expect(end('Trained staff', 'One.', 'Two.', 'Three')).toBe('Trained staff.');
    expect(end('Trained staff. Ran rotas.', 'One')).toBe('Trained staff. Ran rotas.');
  });
});

describe('changedWords', () => {
  it('shows only the words that differ', () => {
    expect(changedWords('Team recieved an award', 'Team received an award')).toEqual([{ from: 'recieved', to: 'received' }]);
    expect(changedWords('Check the the stock', 'Check the stock')).toEqual([{ from: 'the', to: '' }]);
    expect(changedWords('I manage stock and report varience weekly', 'Manage stock and report variance weekly')).toEqual([
      { from: 'I manage', to: 'Manage' },
      { from: 'varience', to: 'variance' },
    ]);
  });
});

it('lineKey ignores spacing only', () => {
  expect(lineKey(' Plan  routes\n')).toBe('Plan routes');
});
