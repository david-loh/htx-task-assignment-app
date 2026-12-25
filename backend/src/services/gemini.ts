import { z } from 'zod';
import { env } from '../config/env.js';
import { normalizeSkillName, uniqueSkillNames } from '../domain/skillNames.js';
import { skillGenerationPrompt } from '../prompts/skillGeneration.js';

export class GenerationError extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean,
    readonly status?: number,
    readonly retryAfterMs?: number
  ) {
    super(code);
  }
}

const MAX_SKILLS = 5;

function responseJsonSchema(taskCount: number) {
  // Gemini may return [] for an ambiguous title. Only non-empty results can be saved.
  const result = z.strictObject({
    id: z.int().min(1).max(taskCount),
    skills: z.array(z.string()).max(MAX_SKILLS),
  });
  const schema = z.toJSONSchema(z.strictObject({ results: z.array(result).length(taskCount) }));
  delete schema.$schema;
  return schema;
}

const skillName = z
  .string()
  .regex(/^[\p{L}\p{M}\p{N}\p{Zs}+#&./()'-]+$/u)
  .regex(/\p{L}/u)
  .transform(normalizeSkillName)
  .pipe(z.string().max(100));
const resultSchema = z.strictObject({
  id: z.number().int(),
  skills: z.array(skillName).min(1).max(MAX_SKILLS),
});

function parseResults(text: string, tasks: { id: number }[], existingSkills: string[]) {
  const { results } = z.object({ results: z.array(z.unknown()) }).parse(JSON.parse(text));
  const existingSkillsByKey = uniqueSkillNames(existingSkills);
  const skills = new Map<number, string[]>();
  // Count all occurrences before validation. Even a malformed duplicate makes an ID ambiguous.
  tasks.forEach((task, index) => {
    const matches = results.filter((row) => (row as { id?: unknown } | null)?.id === index + 1);
    if (matches.length !== 1) return;
    const result = resultSchema.safeParse(matches[0]);
    if (!result.success) return;
    // Use the list of existing skills sent with this batch so saving one title cannot affect its peers.
    const proposed = uniqueSkillNames(result.data.skills);
    const known = [...proposed.keys()].flatMap((key) => existingSkillsByKey.get(key) ?? []);
    skills.set(task.id, known.length ? known : [...proposed.values()]);
  });
  return skills;
}

function retryDelay(value: string | null): number | undefined {
  if (!value) return undefined;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

/** Map request-local IDs back to task IDs. Missing entries indicate invalid results. */
export async function generateSkills(
  tasks: { id: number; title: string }[],
  existingSkills: string[],
  signal?: AbortSignal
): Promise<Map<number, string[]>> {
  const { GEMINI_MODEL: model, GEMINI_API_KEY: key } = env;
  if (!model || !key) throw new GenerationError('missing_config', false);
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new GenerationError('invalid_config', false);

  const input = {
    existingSkills,
    tasks: tasks.map(({ title }, index) => ({ id: index + 1, title })),
  };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const timeout = AbortSignal.timeout(30_000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: skillGenerationPrompt }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: responseJsonSchema(tasks.length),
          maxOutputTokens: 4096,
        },
      }),
    });
    if (!response.ok) {
      const { status } = response;
      const retryable = status === 408 || status === 429 || status >= 500;
      throw new GenerationError(
        'provider_error',
        retryable,
        status,
        retryDelay(response.headers.get('retry-after'))
      );
    }

    const body = await response.json();
    const candidate = body?.candidates?.[0];
    if (body?.promptFeedback?.blockReason || candidate?.finishReason !== 'STOP') {
      throw new GenerationError('incomplete_response', false);
    }
    const text = candidate.content?.parts?.[0]?.text;
    if (typeof text !== 'string') throw new GenerationError('invalid_response', false);
    return parseResults(text, tasks, existingSkills);
  } catch (error) {
    // Never propagate provider content or credentials into application logs.
    if (error instanceof GenerationError) throw error;
    if (signal?.aborted) throw new GenerationError('aborted', true);
    if (timeout.aborted || (error instanceof Error && error.name === 'TimeoutError')) {
      throw new GenerationError('timeout', true);
    }
    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      throw new GenerationError('invalid_response', false);
    }
    throw new GenerationError('network', true);
  }
}
