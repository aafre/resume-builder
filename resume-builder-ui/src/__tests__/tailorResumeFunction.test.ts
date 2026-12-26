import { describe, it, expect } from 'vitest';
import { cleanRequirements, cleanReview, parseRequest, type TailorItem } from '../../../supabase/functions/tailor-resume/tailor';

const JOB = 'We need someone to manage stock and train new starters in a busy warehouse.';
const request = (over: Record<string, unknown> = {}) => ({
  task: 'review',
  items: [{ id: 'a', text: 'Looked after stock', context: 'Assistant' }],
  turnstile_token: 'tok',
  ...over,
});
const parse = (over: Record<string, unknown> = {}) => parseRequest(JSON.stringify(request(over)));
const jobParse = (over: Record<string, unknown> = {}) => parse({ task: 'job', job: JOB, ...over });
const items = (count: number, length: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `i${i}`, text: 'x'.repeat(length) }));
const one = (over: Record<string, unknown>) => ({ items: [{ id: 'a', text: 't', ...over }] });

describe('parseRequest', () => {
  it('returns only the known fields of a review', () => {
    const sent = { id: 'a', text: 'Hi', answer: 'Said hello', term: 'greeting', name: 'Jo' };
    expect(parse({ job: JOB, email: 'a@b.c', items: [sent] })).toEqual({
      task: 'review',
      items: [{ id: 'a', text: 'Hi', answer: 'Said hello', term: 'greeting' }],
      turnstile_token: 'tok',
    });
    expect(parse({ turnstile_token: null })?.turnstile_token).toBeNull();
  });

  it('returns a job request with the job trimmed and no answers or terms', () => {
    const sent = { id: 'a', text: 'Hi', context: 'Clerk', answer: 'Said hello', term: 'greeting' };
    expect(jobParse({ job: `  ${JOB}  `, items: [sent] })).toEqual({
      task: 'job',
      job: JOB,
      items: [{ id: 'a', text: 'Hi', context: 'Clerk' }],
      turnstile_token: 'tok',
    });
  });

  it('takes empty text in a review only when there is an answer', () => {
    expect(parse(one({ text: '  ', answer: 'Counted stock' }))?.items[0].text).toBe('');
    expect(parse(one({ text: '', answer: '  ' }))).toBeNull();
    expect(parse(one({ text: '' }))).toBeNull();
    expect(jobParse(one({ text: '', answer: 'Counted stock' }))).toBeNull();
  });

  it.each([
    ['80 items', { items: items(80, 1) }],
    ['text of 600', { items: items(1, 600) }],
    ['15000 characters in total', { items: items(25, 600) }],
    ['context of 120', one({ context: 'c'.repeat(120) })],
    ['answer of 300', one({ answer: 'a'.repeat(300) })],
    ['term of 60', one({ term: 't'.repeat(60) })],
  ])('accepts %s', (_, over) => {
    expect(parse(over)).not.toBeNull();
  });

  it('accepts a job of 50 to 8000 characters', () => {
    expect(jobParse({ job: 'j'.repeat(50) })).not.toBeNull();
    expect(jobParse({ job: 'j'.repeat(8000) })).not.toBeNull();
  });

  it.each([
    ['job of 49', { task: 'job', job: `  ${'j'.repeat(49)}  ` }],
    ['job of 8001', { task: 'job', job: 'j'.repeat(8001) }],
    ['missing job', { task: 'job' }],
    ['no task', { task: undefined, job: JOB }],
    ['an unknown task', { task: 'tailor', job: JOB }],
    ['no items', { items: [] }],
    ['81 items', { items: items(81, 1) }],
    ['text of 601', { items: items(1, 601) }],
    ['blank text', one({ text: '  ' })],
    ['numeric text', one({ text: 1 })],
    ['15001 characters in total', { items: [...items(25, 600), { id: 'z', text: 'x' }] }],
    ['context of 121', one({ context: 'c'.repeat(121) })],
    ['answer of 301', one({ answer: 'a'.repeat(301) })],
    ['numeric answer', one({ answer: 3 })],
    ['term of 61', one({ term: 't'.repeat(61) })],
    ['null item', { items: [null] }],
    ['numeric id', one({ id: 1 })],
    ['id of 101', one({ id: 'i'.repeat(101) })],
    ['repeated id', { items: [{ id: 'a', text: 't' }, { id: 'a', text: 'u' }] }],
    ['numeric token', { turnstile_token: 1 }],
  ])('rejects %s', (_, over) => {
    expect(parse(over)).toBeNull();
  });

  it('rejects bodies that are not a JSON object', () => {
    for (const body of ['', 'nope', 'null', '[]', '"job"']) expect(parseRequest(body)).toBeNull();
  });
});

const item = (text: string, over: Partial<TailorItem> = {}): TailorItem => ({ id: 'a', text, ...over });
const rewrite = (text: string) => ({ id: 'a', verdict: 'rewrite', why: 'Too long.', question: null, text });
const ask = (question: unknown, text: string | null = null) => ({ id: 'a', verdict: 'ask', why: 'Vague.', question, text });

/** Whether a rewrite of `original` survives. */
const keeps = (original: string, text: string, over: Partial<TailorItem> = {}) =>
  cleanReview([rewrite(text)], [item(original, over)]).length === 1;

describe('cleanReview', () => {
  const WORDY = 'Was involved in the process of making sure that releases went out on time each month';

  it('keeps the first entry per known id and ignores junk', () => {
    const lines = [item(WORDY), { id: 'b', text: 'Worked on various tasks in the warehouse' }];
    const reply = [
      null,
      'text',
      { id: 'zz', verdict: 'rewrite', text: 'Delivered releases' },
      { id: 'a', verdict: 'rewrite', why: 'Long.', question: 'Why?', text: ' Delivered monthly releases on time ', x: 1 },
      { id: 'a', verdict: 'rewrite', text: 'Shipped releases' },
      { id: 'b', verdict: 'ask', why: 7, question: ' Which tasks? ', text: null },
    ];
    expect(cleanReview(reply, lines)).toEqual([
      { id: 'a', verdict: 'rewrite', why: 'Long.', question: null, text: 'Delivered monthly releases on time' },
      { id: 'b', verdict: 'ask', why: '', question: 'Which tasks?', text: null },
    ]);
  });

  it('drops strong and unknown verdicts, and rewrites with no text', () => {
    const lines = [item(WORDY)];
    expect(cleanReview([{ ...rewrite('Shipped releases'), verdict: 'strong' }], lines)).toEqual([]);
    expect(cleanReview([{ ...rewrite('Shipped releases'), verdict: 'maybe' }], lines)).toEqual([]);
    expect(cleanReview([{ ...ask('What changed?'), verdict: 'maybe' }], lines)).toEqual([]);
    expect(cleanReview([{ ...rewrite(''), text: null }], lines)).toEqual([]);
    expect(keeps(WORDY, `  ${WORDY}  `, { answer: 'monthly' })).toBe(false);
  });

  it('drops a rewrite too long to send back', () => {
    expect(keeps('', 'a'.repeat(600), { answer: 'x' })).toBe(true);
    expect(keeps('', 'a'.repeat(601), { answer: 'x' })).toBe(false);
  });

  it.each([
    ['a new count', 'Was responsible for the training of new starters', 'Trained 9 new starters'],
    ['a changed count', 'Was responsible for the training of 9 starters', 'Trained 12 starters'],
    ['a count turned into a percentage', 'Was involved in helping out 5 shops', 'Helped 5%'],
    ['a new tool', 'Was responsible for deploying all of the services', 'Deployed services with Docker'],
    ['a new acronym', 'Was responsible for deploying all of the services', 'Deployed services to AWS'],
    ['a new dotted name', 'Was responsible for deploying all of the services', 'Deployed node.js services'],
    ['a new capitalised word mid-sentence', 'Was responsible for looking after all of the accounts', 'Managed accounts in Salesforce'],
  ])('drops %s', (_, original, text) => {
    expect(keeps(original, text)).toBe(false);
  });

  it.each([
    ['the text', 'Was responsible for deploying services with Docker and 9 scripts', 'Deployed Docker services and 9 scripts', {}],
    ['the context', 'Was responsible for deploying all of the services', 'Deployed services with Docker', { context: 'Docker engineer' }],
    ['the answer', 'Deployed services', 'Deployed 9 services with Docker', { answer: 'docker, 9 of them' }],
    ['the term', 'Deployed services', 'Deployed services, keeping ISO 9001 certification', { answer: 'kept us certified', term: 'ISO 9001' }],
  ])('takes numbers and names found in %s', (_, original, text, over) => {
    expect(keeps(original, text, over)).toBe(true);
  });

  it.each([
    ['a thousands separator', 'Was responsible for the serving of 1000 customers', 'Served 1,000 customers'],
    ['percent written as a sign', 'Was responsible for cutting of waste by 20 per cent', 'Cut waste by 20%'],
    ['capitals that open a sentence or a markdown line', 'Was responsible for the keeping of stock', '**Kept** stock. Looked after it'],
  ])('keeps %s', (_, original, text) => {
    expect(keeps(original, text)).toBe(true);
  });

  it.each([
    ['a synonym', 'Designed a pipeline that serves trading data into risk systems', 'Designed a pipeline serving trading data to risk systems'],
    ['a comma', 'Improved speed, scale, and reliability of jobs', 'Improved speed, scale and reliability of jobs'],
    ['one added word', 'Validated ingested data, ensuring integrity and compliance', 'Validated ingested data, ensuring data integrity and compliance'],
    ['the same words in another order', 'Each week I counted the stock', 'I counted the stock each week'],
    ['a small change in Chinese', '负责部署公司的内部服务', '负责部署公司内部的服务'],
  ])('drops %s', (_, original, text) => {
    expect(keeps(original, text)).toBe(false);
    expect(keeps(original, text, { answer: original })).toBe(true);
  });

  it.each([
    ['a clearly shorter line', 'Was responsible for managing the stock', 'Responsible for managing stock'],
    ['three or more new words', 'Worked on the stock', 'Counted and reordered the stock'],
    ['a rewritten Chinese line', '负责部署服务的工作', '独立部署并维护服务'],
  ])('keeps %s', (_, original, text) => {
    expect(keeps(original, text)).toBe(true);
  });

  it('writes a new line from an answer alone', () => {
    const over = { answer: 'booked about 30 appointments a day', term: 'book appointments' };
    expect(keeps('', 'Booked about 30 appointments a day', over)).toBe(true);
    expect(keeps('', 'Booked about 50 appointments a day', over)).toBe(false);
  });

  it('keeps a question, with its tighter line only if that line holds up', () => {
    const lines = [item(WORDY)];
    const [good] = cleanReview([ask('What changed?', 'Delivered monthly releases on time')], lines);
    expect(good).toMatchObject({ verdict: 'ask', question: 'What changed?', text: 'Delivered monthly releases on time' });
    const [bad] = cleanReview([ask('What changed?', 'Delivered 40 releases')], lines);
    expect(bad).toMatchObject({ verdict: 'ask', question: 'What changed?', text: null });
  });

  it.each([
    ['no question', ask(null, 'Delivered monthly releases on time')],
    ['a blank question', ask('  ')],
    ['a question suggesting a figure', ask('Was it about 20% faster?')],
  ])('drops an ask with %s', (_, entry) => {
    expect(cleanReview([entry], [item(WORDY)])).toEqual([]);
  });

  it('does not ask again about an answered line', () => {
    expect(cleanReview([ask('What changed?')], [item(WORDY, { answer: 'fewer late releases' })])).toEqual([]);
  });
});

describe('cleanRequirements', () => {
  const job =
    'Staff Nurse. Essential: NMC  registration, IV cannulation, NEWS2,\nclear handover using SBAR. Desirable: mentoring students.';
  const lines = [item('Registered nurse (NMC) since 2019')];
  const need = (term: string, over: Record<string, unknown> = {}) => ({
    term,
    must: true,
    status: 'missing',
    line: null,
    question: 'Have you done this?',
    ...over,
  });
  const clean = (...raw: unknown[]) => cleanRequirements(raw, { job, items: lines });

  it('keeps a term the job names, whatever its case or spacing', () => {
    expect(clean(need(' nmc registration '), need('Clear Handover'), need('news2'))).toEqual([
      need('nmc registration'),
      need('Clear Handover'),
      need('news2'),
    ]);
  });

  it('drops junk, repeats, terms the job does not name and terms too long to send back', () => {
    const long = 'x'.repeat(61);
    const reply = [
      null,
      need('tissue viability'),
      need('IV cannulation', { status: 'maybe' }),
      need('IV cannulation'),
      need('iv  CANNULATION'),
      need(''),
      { status: 'missing' },
    ];
    expect(clean(...reply)).toEqual([need('IV cannulation')]);
    expect(cleanRequirements([need(long)], { job: long, items: lines })).toEqual([]);
  });

  it('forgets an unknown line, and does not call a term shown without one', () => {
    expect(
      clean(
        need('NMC registration', { status: 'shown', line: 'a', question: 'Sure?' }),
        need('NEWS2', { status: 'shown', line: 'zz', question: null }),
        need('SBAR', { status: 'partly', line: 'zz', must: 'yes' }),
        need('mentoring students', { line: 'a', question: 4 })
      )
    ).toEqual([
      need('NMC registration', { status: 'shown', line: 'a', question: null }),
      need('NEWS2', { question: null }),
      need('SBAR', { status: 'partly', must: false }),
      need('mentoring students', { question: null }),
    ]);
  });
});
