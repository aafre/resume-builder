import { expect, it } from 'vitest';
import { baseRequest, buildResume, newPlace, NO_ANSWERS, placeRequest, withoutCut, yearsWorked, type Answers, type Place } from '../resumeWizard';

const make = (over: Partial<Place>): Place => ({ ...newPlace(NO_ANSWERS, 'Cashier', 'job'), ...over });
const answers = (over: Partial<Answers>): Answers => ({ ...NO_ANSWERS, goal: 'Barista', ...over });
const names = (a: Answers) => buildResume(a).map((s) => s.name);

it('never sends the school, the place or anything with contact details', () => {
  const sent = JSON.stringify([
    baseRequest(answers({ school: 'Riverside', course: 'mail sam@example.com' })),
    placeRequest(make({ where: 'Corner Shop', about: 'call 07700 900123', tasks: ['Ran the till', 'See www.example.com'] })),
  ]);
  expect(sent).toContain('Ran the till');
  expect(sent).not.toMatch(/Riverside|Corner|example|07700/);
});

it('keeps what was not sent on the finished page', () => {
  const a = answers({ places: [make({ id: 'p1', tasks: ['Ran the till', 'Built www.example.com'] })], skills: ['Till', 'socket.io'] });
  const page = buildResume(a, { summary: 'Hi.', places: [{ id: 'p1', lines: ['Ran a till'] }], skills: ['Till'] });
  expect(page[2].content).toMatchObject([{ description: ['Ran a till', 'Built www.example.com'] }]);
  expect(page[3].content).toEqual(['Till', 'socket.io']);
});

it('uses their own words for a place AI wrote nothing for', () => {
  const page = buildResume(answers({ places: [make({ id: 'p1', tasks: ['Ran the till'] })] }), { summary: '', places: [], skills: [] });
  expect(page[2].content).toMatchObject([{ description: ['Ran the till'] }]);
});

it('puts work first for someone with years of it, newest job on top', () => {
  const a = answers({ course: 'Art', places: [make({ id: 'p1', title: 'Old', when: '2010 - 2015' }), make({ id: 'p2', title: 'New', when: '2015 to now' }), make({ id: 'p3', title: 'Chess', kind: 'activity' })] });
  expect(yearsWorked(a)).toBeGreaterThan(10);
  expect(names(a)).toEqual(['Professional Summary', 'Experience', 'Projects and Activities', 'Skills', 'Education']);
  expect(buildResume(a)[1].content).toMatchObject([{ title: 'New' }, { title: 'Old' }]);
  expect(names(answers({}))).toEqual(['Professional Summary', 'Education', 'Experience', 'Skills']);
});

it('takes out crossed-out lines and nothing else', () => {
  const page = buildResume(answers({ places: [make({ id: 'p1', tasks: ['One', 'Two'] })], skills: ['A', 'B'] }));
  const left = withoutCut(page, ['Experience/0/0', 'Skills/0/1', 'Professional Summary/0/0']);
  expect(left.map((s) => s.content)).toMatchObject(['', [], [{ title: 'Cashier', description: ['Two'] }], ['A']]);
});
