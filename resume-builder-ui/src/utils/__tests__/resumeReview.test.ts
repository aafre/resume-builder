import { describe, expect, it } from 'vitest';
import type { Section } from '../../types';
import { addLine, applyChange, changedWords, endLikeOthers, evenStops, lineKey, moveLine, placeInRole, reviewItems, swapLines, type Change } from '../resumeReview';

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

describe('swapLines', () => {
  const doubled = addLine(addLine(sections, '1.0', 'Ran rotas'), '1.1', 'Ran rotas');
  const swap = { id: '1.1.1', before: 'Did rotas', after: 'Ran rotas' };

  it('takes back the line in its own place, not an identical one elsewhere', () => {
    const { sections: next, matched } = swapLines(doubled, [swap], true);
    expect(lines(next, 1)).toEqual(['Picked orders', 'Did rotas']);
    expect(lines(next)).toContain('Ran rotas');
    expect(matched).toEqual([swap]);
  });

  it('finds a line that has moved and skips one that is gone', () => {
    const gone = { id: '1.0.0', before: 'x', after: 'No such line' };
    const { sections: next, matched } = swapLines(doubled, [{ ...swap, id: '9.9.9' }, gone], true);
    expect(lines(next)).toContain('Did rotas');
    expect(matched).toHaveLength(1);
  });
});

it('takes back only the added copy of a line', () => {
  const change = { kind: 'add', role: '1.0', line: 'Plan routes', term: 'Routes' } as const;
  const added = applyChange(sections, change)!.sections;
  expect(lines(applyChange(added, change, true)!.sections)).toEqual(lines(sections));
});

it('leaves a moved line alone once the person has moved it again', () => {
  const job = (description: string[]) =>
    [{ name: 'Experience', type: 'experience', content: [{ company: 'Acme', title: 'Planner', dates: '', description }] }] as unknown as Section[];
  const change = { kind: 'move' as const, line: 'C', from: 2 };
  expect(applyChange(job(['C', 'A', 'B']), change, true)?.sections).toEqual(job(['A', 'B', 'C']));
  expect(applyChange(job(['A', 'C', 'B']), change, true)).toBeNull();
});

describe('undo when another line reads the same', () => {
  const job = (...description: string[]) =>
    [{ name: 'Experience', type: 'experience', content: [{ company: 'Acme', title: 'Planner', dates: '', description }] }] as unknown as Section[];
  const texts = (sections: Section[]) => (sections[0].content as { description: string[] }[])[0].description;

  it('leaves it alone once the rewritten line has been edited', () => {
    const lines = [{ id: '0.0.1', before: 'Responsible for training', after: 'Trained staff' }];
    const made = applyChange(job('Trained staff', 'Responsible for training'), { kind: 'rewrite', lines })!;
    expect(applyChange(job('Trained staff', 'My own words'), made.change, true)).toBeNull();
    expect(texts(applyChange(made.sections, made.change, true)!.sections)).toEqual(['Trained staff', 'Responsible for training']);
    expect(texts(applyChange(job('New line', 'Trained staff', 'Trained staff'), made.change, true)!.sections)).toContain('Trained staff');
  });

  it('leaves it alone once the added line has been edited', () => {
    const made = applyChange(job('Trained staff'), { kind: 'add', role: '0.0', line: 'Trained staff', term: 'training' })!;
    expect(texts(applyChange(made.sections, made.change, true)!.sections)).toEqual(['Trained staff']);
    expect(applyChange(job('Trained staff', 'My own words'), made.change, true)).toBeNull();
    expect(applyChange(job('Trained staff'), made.change, true)).toBeNull();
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

describe('skill changes', () => {
  const lists = (...skills: string[][]) =>
    skills.map((content) => ({ name: 'Skills', type: 'inline-list', content })) as unknown as Section[];
  const contents = (sections?: Section[]) => sections?.map(({ content }) => content);

  it('changes the list it was meant for when two share a name, and takes it back', () => {
    const start = lists(['SQL'], ['Excel', 'MS Excel']);
    const added = applyChange(start, { kind: 'skill', action: 'add', section: '1', list: 'Skills', names: ['Kafka'] })!;
    expect(contents(added.sections)).toEqual([['SQL'], ['Excel', 'MS Excel', 'Kafka']]);
    const removed = applyChange(added.sections, { kind: 'skill', action: 'remove', section: '1', list: 'Skills', names: ['MS Excel'] })!;
    expect(contents(removed.sections)).toEqual([['SQL'], ['Excel', 'Kafka']]);
    expect(contents(applyChange(removed.sections, removed.change, true)?.sections)).toEqual(contents(added.sections));
  });

  it('adds to an empty list, and stays out once the person typed the skill', () => {
    const add: Change = { kind: 'skill', action: 'add', section: '0', list: 'Skills', names: ['Kafka'] };
    expect(contents(applyChange(lists([]), add)?.sections)).toEqual([['Kafka']]);
    expect(applyChange(lists(['Kafka']), add)).toBeNull();
    expect(applyChange(lists(['SQL']), add, true)).toBeNull();
  });

  it('adds several at once, and takes back only the ones it added', () => {
    const made = applyChange(lists(['Go']), { kind: 'skill', action: 'add', section: '0', list: 'Skills', names: ['Python', 'Go', 'Rust'] })!;
    expect(contents(made.sections)).toEqual([['Go', 'Python', 'Rust']]);
    expect(contents(applyChange(made.sections, made.change, true)?.sections)).toEqual([['Go']]);
  });
});

describe('adding a line outside a job', () => {
  const start = [
    { name: 'Summary', type: 'text', content: 'Keen analyst.' },
    { name: 'Projects', type: 'bulleted-list', content: ['Mapped cycle lanes'] },
  ] as Section[];

  it.each([
    ['0', 'Keen analyst. Knows SQL.'],
    ['1', ['Mapped cycle lanes', 'Knows SQL.']],
  ])('adds to section %s and takes it back', (role, content) => {
    const made = applyChange(start, { kind: 'add', role, line: 'Knows SQL.', term: 'SQL' })!;
    expect(made.sections[Number(role)].content).toEqual(content);
    expect(applyChange(made.sections, made.change, true)?.sections).toEqual(start);
  });
});
