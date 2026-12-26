import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { requestTailoring, TailorError } from '../tailor';
import * as analytics from '../../lib/analytics';

vi.mock('../../lib/analytics');
vi.mock('../../utils/turnstile', () => ({ getTurnstileToken: vi.fn().mockResolvedValue('bot-token') }));

const fetchMock = vi.fn();
const reply = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

const request = {
  job: `  ${'j'.repeat(9000)}  `,
  items: [{ id: '0', text: 'Answered tickets', context: 'Duties' }],
  confirmed: ['y'.repeat(61), ...Array.from({ length: 25 }, (_, i) => `skill ${i}`)],
  accessToken: 'session-token',
};

describe('requestTailoring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('posts the contract body, capped, with the session and bot-check tokens', async () => {
    reply(200, { success: true, edits: [] });

    await expect(requestTailoring(request)).resolves.toEqual([]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/functions/v1/tailor-resume');
    expect(init.headers.Authorization).toBe('Bearer session-token');
    const body = JSON.parse(init.body);
    expect(body).toEqual({
      job: 'j'.repeat(8000),
      items: request.items,
      confirmed: request.confirmed.slice(1, 21),
      turnstile_token: 'bot-token',
    });
  });

  it('returns only well-formed edits for items that were sent', async () => {
    reply(200, {
      success: true,
      edits: [{ id: '0', text: 'Resolved tickets' }, { id: '5', text: 'Other' }, { id: '0', text: ' ' }, null],
    });

    await expect(requestTailoring(request)).resolves.toEqual([{ id: '0', text: 'Resolved tickets' }]);
  });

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

    const error = await requestTailoring(request).catch((e) => e);

    expect(error).toBeInstanceOf(TailorError);
    expect(error).toMatchObject({ code, message: 'Server says no' });
    expect(analytics.trackTailorCompleted).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, code })
    );
  });

  it.each([
    ['a non-JSON reply', () => reply(502, '<html>Bad gateway</html>'), 'failed'],
    ['a network error', () => fetchMock.mockRejectedValue(new TypeError('Failed to fetch')), 'failed'],
    ['success without edits', () => reply(200, { success: true }), 'failed'],
    ['a gateway 401', () => reply(401, { msg: 'Invalid JWT' }), 'auth'],
  ])('maps %s to %s', async (_name, arrange, code) => {
    arrange();

    await expect(requestTailoring(request)).rejects.toMatchObject({ code });
  });
});
