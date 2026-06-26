/**
 * GitHub Models integration — pure, server-only helpers.
 *
 * Nothing in this module touches the browser. The token is read from the
 * environment and only ever attached to the outbound request. It is never
 * returned to a caller, never logged, and never serialized into a response.
 */

export const GITHUB_MODELS_ENDPOINT =
  "https://models.github.ai/inference/chat/completions";

export const API_VERSION = "2022-11-28";

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface ChatRequestBody {
  model: string;
  temperature: number;
  messages: ChatMessage[];
}

/** Models exposed in the UI selector. Keep in sync with the client list. */
export const AVAILABLE_MODELS = [
  "openai/gpt-4o-mini",
  "openai/gpt-4o",
  "meta/Llama-3.3-70B-Instruct",
  "microsoft/Phi-3.5-mini-instruct",
  "mistral-ai/Mistral-Nemo",
] as const;

export const DEFAULT_MODEL: (typeof AVAILABLE_MODELS)[number] = "openai/gpt-4o-mini";

/**
 * Resolve the token from the environment, checking the documented variables in
 * order. Returns null when none is configured so the caller can return a clean
 * 500 instead of leaking a stack trace.
 */
export function resolveToken(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const candidates = [
    env.GITHUB_MODELS_API_KEY,
    env.GITHUB_TOKEN,
    env.GH_TOKEN,
  ];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

export interface UpstreamRequest {
  url: string;
  init: RequestInit;
}

/**
 * Build the exact fetch call for GitHub Models. This is the unit-tested core:
 * given a token and a validated body, it returns the URL + RequestInit with the
 * required endpoint, headers, and JSON body.
 */
export function buildUpstreamRequest(
  token: string,
  body: ChatRequestBody
): UpstreamRequest {
  return {
    url: GITHUB_MODELS_ENDPOINT,
    init: {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": API_VERSION,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  };
}

export class ValidationError extends Error {}

const MAX_MESSAGES = 100;
const MAX_CONTENT_CHARS = 24_000;
const VALID_ROLES: ReadonlySet<string> = new Set([
  "system",
  "user",
  "assistant",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validate and normalize an untrusted request payload coming from the browser.
 * Throws ValidationError (mapped to HTTP 400) on any malformed shape.
 */
export function parseChatPayload(input: unknown): ChatRequestBody {
  if (!isRecord(input)) {
    throw new ValidationError("Request body must be a JSON object.");
  }

  const { model, temperature, messages } = input;

  if (typeof model !== "string" || model.trim().length === 0) {
    throw new ValidationError("`model` is required and must be a string.");
  }

  if (
    typeof temperature !== "number" ||
    Number.isNaN(temperature) ||
    temperature < 0 ||
    temperature > 2
  ) {
    throw new ValidationError("`temperature` must be a number between 0 and 2.");
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    throw new ValidationError("`messages` must be a non-empty array.");
  }

  if (messages.length > MAX_MESSAGES) {
    throw new ValidationError(
      `"messages" may not exceed ${MAX_MESSAGES} items.`
    );
  }

  const normalized: ChatMessage[] = messages.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new ValidationError(`Message at index ${index} must be an object.`);
    }
    const { role, content } = raw;
    if (typeof role !== "string" || !VALID_ROLES.has(role)) {
      throw new ValidationError(
        `Message at index ${index} has an invalid role.`
      );
    }
    if (typeof content !== "string" || content.length === 0) {
      throw new ValidationError(
        `Message at index ${index} must have non-empty string content.`
      );
    }
    if (content.length > MAX_CONTENT_CHARS) {
      throw new ValidationError(
        `Message at index ${index} exceeds ${MAX_CONTENT_CHARS} characters.`
      );
    }
    return { role: role as ChatRole, content };
  });

  return {
    model: model.trim(),
    temperature,
    messages: normalized,
  };
}

export interface AssistantResult {
  content: string;
  model?: string;
}

/**
 * Extract the assistant reply from an upstream JSON payload. Throws
 * ValidationError when the shape is not what GitHub Models documents, so the
 * route can return a friendly "unexpected response" error.
 */
export function extractAssistantMessage(payload: unknown): AssistantResult {
  if (!isRecord(payload)) {
    throw new ValidationError("Upstream returned a non-object response.");
  }
  const choices = payload.choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new ValidationError("Upstream response had no choices.");
  }
  const first = choices[0];
  if (!isRecord(first) || !isRecord(first.message)) {
    throw new ValidationError("Upstream choice was missing a message.");
  }
  const content = first.message.content;
  if (typeof content !== "string") {
    throw new ValidationError("Upstream message content was not a string.");
  }
  const model = typeof payload.model === "string" ? payload.model : undefined;
  return { content, model };
}

/** Map an upstream HTTP status to a friendly, user-facing message. */
export function friendlyUpstreamError(status: number): string {
  switch (status) {
    case 401:
      return "Authentication failed. Check that your GitHub token is valid and has Models access.";
    case 403:
      return "Access forbidden. Your token may lack the `models` permission or you hit a usage policy.";
    case 429:
      return "Rate limit reached. Wait a moment and try again.";
    default:
      return `The model provider returned an unexpected error (HTTP ${status}).`;
  }
}
