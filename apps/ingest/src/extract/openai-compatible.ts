/**
 * The model provider for extraction (SFT-61 T-12): any server that speaks the OpenAI-compatible
 * Chat Completions API with `response_format: { type: "json_schema" }`. That covers open-weight
 * models served by OpenRouter, Together, DeepInfra or Groq, and a local Ollama or vLLM
 * (`http://localhost:11434/v1`). Swapping provider = changing these three environment variables:
 *
 *   EXTRACTOR_BASE_URL   e.g. https://openrouter.ai/api/v1  (no trailing /chat/completions)
 *   EXTRACTOR_MODEL      e.g. qwen/qwen3-235b-a22b-2507
 *   EXTRACTOR_API_KEY    the provider's key; may be empty for a local server
 *
 * Swapping to a provider with a different API = replacing THIS file only (it implements
 * `ModelClient`); the pipeline never imports it directly.
 */
import type { ModelClient, ModelRequest } from "./extractor.js";

export interface OpenAICompatibleOptions {
  baseUrl: string;
  model: string;
  apiKey?: string;
  /** Per request, including the model's thinking time. */
  timeoutMs?: number;
  fetch?: typeof fetch;
  /** Waits between attempts when the provider says "slow down"; tests pass a fake. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export const DEFAULT_EXTRACTOR_TIMEOUT_MS = 120_000;

/**
 * A rate limit (429) or an overloaded model (503) is retried, not recorded as a failed page: a
 * free-tier key allows only a few requests a minute, and a crawl sends many in a burst. The
 * wait is what the provider asks for (a `Retry-After` header, or Gemini's `retryDelay` in the
 * body), otherwise 15, 30 then 60 seconds, never more than 60. A daily quota still fails after
 * the last attempt, so a run never waits for hours.
 */
export const RETRY_STATUSES = new Set([429, 503]);
export const MAX_ATTEMPTS = 4;
const MAX_WAIT_MS = 60_000;

export function retryWaitMs(attempt: number, headers: Headers, body: string): number {
  const header = Number(headers.get("retry-after"));
  if (Number.isFinite(header) && header > 0) return Math.min(header * 1000, MAX_WAIT_MS);
  const delay = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body)?.[1];
  if (delay) return Math.min(Math.ceil(Number(delay) * 1000) + 1000, MAX_WAIT_MS);
  return Math.min(15_000 * 2 ** (attempt - 1), MAX_WAIT_MS);
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}

export class ModelRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ModelRequestError";
  }
}

export function createOpenAICompatibleClient(options: OpenAICompatibleOptions): ModelClient {
  const endpoint = options.baseUrl.replace(/\/+$/, "") + "/chat/completions";
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_EXTRACTOR_TIMEOUT_MS;
  const sleep = options.sleep ?? defaultSleep;
  return {
    id: `openai-compatible:${options.model}`,
    async complete(request: ModelRequest, { signal } = {}) {
      let response: Response;
      let body: string;
      for (let attempt = 1; ; attempt++) {
        ({ response, body } = await send());
        if (!RETRY_STATUSES.has(response.status) || attempt >= MAX_ATTEMPTS) break;
        await sleep(retryWaitMs(attempt, response.headers, body), signal);
      }
      return read(response, body);

      async function send(): Promise<{ response: Response; body: string }> {
        const timeout = AbortSignal.timeout(timeoutMs);
        const response = await doFetch(endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
          },
          body: JSON.stringify({
            model: options.model,
            temperature: 0,
            messages: [
              { role: "system", content: request.system },
              { role: "user", content: request.user },
            ],
            response_format: {
              type: "json_schema",
              json_schema: { name: request.schemaName, strict: true, schema: request.schema },
            },
          }),
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        return { response, body: await response.text() };
      }
    },
  };

  function read(response: Response, body: string): string {
    if (!response.ok) {
      // Never echo the request (it carries the key in a header, not the body, but be safe).
      throw new ModelRequestError(
        `Model request failed: HTTP ${response.status} ${body.slice(0, 300)}`,
        response.status,
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      throw new ModelRequestError("Model response was not JSON: " + body.slice(0, 300));
    }
    const content = (parsed as { choices?: Array<{ message?: { content?: unknown } }> })
      .choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      throw new ModelRequestError("Model response had no message content");
    }
    return content;
  }
}

/** The extractor client from the worker's environment, or null when extraction is not set up. */
export function modelClientFromEnv(env: NodeJS.ProcessEnv = process.env): ModelClient | null {
  const baseUrl = env.EXTRACTOR_BASE_URL?.trim();
  const model = env.EXTRACTOR_MODEL?.trim();
  if (!baseUrl || !model) return null;
  return createOpenAICompatibleClient({
    baseUrl,
    model,
    apiKey: env.EXTRACTOR_API_KEY?.trim() || undefined,
  });
}
