/**
 * Resume Parser Edge Function
 * AI-powered resume parsing backend using OpenAI gpt-6-luna
 *
 * Flow:
 * 1. Authenticate user via JWT
 * 2. Calculate file hash (SHA-256) for caching
 * 3. Check cache (DB lookup by hash) - return if hit
 * 4. Validate file (type, size, magic numbers)
 * 5. Extract text (PDF/DOCX)
 * 6. Reject files with no readable text (scans); the AI's confidence score catches non-resumes
 * 7. Call OpenAI gpt-6-luna
 * 8. Validate response schema
 * 9. Convert to YAML
 * 10. Cache in DB
 * 11. Return YAML to frontend
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'npm:@supabase/supabase-js@2.38.0';

// Utilities
import { calculateSHA256 } from './utils/hash.ts';
import { hasReadableText } from './utils/clean-text.ts';
import { convertToYAML } from './utils/yaml-converter.ts';
import { validateFile } from './utils/file-validator.ts';
import { findMissingLines, matchInlineLayout } from './utils/source-check.ts';
import { verifyTurnstileToken } from './utils/turnstile.ts';

// Extractors
import { extractTextFromPDF } from './extractors/pdf-extractor.ts';
import { extractTextFromDOCX } from './extractors/docx-extractor.ts';

// AI Integration
import { MODEL, parseResumeWithAI } from './ai/openai-client.ts';
import { validateResumeSchema } from './ai/validator.ts';

// CORS headers for browser access
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-client-info, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const FN_NAME = 'parse-resume';
const PARSER_VERSION = 'v4'; // part of the parse cache key
const MAX_PER_USER_PER_DAY = 10;
const MAX_PER_IP_PER_DAY = 20;
const MAX_BODY_BYTES = 11 * 1024 * 1024; // 10 MB file limit + multipart overhead
const RATE_LIMIT_MESSAGE =
  "You've imported several resumes today. Try again tomorrow, or edit your current resume in the editor.";
const TURNSTILE_ERROR_MESSAGE = "Couldn't verify your browser, please refresh and try again";

function getClientIp(req: Request): string | null {
  const cf = req.headers.get('cf-connecting-ip');
  if (cf) return cf;
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return null;
}

// Fail open: any error here must never block a legitimate user, just log it.
async function isRateLimited(
  supabaseAdmin: ReturnType<typeof createClient>,
  userId: string,
  ip: string | null
): Promise<boolean> {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const userCountPromise = supabaseAdmin
      .from('ai_usage')
      .select('id', { count: 'exact', head: true })
      .eq('fn', FN_NAME)
      .eq('user_id', userId)
      .gte('created_at', since);

    const ipCountPromise = ip
      ? supabaseAdmin
          .from('ai_usage')
          .select('id', { count: 'exact', head: true })
          .eq('fn', FN_NAME)
          .eq('ip', ip)
          .gte('created_at', since)
      : null;

    const [userResult, ipResult] = await Promise.all([
      userCountPromise,
      ipCountPromise ?? Promise.resolve({ count: 0, error: null }),
    ]);

    if (userResult.error || ipResult.error) {
      console.error('ai_usage count check failed, failing open:', userResult.error || ipResult.error);
      return false;
    }

    return (userResult.count ?? 0) >= MAX_PER_USER_PER_DAY || (ipResult.count ?? 0) >= MAX_PER_IP_PER_DAY;
  } catch (error) {
    console.error('ai_usage count check threw, failing open:', error);
    return false;
  }
}

// Records an import attempt for rate-limiting, then opportunistically purges old rows.
// Never throws - usage tracking must not break a successful response.
async function recordUsage(
  supabaseAdmin: ReturnType<typeof createClient>,
  userId: string,
  ip: string | null
): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from('ai_usage').insert({ fn: FN_NAME, user_id: userId, ip });
    if (error) {
      console.error('ai_usage insert failed (non-fatal):', error);
    }

    // ponytail: 1-in-10 chance keeps cleanup cheap without a cron job; fine at this volume.
    if (Math.random() < 0.1) {
      const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { error: purgeError } = await supabaseAdmin.from('ai_usage').delete().lt('created_at', cutoff);
      if (purgeError) {
        console.error('ai_usage purge failed (non-fatal):', purgeError);
      }
    }
  } catch (error) {
    console.error('ai_usage recordUsage threw (non-fatal):', error);
  }
}

// Early responses must consume the whole body first: responding while the client
// is still uploading leaves the fetch hanging (the response never arrives) - verified
// on the edge runtime, where even a partial read + cancel still hangs the client.
// Streams and discards chunks (O(chunk) memory, no multipart parse); total time is
// bounded by the platform's wall-clock limit.
async function drainBody(req: Request): Promise<void> {
  try {
    if (req.body) for await (const _chunk of req.body) { /* discard */ }
  } catch (error) {
    console.warn('Draining request body failed:', error);
  }
}

/**
 * Main Edge Function handler
 */
serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS });
  }

  // Only accept POST
  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ success: false, error: 'Method not allowed' }),
      {
        status: 405,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      }
    );
  }

  try {
    // === 1. Authenticate user ===
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing Authorization header' }),
        {
          status: 401,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    const token = authHeader.replace('Bearer ', '');
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;

    // Supabase automatically injects SUPABASE_SERVICE_ROLE_KEY into edge function runtime
    // This is the service_role key from Dashboard → Settings → API
    // No need to manually set this secret - it's always available
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Create admin client for both auth validation and cache operations
    // Service role key automatically available in edge function environment
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    // Verify the user's JWT using admin client
    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      console.error('❌ Auth failed:', authError?.message || 'No user');
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid or expired token' }),
        {
          status: 401,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    const userId = user.id;
    console.log('✅ Authenticated user:', userId);

    // === 2. Reject oversized bodies before parsing them ===
    const contentLength = Number(req.headers.get('content-length'));
    if (contentLength > MAX_BODY_BYTES) {
      await drainBody(req);
      return new Response(
        JSON.stringify({ success: false, error: 'File too large (max 10MB)' }),
        {
          status: 413,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    // === 2a. Rate limit: cap daily imports per user and per IP ===
    const clientIp = getClientIp(req);
    if (await isRateLimited(supabaseAdmin, userId, clientIp)) {
      console.warn('Rate limit hit for user', userId, 'ip', clientIp);
      await drainBody(req);
      return new Response(
        JSON.stringify({ success: false, error: RATE_LIMIT_MESSAGE }),
        {
          status: 429,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    // Parse multipart form data (only once the caller is under the cap)
    const formData = await req.formData();
    const file = formData.get('file') as File;

    if (!file) {
      return new Response(
        JSON.stringify({ success: false, error: 'No file provided' }),
        {
          status: 400,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    console.log('File uploaded:', file.name, file.type, file.size, 'bytes');

    // === 2b. Verify Turnstile token (bot check) ===
    // Skipped (fail-open) until TURNSTILE_SECRET is set, so deploying this
    // code before the owner sets the secret never breaks imports. Once set,
    // a missing/invalid token is rejected before any hashing/extraction/AI work.
    const turnstileSecret = Deno.env.get('TURNSTILE_SECRET');
    if (turnstileSecret) {
      const turnstileToken = formData.get('turnstile_token') as string | null;
      const verified = await verifyTurnstileToken(turnstileToken, turnstileSecret, clientIp);
      if (!verified) {
        console.warn('Turnstile verification failed for user', userId, 'ip', clientIp);
        return new Response(
          JSON.stringify({ success: false, error: TURNSTILE_ERROR_MESSAGE }),
          {
            status: 403,
            headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
          }
        );
      }
    } else {
      console.warn('TURNSTILE_SECRET not set - skipping Turnstile verification');
    }

    // === 3. Calculate file hash for caching ===
    const fileBuffer = await file.arrayBuffer();
    // Bump PARSER_VERSION when extraction, the prompt or the model changes, or old results keep being served
    const fileHash = await calculateSHA256(
      await new Blob([fileBuffer, PARSER_VERSION]).arrayBuffer()
    );
    console.log('File hash:', fileHash);

    // === 4. Check cache (by hash) - using admin client for global deduplication ===
    const { data: cached } = await supabaseAdmin
      .from('parsed_resumes')
      .select('parsed_yaml, confidence_score, warnings, created_at')
      .eq('file_hash', fileHash)
      .gt('expires_at', new Date().toISOString()) // Not expired
      .single();

    if (cached) {
      console.log('Cache hit! Returning cached result.');
      await recordUsage(supabaseAdmin, userId, clientIp);

      // Hallucination check for cached results
      const cachedWarnings = [...(cached.warnings || [])];
      if (cached.confidence_score < 0.9) {
        cachedWarnings.push(
          'AI-generated content: Please carefully review all details for accuracy.'
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          yaml: cached.parsed_yaml,
          confidence: cached.confidence_score,
          warnings: cachedWarnings,
          cached: true,
          cached_at: cached.created_at,
          ui_message: {
            title: 'Resume Imported Successfully',
            description:
              'Please review your details carefully. AI-generated content may contain inaccuracies.',
            type: cached.confidence_score >= 0.9 ? 'success' : 'warning',
          },
        }),
        {
          status: 200,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    console.log('Cache miss. Proceeding with parsing...');

    // === 5. Validate file (type, size, magic numbers) ===
    const validation = await validateFile(file);
    if (!validation.valid) {
      return new Response(
        JSON.stringify({ success: false, error: validation.error }),
        {
          status: 400,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    console.log('File validated:', validation.fileType);

    // === 6. Extract text ===
    let rawText: string;
    try {
      if (validation.fileType === 'pdf') {
        rawText = await extractTextFromPDF(fileBuffer);
      } else if (validation.fileType === 'docx') {
        rawText = await extractTextFromDOCX(fileBuffer);
      } else {
        throw new Error('Unsupported file type');
      }

      console.log('Text extracted:', rawText.length, 'characters');
    } catch (error) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `Text extraction failed: ${error.message}`,
        }),
        {
          status: 500,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    // === 7. Scans and photos have no text to read ===
    if (!hasReadableText(rawText)) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            "We couldn't find any text in this file. It may be a scan or a photo. Please upload a PDF or DOCX with text you can select.",
        }),
        {
          status: 400,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    // === 8. Parse with AI ===
    // Counted before the call: rejected and failed files cost money too
    await recordUsage(supabaseAdmin, userId, clientIp);
    let aiResult;
    try {
      aiResult = await parseResumeWithAI(rawText);
      console.log('AI parsing complete. Confidence:', aiResult.confidence);
    } catch (error) {
      console.error('AI parsing failed:', error.message);
      return new Response(
        JSON.stringify({
          success: false,
          error: "We couldn't process this resume just now. Please try again.",
        }),
        {
          status: 500,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    // === 9. Confidence check ===
    if (aiResult.confidence < 0.6) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            'Low confidence: File may not be a valid resume or is poorly formatted. Please try a different file.',
          confidence: aiResult.confidence,
          warnings: aiResult.warnings,
        }),
        {
          status: 400,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    // === 10. Validate schema ===
    const schemaValidation = validateResumeSchema(aiResult.json);
    if (!schemaValidation.valid) {
      console.error('Schema validation failed:', schemaValidation.errors);
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Parsing failed validation. Please try a different resume or contact support.',
          validation_errors: schemaValidation.errors,
        }),
        {
          status: 500,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    console.log('Schema validation passed');

    matchInlineLayout(rawText, aiResult.json.sections);

    // Tell the user what the AI seems to have left out. Log the count only, never resume text.
    const missing = findMissingLines(rawText, aiResult.json);
    console.log('Source lines missing from output:', missing.length);
    const missingWarning = missing.length
      ? [
          `These lines may not have been imported: ${missing
            .slice(0, 3)
            .map((line) => `"${line.length > 80 ? line.slice(0, 80) + '…' : line}"`)
            .join(', ')}${missing.length > 3 ? ` and ${missing.length - 3} more` : ''}.`,
        ]
      : [];

    // Merge AI warnings with validator warnings
    const combinedWarnings = [
      ...missingWarning,
      ...aiResult.warnings,
      ...schemaValidation.warnings
    ];

    // === 11. Convert to YAML ===
    let yamlOutput: string;
    try {
      yamlOutput = convertToYAML(aiResult.json);
      console.log('Converted to YAML:', yamlOutput.length, 'characters');
    } catch (error) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `YAML conversion failed: ${error.message}`,
        }),
        {
          status: 500,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    // === 12. Cache result - using admin client for global cache ===
    const { error: cacheError } = await supabaseAdmin.from('parsed_resumes').insert({
      user_id: userId,
      file_hash: fileHash,
      file_name: file.name,
      file_size: file.size,
      file_type: validation.fileType,
      raw_text: rawText,
      parsed_yaml: yamlOutput,
      parsed_json: aiResult.json,
      confidence_score: aiResult.confidence,
      warnings: combinedWarnings,
      openai_model: MODEL,
    });

    if (cacheError) {
      // Handle race condition: another request might have cached it while we were parsing
      if (cacheError.code === '23505') {
        console.log('Cache insert race condition - another request cached this file concurrently');
        // Non-fatal: the cache entry exists, which is what we wanted
      } else {
        console.error('Cache insert failed (non-fatal):', cacheError);
      }
      // Continue anyway - caching failure shouldn't block response
    } else {
      console.log('Result cached successfully');
    }

    // === 13. Hallucination Check ===
    // Add warning about AI-generated content that should be reviewed
    const hallucination_warning =
      'AI-generated content: Please carefully review all details for accuracy.';

    const allWarnings = [...combinedWarnings];
    if (aiResult.confidence < 0.9) {
      allWarnings.push(hallucination_warning);
    }

    // === 14. Return YAML ===
    return new Response(
      JSON.stringify({
        success: true,
        yaml: yamlOutput,
        confidence: aiResult.confidence,
        warnings: allWarnings,
        cached: false,
        file_info: {
          name: file.name,
          size: file.size,
          type: validation.fileType,
        },
        // UI should display: "Resume Imported Successfully - Please review your details"
        ui_message: {
          title: 'Resume Imported Successfully',
          description: 'Please review your details carefully. AI-generated content may contain inaccuracies.',
          type: aiResult.confidence >= 0.9 ? 'success' : 'warning',
        },
      }),
      {
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('Unexpected error:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Internal server error',
        details: error.message,
      }),
      {
        status: 500,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      }
    );
  }
});
