import assert from "node:assert/strict";
import test from "node:test";
import type { ModelRequest } from "./extractor.js";
import {
  MAX_ATTEMPTS,
  ModelRequestError,
  createOpenAICompatibleClient,
  retryWaitMs,
} from "./openai-compatible.js";

// A rate limit or an overloaded model is waited out, not recorded as a failed page.
const request: ModelRequest = { system: "s", user: "u", schema: {}, schemaName: "x" };
const ok = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: '{"a":1}' } }] }), {
    status: 200,
  });
const limited = (body = "{}", headers: Record<string, string> = {}) =>
  new Response(body, { status: 429, headers });

function client(responses: Array<() => Response>) {
  const waits: number[] = [];
  let calls = 0;
  const c = createOpenAICompatibleClient({
    baseUrl: "https://model.example/v1",
    model: "m",
    fetch: async () => {
      const next = responses[Math.min(calls, responses.length - 1)];
      calls++;
      if (!next) throw new Error("no response");
      return next();
    },
    sleep: async (ms) => {
      waits.push(ms);
    },
  });
  return { c, waits, calls: () => calls };
}

test("a 429 is retried after the wait, then the answer is returned", async () => {
  const { c, waits, calls } = client([() => limited(), () => limited(), ok]);
  assert.equal(await c.complete(request), '{"a":1}');
  assert.equal(calls(), 3);
  assert.deepEqual(waits, [15_000, 30_000]);
});

test("an overloaded model (503) is retried too", async () => {
  const { c, calls } = client([() => new Response("{}", { status: 503 }), ok]);
  assert.equal(await c.complete(request), '{"a":1}');
  assert.equal(calls(), 2);
});

test("it gives up after the last attempt, with the provider's status", async () => {
  const { c, calls } = client([() => limited()]);
  await assert.rejects(c.complete(request), (error: unknown) => {
    assert.ok(error instanceof ModelRequestError);
    assert.equal(error.status, 429);
    return true;
  });
  assert.equal(calls(), MAX_ATTEMPTS);
});

test("other errors are not retried", async () => {
  const { c, calls } = client([() => new Response("bad schema", { status: 400 }), ok]);
  await assert.rejects(c.complete(request));
  assert.equal(calls(), 1);
});

test("the wait is what the provider asks for, capped at a minute", () => {
  const none = new Headers();
  assert.equal(retryWaitMs(1, new Headers({ "retry-after": "7" }), ""), 7_000);
  assert.equal(retryWaitMs(1, none, '{"retryDelay": "23s"}'), 24_000);
  assert.equal(retryWaitMs(1, none, '{"retryDelay":"300s"}'), 60_000);
  assert.deepEqual(
    [1, 2, 3, 4].map((attempt) => retryWaitMs(attempt, none, "")),
    [15_000, 30_000, 60_000, 60_000],
  );
});
