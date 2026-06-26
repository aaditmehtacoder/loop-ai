import { describe, expect, it } from "vitest";
import {
  API_VERSION,
  GITHUB_MODELS_ENDPOINT,
  ValidationError,
  buildUpstreamRequest,
  extractAssistantMessage,
  friendlyUpstreamError,
  parseChatPayload,
  resolveToken,
  type ChatRequestBody,
} from "./githubModels";

const validBody: ChatRequestBody = {
  model: "openai/gpt-4o-mini",
  temperature: 0.6,
  messages: [
    { role: "system", content: "You are Sprout, a concise supportive coach." },
    { role: "user", content: "Hello" },
  ],
};

describe("buildUpstreamRequest", () => {
  it("targets the documented endpoint with POST", () => {
    const { url, init } = buildUpstreamRequest("tok_abc", validBody);
    expect(url).toBe(GITHUB_MODELS_ENDPOINT);
    expect(init.method).toBe("POST");
  });

  it("sets every required header including the bearer token", () => {
    const { init } = buildUpstreamRequest("tok_abc", validBody);
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer tok_abc");
    expect(headers.Accept).toBe("application/vnd.github+json");
    expect(headers["X-GitHub-Api-Version"]).toBe(API_VERSION);
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("serializes the exact JSON body", () => {
    const { init } = buildUpstreamRequest("tok_abc", validBody);
    expect(JSON.parse(init.body as string)).toEqual(validBody);
  });
});

describe("resolveToken", () => {
  it("prefers GITHUB_MODELS_API_KEY first", () => {
    expect(
      resolveToken({
        GITHUB_MODELS_API_KEY: "primary",
        GITHUB_TOKEN: "second",
        GH_TOKEN: "third",
      } as NodeJS.ProcessEnv)
    ).toBe("primary");
  });

  it("falls back through GITHUB_TOKEN then GH_TOKEN", () => {
    expect(
      resolveToken({ GITHUB_TOKEN: "second", GH_TOKEN: "third" } as NodeJS.ProcessEnv)
    ).toBe("second");
    expect(resolveToken({ GH_TOKEN: "third" } as NodeJS.ProcessEnv)).toBe(
      "third"
    );
  });

  it("ignores blank values and returns null when none set", () => {
    expect(
      resolveToken({ GITHUB_MODELS_API_KEY: "   " } as NodeJS.ProcessEnv)
    ).toBeNull();
    expect(resolveToken({} as NodeJS.ProcessEnv)).toBeNull();
  });
});

describe("parseChatPayload", () => {
  it("accepts and normalizes a valid payload", () => {
    expect(parseChatPayload(validBody)).toEqual(validBody);
  });

  it("rejects a non-object body", () => {
    expect(() => parseChatPayload(null)).toThrow(ValidationError);
    expect(() => parseChatPayload("nope")).toThrow(ValidationError);
  });

  it("rejects a missing or empty model", () => {
    expect(() => parseChatPayload({ ...validBody, model: "" })).toThrow(
      ValidationError
    );
  });

  it("rejects out-of-range temperature", () => {
    expect(() => parseChatPayload({ ...validBody, temperature: 5 })).toThrow(
      ValidationError
    );
    expect(() =>
      parseChatPayload({ ...validBody, temperature: "hot" })
    ).toThrow(ValidationError);
  });

  it("rejects an empty messages array", () => {
    expect(() => parseChatPayload({ ...validBody, messages: [] })).toThrow(
      ValidationError
    );
  });

  it("rejects a message with an invalid role", () => {
    expect(() =>
      parseChatPayload({
        ...validBody,
        messages: [{ role: "robot", content: "hi" }],
      })
    ).toThrow(ValidationError);
  });

  it("rejects a message with empty content", () => {
    expect(() =>
      parseChatPayload({
        ...validBody,
        messages: [{ role: "user", content: "" }],
      })
    ).toThrow(ValidationError);
  });
});

describe("extractAssistantMessage", () => {
  it("reads the first choice's message content", () => {
    const payload = {
      model: "openai/gpt-4o-mini",
      choices: [{ message: { role: "assistant", content: "ok" } }],
    };
    expect(extractAssistantMessage(payload)).toEqual({
      content: "ok",
      model: "openai/gpt-4o-mini",
    });
  });

  it("throws on missing choices", () => {
    expect(() => extractAssistantMessage({})).toThrow(ValidationError);
    expect(() => extractAssistantMessage({ choices: [] })).toThrow(
      ValidationError
    );
  });

  it("throws when content is not a string", () => {
    expect(() =>
      extractAssistantMessage({ choices: [{ message: { content: 42 } }] })
    ).toThrow(ValidationError);
  });
});

describe("friendlyUpstreamError", () => {
  it("maps known statuses to actionable copy", () => {
    expect(friendlyUpstreamError(401)).toMatch(/Authentication/i);
    expect(friendlyUpstreamError(403)).toMatch(/forbidden/i);
    expect(friendlyUpstreamError(429)).toMatch(/Rate limit/i);
    expect(friendlyUpstreamError(500)).toMatch(/unexpected/i);
  });
});
