/**
 * First resume (task "start"): turns someone's rough notes into resume lines.
 * Resume review (task "review"): rewrites or asks about weak lines, corrects slips and picks
 * each job's first line. With skill lists, it also suggests skills to add or remove. Refine (task "refine"): tries to rewrite every line sent. Job match (task "job"): checks a job description against the resume.
 *
 * auth > size and shape > Turnstile > reserve_ai_call > OpenAI > checks on the reply
 *
 * Everything before OpenAI fails closed. Never log resume or job text.
 */

import { createClient } from 'npm:@supabase/supabase-js@2.38.0';
import { checkTurnstileToken } from '../parse-resume/utils/turnstile.ts';
import { askAI } from './openai-client.ts';
import { ERRORS, parseRequest, runTask, type TailorErrorCode } from './tailor.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-client-info, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Real requests are far under. Every field at its cap in a 3-byte script would be over,
// and is refused.
const MAX_BODY_BYTES = 128 * 1024;
const MAX_PER_USER_PER_DAY = 40;
const MAX_PER_IP_PER_DAY = 60;
const MAX_SITE_PER_DAY = 500;

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });

const fail = (code: TailorErrorCode, status: number = ERRORS[code][0]) =>
  respond(status, { success: false, code, error: ERRORS[code][1] });

// Reads the whole body before any early response (see drainBody in parse-resume).
// Returns null when it is over the limit, keeping none of the excess.
async function readBody(req: Request): Promise<string | null> {
  const chunks: BlobPart[] = [];
  let size = 0;
  if (req.body) {
    for await (const chunk of req.body) {
      size += chunk.byteLength;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    }
  }
  return size > MAX_BODY_BYTES ? null : new Blob(chunks).text();
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS });

  try {
    const body = await readBody(req);
    if (req.method !== 'POST') return fail('invalid', 405);

    const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return fail('auth');
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );
    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);
    if (authError || !user) return fail('auth');

    const request = body === null ? null : parseRequest(body);
    if (!request) return fail('invalid');

    const ip =
      req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || null;

    const secret = Deno.env.get('TURNSTILE_SECRET');
    if (!secret) {
      console.error('TURNSTILE_SECRET not set');
      return fail('busy');
    }
    const human = await checkTurnstileToken(request.turnstile_token, secret, ip);
    if (human !== 'ok') return fail(human === 'rejected' ? 'bot_check' : 'busy');

    // A reservation is spent even if OpenAI then fails. A NULL cap would switch it off.
    const { data: slot, error: reserveError } = await supabaseAdmin.rpc('reserve_ai_call', {
      p_fn: 'tailor-resume',
      p_user_id: user.id,
      p_ip: ip,
      p_user_cap: MAX_PER_USER_PER_DAY,
      p_ip_cap: MAX_PER_IP_PER_DAY,
      p_site_cap: MAX_SITE_PER_DAY,
    });
    if (reserveError || slot !== 'ok') {
      console.warn('reserve_ai_call refused:', reserveError?.message ?? slot);
      if (reserveError) return fail('busy');
      return fail(slot === 'user' ? 'limit_user' : slot === 'ip' ? 'limit_ip' : 'busy');
    }

    try {
      const result = await runTask(request, async (prompt, data) => (await askAI(prompt, data)).list);
      const counts = Object.entries(result).map(([name, list]) => `${name}=${list.length}`);
      console.log(`tailor-resume kept: ${counts.join(' ')}`);
      return respond(200, { success: true, ...result });
    } catch (error) {
      // Name and status only: messages can quote the reply.
      const status = (error as any)?.status;
      console.error('tailor-resume AI call failed:', status ?? (error as Error).name);
      // 429 is a spend limit, no credit or a rate limit: trying again now will not help.
      return fail(status === 429 ? 'busy' : 'failed');
    }
  } catch (error) {
    console.error('tailor-resume unexpected error:', (error as Error).name);
    return fail('busy');
  }
});
