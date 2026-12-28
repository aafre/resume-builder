import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { requestJobMatch, requestRefine, requestReview, TailorError } from '../tailor';
import * as analytics from '../../lib/analytics';

vi.mock('../../lib/analytics');
vi.mock('../../utils/turnstile', () => ({ getTurnstileToken: vi.fn().mockResolvedValue('bot-token') }));

const fetchMock = vi.fn();
const reply = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

const items = [{ id: '0', text: 'Answered tickets', context: 'Duties' }];
const none = { items: [], fixes: [], leads: [], skills: [] };
const review = () => requestReview({ items, accessToken: 'session-token' });
const match = () => requestJobMatch({ job: 'Support agent wanted.', items, accessToken: 'session-token' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('requestRefine', () => {
  const refine = () => requestRefine({ item: items[0], samples: ['Led a team'], spelling: 'UK', accessToken: 'session-token' });
  const better = { id: '0', verdict: 'rewrite', why: '', question: null, text: 'Resolved tickets' };

  it('sends one line and returns its suggestion', async () => {
    reply(200, { success: true, items: [{ ...better, id: 'other' }, better] });
    await expect(refine()).resolves.toEqual(better);
    expect(sentBody()).toEqual({ task: 'refine', items, samples: ['Led a team'], spelling: 'UK', turnstile_token: 'bot-token' });
  });

  it('returns null when nothing usable came back', async () => {
    reply(200, { success: true, items: [{ ...better, text: ' ' }] });
    await expect(refine()).resolves.toBeNull();
  });
});

describe('requestReview', () => {
  it('posts the items with the session and bot-check tokens, answers and terms capped', async () => {
    reply(200, { success: true, ...none });
    const answered = { id: '1', text: '', answer: 'a'.repeat(400), term: 't'.repeat(80) };

    await expect(
      requestReview({ items: [...items, answered], accessToken: 'session-token' })
    ).resolves.toEqual(none);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/functions/v1/tailor-resume');
    expect(init.headers.Authorization).toBe('Bearer session-token');
    expect(sentBody()).toEqual({
      task: 'review',
      skills: [],
      items: [...items, { id: '1', text: '', answer: 'a'.repeat(300), term: 't'.repeat(60) }],
      turnstile_token: 'bot-token',
    });
  });

  it('sends the job, samples, roles and whether a job is current, capped', async () => {
    reply(200, { success: true, ...none });
    const line = { ...items[0], current: true, role: 'r'.repeat(200) };

    await requestReview({
      items: [line],
      job: `  ${'j'.repeat(9000)}  `,
      samples: ['s'.repeat(700), 'b', 'c', 'd'],
      accessToken: 'session-token',
    });

    expect(sentBody()).toEqual({
      task: 'review',
      skills: [],
      job: 'j'.repeat(8000),
      samples: ['s'.repeat(600), 'b', 'c'],
      items: [{ ...line, role: 'r'.repeat(120) }],
      turnstile_token: 'bot-token',
    });
  });

  it('leaves a blank job out', async () => {
    reply(200, { success: true, ...none });

    await requestReview({ items, job: '   ', accessToken: 'session-token' });

    expect(sentBody()).not.toHaveProperty('job');
  });

  it('returns only well-formed fixes and leads for items that were sent', async () => {
    const fix = { id: '0', kind: 'typo', text: 'Answered tickets daily' };
    const lead = { line: '0', why: 'Shows volume' };
    reply(200, {
      success: true,
      items: [],
      fixes: [fix, { ...fix, id: '5' }, { ...fix, kind: 'style' }, { ...fix, text: '' }, null],
      leads: [lead, { ...lead, line: '5' }, { line: '0' }, null],
      skills: [],
    });

    await expect(review()).resolves.toEqual({ ...none, fixes: [fix], leads: [lead] });
  });

  it('sends skill lists and returns only well-formed changes to them', async () => {
    const skills = [{ id: 's', name: 'Skills', skills: ['Excel', 'MS Excel'] }];
    const add = { action: 'add', list: 's', name: 'Zendesk', line: '0', same: null, why: '' };
    const remove = { action: 'remove', list: 's', name: 'MS Excel', line: null, same: 'Excel', why: '' };
    reply(200, {
      success: true,
      ...none,
      skills: [add, { ...add, line: null }, { ...add, list: 'x' }, remove, { ...remove, same: null }, { ...remove, name: '' }, null],
    });

    await expect(requestReview({ items, skills, accessToken: 'session-token' })).resolves.toEqual({ ...none, skills: [add, remove] });
    expect(sentBody().skills).toEqual(skills);
  });

  it('returns only well-formed suggestions for items that were sent', async () => {
    const rewrite = { id: '0', verdict: 'rewrite', why: '', question: null, text: 'Resolved tickets' };
    const ask = { id: '0', verdict: 'ask', why: '', question: 'How many?', text: null };
    reply(200, {
      success: true,
      ...none,
      items: [rewrite, { ...rewrite, id: '5' }, { ...rewrite, text: ' ' }, { ...ask, question: null }, ask, null],
    });

    await expect(review()).resolves.toEqual({ ...none, items: [rewrite, ask] });
    expect(analytics.trackTailorCompleted).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'review', results: 2, success: true })
    );
  });
});

describe('requestJobMatch', () => {
  it('posts the job trimmed and capped', async () => {
    reply(200, { success: true, requirements: [] });

    await requestJobMatch({ job: `  ${'j'.repeat(9000)}  `, items, accessToken: 'session-token' });

    expect(sentBody()).toEqual({ task: 'job', job: 'j'.repeat(8000), items, turnstile_token: 'bot-token' });
  });

  it('returns only well-formed requirements', async () => {
    const need = { term: 'Zendesk', must: true, status: 'shown', line: '0', question: null };
    reply(200, { success: true, requirements: [need, { ...need, term: '' }, { ...need, status: 'no' }, null] });

    await expect(match()).resolves.toEqual([need]);
  });
});

describe('failures', () => {
  it.each([
    [400, 'invalid'],
    [401, 'auth'],
    [403, 'bot_check'],
    [429, 'limit_user'],
    [429, 'limit_ip'],
    [503, 'busy'],
    [502, 'failed'],
  ])('rejects a %i %s reply with that code and the server message', async (status, code) => {
    reply(status, { success: false, code, error: 'Server says no' });

    const error = await review().catch((e) => e);

    expect(error).toBeInstanceOf(TailorError);
    expect(error).toMatchObject({ code, message: 'Server says no' });
    expect(analytics.trackTailorCompleted).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, code })
    );
  });

  it.each([
    ['a non-JSON reply', () => reply(502, '<html>Bad gateway</html>'), 'failed'],
    ['a network error', () => fetchMock.mockRejectedValue(new TypeError('Failed to fetch')), 'failed'],
    ['success without a list', () => reply(200, { success: true }), 'failed'],
    ['a gateway 401', () => reply(401, { msg: 'Invalid JWT' }), 'auth'],
  ])('maps %s to %s', async (_name, arrange, code) => {
    arrange();

    await expect(match()).rejects.toMatchObject({ code });
  });
});
