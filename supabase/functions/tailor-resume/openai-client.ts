import OpenAI from 'npm:openai@4.20.1';
import { PROMPTS } from './prompts.ts';
import type { PromptName } from './tailor.ts';

// One attempt: a reservation buys at most one call per prompt.
const openai = new OpenAI({ apiKey: Deno.env.get('OPENAI_API_KEY')!, maxRetries: 0 });

export const MODEL = 'gpt-6-luna';

// Per call. Hidden reasoning counts too. 80 weak lines come to about 10,000 reply tokens at most.
const MAX_OUTPUT_TOKENS = 16000;

/** The field of each prompt's reply that holds its list. The wizard's replies are kept whole. */
const LIST: Partial<Record<PromptName, string>> = { review: 'items', refine: 'items', fix: 'items', lead: 'leads', job: 'requirements', skills: 'skills', compare: 'pairs' };

// Low effort missed the second slip in a line and gave up on lines it could improve.
const EFFORT = { places: 'low', place: 'low', talents: 'low', write: 'low', review: 'low', refine: 'medium', fix: 'medium', lead: 'low', job: 'low', skills: 'low', compare: 'low' } as const;

export async function askAI(prompt: PromptName, data: object, model = MODEL): Promise<{ list: unknown[]; usage?: any }> {
  const completion = await openai.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: PROMPTS[prompt] },
      { role: 'user', content: JSON.stringify(data) },
    ],
    response_format: { type: 'json_object' },
    max_completion_tokens: MAX_OUTPUT_TOKENS,
    reasoning_effort: EFFORT[prompt],
  } as any); // the pinned SDK's types predate the last two fields

  const usage: any = completion.usage;
  console.log(
    'tailor-resume tokens:',
    `task=${prompt} in=${usage?.prompt_tokens} cached=${usage?.prompt_tokens_details?.cached_tokens ?? 0} out=${usage?.completion_tokens}`
  );

  // A JSON.parse error quotes its input, which is resume text, so it must not reach the logs.
  let list: unknown;
  try {
    const reply = JSON.parse(completion.choices[0]?.message?.content ?? '');
    const field = LIST[prompt];
    list = field ? reply[field] : [reply];
  } catch {
    throw new Error('Unreadable reply');
  }
  if (!Array.isArray(list)) throw new Error('Reply had no list');
  console.log(`tailor-resume ${prompt}: listed=${list.length}`);

  return { list, usage };
}
