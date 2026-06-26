import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

function makeRequest(body: unknown) {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const validBody = {
  model: "openai/gpt-4o-mini",
  temperature: 0.6,
  messages: [
    { role: "system", content: "You are Sprout, a concise supportive coach." },
    { role: "user", content: "Reply with exactly: ok" },
  ],
};

function mockUpstream(status: number, json: unknown) {
  return vi.fn(async () =>
    new Response(JSON.stringify(json), {
      status,
      headers: { "Content-Type": "application/json" },
    })
  );
}

describe("POST /api/chat", () => {
  beforeEach(() => {
    process.env.GITHUB_MODELS_API_KEY = "test-token";
    process.env.GITHUB_TOKEN = "";
    process.env.GH_TOKEN = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("returns the assistant content on success", async () => {
    const fetchMock = mockUpstream(200, {
      model: "openai/gpt-4o-mini",
      choices: [{ message: { role: "assistant", content: "ok" } }],
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(makeRequest(validBody));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.content).toBe("ok");

    // The token must be sent to the documented endpoint, never to the client.
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://models.github.ai/inference/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-token"
    );
    // And the response body must not contain the token.
    expect(JSON.stringify(data)).not.toContain("test-token");
  });

  it("returns 500 with no token configured (and never leaks env)", async () => {
    process.env.GITHUB_MODELS_API_KEY = "";
    const fetchMock = mockUpstream(200, {});
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(500);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 400 for a malformed request body", async () => {
    const res = await POST(makeRequest({ model: "", temperature: 0.6, messages: [] }));
    expect(res.status).toBe(400);
  });

  it("maps a 401 auth failure to a friendly error", async () => {
    vi.stubGlobal("fetch", mockUpstream(401, { message: "Bad credentials" }));
    const res = await POST(makeRequest(validBody));
    const data = await res.json();
    expect(res.status).toBe(401);
    expect(data.error).toMatch(/Authentication/i);
  });

  it("maps a 429 rate limit to a friendly error", async () => {
    vi.stubGlobal("fetch", mockUpstream(429, { message: "Too many" }));
    const res = await POST(makeRequest(validBody));
    const data = await res.json();
    expect(res.status).toBe(429);
    expect(data.error).toMatch(/Rate limit/i);
  });

  it("returns 502 for an unexpected upstream response shape", async () => {
    vi.stubGlobal("fetch", mockUpstream(200, { unexpected: true }));
    const res = await POST(makeRequest(validBody));
    const data = await res.json();
    expect(res.status).toBe(502);
    expect(data.error).toMatch(/upstream|unexpected|provider/i);
  });
});
