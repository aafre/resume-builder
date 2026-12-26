import { describe, it, expect } from 'vitest';
import { cleanEdits, parseRequest } from '../../../supabase/functions/tailor-resume/tailor';

const JOB = 'We need someone to manage stock and train new starters in a busy warehouse.';
const request = (over: Record<string, unknown> = {}) => ({
  job: JOB,
  items: [{ id: 'a', text: 'Looked after stock', context: 'Assistant' }],
  confirmed: [],
  turnstile_token: 'tok',
  ...over,
});
const parse = (over: Record<string, unknown> = {}) => parseRequest(JSON.stringify(request(over)));
const items = (count: number, length: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `i${i}`, text: 'x'.repeat(length) }));

describe('parseRequest', () => {
  it('returns only the known fields, with the job trimmed', () => {
    const parsed = parse({ job: `  ${JOB}  `, email: 'a@b.c', items: [{ id: 'a', text: 'Hi', name: 'Jo' }] });
    expect(parsed).toEqual({ job: JOB, items: [{ id: 'a', text: 'Hi' }], confirmed: [], turnstile_token: 'tok' });
    expect(parse({ turnstile_token: null })?.turnstile_token).toBeNull();
    expect(parse({ confirmed: ['Excel', '  '] })?.confirmed).toEqual(['Excel']);
  });

  it.each([
    ['job of 50', { job: 'j'.repeat(50) }],
    ['job of 8000', { job: 'j'.repeat(8000) }],
    ['80 items', { items: items(80, 1) }],
    ['text of 600', { items: items(1, 600) }],
    ['15000 characters in total', { items: items(25, 600) }],
    ['context of 120', { items: [{ id: 'a', text: 't', context: 'c'.repeat(120) }] }],
    ['20 keywords of 60', { confirmed: Array(20).fill('k'.repeat(60)) }],
  ])('accepts %s', (_, over) => {
    expect(parse(over)).not.toBeNull();
  });

  it.each([
    ['job of 49', { job: `  ${'j'.repeat(49)}  ` }],
    ['job of 8001', { job: 'j'.repeat(8001) }],
    ['missing job', { job: undefined }],
    ['no items', { items: [] }],
    ['81 items', { items: items(81, 1) }],
    ['text of 601', { items: items(1, 601) }],
    ['blank text', { items: [{ id: 'a', text: '  ' }] }],
    ['15001 characters in total', { items: [...items(25, 600), { id: 'z', text: 'x' }] }],
    ['context of 121', { items: [{ id: 'a', text: 't', context: 'c'.repeat(121) }] }],
    ['null item', { items: [null] }],
    ['numeric id', { items: [{ id: 1, text: 't' }] }],
    ['id of 101', { items: [{ id: 'i'.repeat(101), text: 't' }] }],
    ['repeated id', { items: [{ id: 'a', text: 't' }, { id: 'a', text: 'u' }] }],
    ['21 keywords', { confirmed: Array(21).fill('k') }],
    ['keyword of 61', { confirmed: ['k'.repeat(61)] }],
    ['keywords not a list', { confirmed: 'Excel' }],
    ['numeric token', { turnstile_token: 1 }],
  ])('rejects %s', (_, over) => {
    expect(parse(over)).toBeNull();
  });

  it('rejects bodies that are not a JSON object', () => {
    for (const body of ['', 'nope', 'null', '[]', '"job"']) expect(parseRequest(body)).toBeNull();
  });
});

interface Options {
  job?: string;
  confirmed?: string[];
  context?: string;
}

/** Whether a rewrite of `original` survives. */
const keeps = (original: string, text: string, { job = JOB, confirmed = [], context }: Options = {}) =>
  cleanEdits([{ id: 'a', text }], { job, confirmed, items: [{ id: 'a', text: original, context }] }).length === 1;

describe('cleanEdits', () => {
  const request = {
    job: JOB,
    confirmed: [],
    items: [{ id: 'a', text: 'Looked after stock' }, { id: 'b', text: 'Showed new people the job' }],
  };

  it('keeps the first edit per known id, trimmed, and ignores junk', () => {
    const edits = cleanEdits(
      [
        null,
        'text',
        { id: 'zz', text: 'Unknown id' },
        { id: 'a', text: 5 },
        { id: 'a', text: ' Managed stock ' },
        { id: 'a', text: 'Managed the stock again' },
        { id: 'b', text: 'Trained new starters', extra: true },
      ],
      request
    );
    expect(edits).toEqual([{ id: 'a', text: 'Managed stock' }, { id: 'b', text: 'Trained new starters' }]);
  });

  it('drops empty and unchanged text', () => {
    expect(keeps('Looked after stock', '   ')).toBe(false);
    expect(keeps('Looked after stock', ' Looked  after stock ')).toBe(false);
  });

  it('drops text longer than 1.6x the original plus 40 characters', () => {
    const original = 'a'.repeat(100);
    expect(keeps(original, 'b'.repeat(200))).toBe(true);
    expect(keeps(original, 'b'.repeat(201))).toBe(false);
  });

  it.each([
    ['a new count', 'Trained new starters', 'Trained 9 new starters'],
    ['a changed count', 'Trained 9 starters', 'Trained 12 starters'],
    ['a new percentage', 'Cut waste', 'Cut waste by 20%'],
    ['a count turned into a percentage', 'Helped 5 shops', 'Raised sales 5%'],
    ['a count turned into "or more"', 'Trained 10 people', 'Trained 10+ people'],
    ['a count turned into thousands', 'Served 5 sites', 'Served 5k sites'],
  ])('drops %s', (_, original, text) => {
    expect(keeps(original, text)).toBe(false);
  });

  it.each([
    ['a thousands separator', 'Served 1000 customers', 'Supported 1,000 customers'],
    ['a removed separator', 'Served 1,000 customers', 'Supported 1000 customers'],
    ['percent written as a sign', 'Cut waste by 20 per cent', 'Reduced waste by 20%'],
    ['a kept date range', 'Ran the till 2019-2021', 'Operated the till, 2019 to 2021'],
  ])('keeps %s', (_, original, text) => {
    expect(keeps(original, text)).toBe(true);
  });

  it('keeps a formatted number the job also writes', () => {
    expect(keeps('Served 1000 people', 'Served 1,000 customers', { job: 'Serve 1,000 customers a week.' })).toBe(true);
  });

  const TECH =
    'Requirements:\n- Kubernetes\n- Terraform\nExperience with Docker, AWS and Node.js is essential. You will write C++ and .NET services for Salesforce.';

  it.each([
    ['a capitalised tool', 'Deployed services with Docker'],
    ['the same tool in lowercase', 'Deployed services with docker'],
    ['a tool that opens the sentence', 'Docker services deployed'],
    ['a bulleted requirement', 'Deployed services on Kubernetes'],
    ['a bulleted requirement that opens the sentence', 'Terraform services deployed'],
    ['an acronym', 'Deployed services to AWS'],
    ['a dotted name', 'Deployed Node.js services'],
    ['a name with symbols', 'Deployed C++ services'],
    ['a leading-dot name', 'Deployed .NET services'],
    ['an employer named in the job', 'Deployed services for Salesforce'],
  ])('drops %s the person never wrote', (_, text) => {
    expect(keeps('Deployed services', text, { job: TECH })).toBe(false);
  });

  it('allows a job term found in any item, a context or the confirmed list', () => {
    const text = 'Deployed services with Docker';
    expect(keeps('Deployed services', text, { job: TECH, confirmed: ['Docker'] })).toBe(true);
    expect(keeps('Deployed services', text, { job: TECH, context: 'Docker engineer' })).toBe(true);
    const items = [{ id: 'a', text: 'Deployed services' }, { id: 'b', text: 'Built Docker images' }];
    expect(cleanEdits([{ id: 'a', text }], { job: TECH, items, confirmed: [] })).toHaveLength(1);
  });

  it('allows the number inside a confirmed keyword, and only there', () => {
    const job = 'You will keep our ISO 9001 certification current across the site.';
    const options = { job, confirmed: ['ISO 9001'] };
    expect(keeps('Ran audits', 'Ran ISO 9001 audits', options)).toBe(true);
    expect(keeps('Ran audits', 'Ran 9001 audits', options)).toBe(false);
  });

  it.each([
    ['C++ and Node.js already in the resume', 'Wrote c++ and nodejs code', 'Built C++ and Node.js services'],
    ['a plural of a term the person wrote', 'Built an API for AWS', 'Designed APIs on AWS'],
  ])('keeps %s', (_, original, text) => {
    expect(keeps(original, text, { job: `${TECH} We build APIs.` })).toBe(true);
  });

  it.each([
    ['Chinese', '负责部署服务', '使用Docker部署服务', '招聘工程师，要求熟悉Docker，能够独立完成部署工作。'],
    ['Japanese', 'サービスを担当', 'Dockerでサービスを担当', '募集要項：Dockerの経験がある方。サービスの運用を担当していただきます。'],
    ['Korean', '서비스 운영', 'Docker로 서비스 운영', '백엔드 개발자를 모집합니다. 팀에서 Docker를 사용합니다.'],
  ])('drops a tool written without a space in %s text', (_, original, text, job) => {
    expect(keeps(original, text, { job: job.repeat(2) })).toBe(false);
    expect(keeps(`${original} Docker`, text, { job: job.repeat(2) })).toBe(true);
  });

  it('drops a new number written in Arabic-Indic or Devanagari digits', () => {
    expect(keeps('خفضت التكاليف', 'خفضت التكاليف بنسبة ٥٠٪')).toBe(false);
    expect(keeps('लागत घटाई', 'लागत ५०% घटाई')).toBe(false);
    expect(keeps('خفضت التكاليف ٥٠٪', 'قلصت التكاليف ٥٠٪')).toBe(true);
  });

  const PROSE =
    'RESPONSIBILITIES\nManage the stock room. Train new starters and report to the Team Leader.\nYou will manage rotas with the team.\nGathering requirements is part of the job.\nREQUIREMENTS\nThe right person is organised.';

  it.each([
    ['a capital at the start of the line', 'Manage stock and new people'],
    ['a capital after a full stop', 'Looked after stock. Train people new to the job'],
    ['a capital after a markdown marker', '**Manage** the stock'],
    ['words the job only shouts in headings', 'Looked after stock to the requirements'],
    ['a Title Case word the job also writes in lowercase', 'Looked after stock with the team'],
    ["the job's lowercase wording", 'Organised the stock room and rotas'],
  ])('keeps %s', (_, text) => {
    expect(keeps('Looked after stock and new people', text, { job: PROSE })).toBe(true);
  });
});
