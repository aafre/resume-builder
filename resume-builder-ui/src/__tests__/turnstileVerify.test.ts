import { describe, it, expect, vi, afterEach } from 'vitest';
import { checkTurnstileToken, verifyTurnstileToken } from '../../../supabase/functions/parse-resume/utils/turnstile';

const reply = (body: string) => vi.fn().mockResolvedValue(new Response(body));
const verify = (token: string | null) => verifyTurnstileToken(token, 'secret', '203.0.113.7');

describe('verifyTurnstileToken, as parse-resume uses it', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rejects a missing token without calling Cloudflare', async () => {
    const fetchMock = reply('{"success":true}');
    vi.stubGlobal('fetch', fetchMock);
    expect(await verify(null)).toBe(false);
    expect(await verify('')).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('follows the siteverify answer and sends secret, token and ip', async () => {
    const fetchMock = reply('{"success":true}');
    vi.stubGlobal('fetch', fetchMock);
    expect(await verify('tok')).toBe(true);
    expect(String(fetchMock.mock.calls[0][1].body)).toBe('secret=secret&response=tok&remoteip=203.0.113.7');

    vi.stubGlobal('fetch', reply('{"success":false,"error-codes":["invalid-input-response"]}'));
    expect(await verify('tok')).toBe(false);
  });

  it('fails open when Cloudflare cannot be reached or replies with junk', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await verify('tok')).toBe(true);
    vi.stubGlobal('fetch', reply('<html>502</html>'));
    expect(await verify('tok')).toBe(true);
  });
});

describe('checkTurnstileToken', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('tells a rejection apart from an outage', async () => {
    const check = (token: string | null) => checkTurnstileToken(token, 'secret', null);

    vi.stubGlobal('fetch', reply('{"success":true}'));
    expect(await check('tok')).toBe('ok');
    expect(await check(null)).toBe('rejected');
    vi.stubGlobal('fetch', reply('{"success":false}'));
    expect(await check('tok')).toBe('rejected');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await check('tok')).toBe('unreachable');
  });
});
