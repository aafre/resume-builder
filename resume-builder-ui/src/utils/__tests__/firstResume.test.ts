import { expect, it } from 'vitest';
import { buildFirstResume, NO_ANSWERS, startRequest, type Done } from '../firstResume';

const done = (over: Partial<Done>): Done => ({ id: 'd1', kind: 'job', title: 'Cashier', where: '', when: '', notes: 'ran the till', ...over });

it('never sends a note with contact details, and keeps it on the resume as typed', () => {
  const answers = { ...NO_ANSWERS, goal: 'Barista', done: [done({}), done({ id: 'd2', notes: 'call 07700 900123 for my boss' })] };
  expect(startRequest(answers).items.map((i) => i.id)).toEqual(['d1']);
  const experience = buildFirstResume(answers, [{ id: 'd1', lines: ['Ran the till'] }])[2];
  expect(experience.content).toMatchObject([{ description: ['Ran the till'] }, { description: ['call 07700 900123 for my boss'] }]);
});

it('puts clubs and projects under Activities, and leaves it out when there are none', () => {
  const names = (list: Done[]) => buildFirstResume({ ...NO_ANSWERS, done: list }, []).map((s) => s.name);
  expect(names([done({})])).toEqual(['Professional Summary', 'Education', 'Experience', 'Skills']);
  expect(names([done({ kind: 'club' })])).toContain('Activities');
});
