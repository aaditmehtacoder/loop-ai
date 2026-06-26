import { NextResponse } from "next/server";
import {
  buildUpstreamRequest,
  extractAssistantMessage,
  friendlyUpstreamError,
  parseChatPayload,
  resolveToken,
  ValidationError,
} from "@/lib/githubModels";

// Always run on the server at request time; never statically optimized.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  // 1. Token must be configured server-side.
  const token = resolveToken();
  if (!token) {
    // Note: we never echo the env var contents — only that it is missing.
    return errorResponse(
      "Server is not configured with a GitHub Models token. Set GITHUB_MODELS_API_KEY.",
      500
    );
  }

  // 2. Parse + validate the incoming JSON.
  let payload;
  try {
    const raw = await request.json();
    payload = parseChatPayload(raw);
  } catch (err) {
    if (err instanceof ValidationError) {
      return errorResponse(err.message, 400);
    }
    return errorResponse("Request body was not valid JSON.", 400);
  }

  // 3. Call GitHub Models.
  const { url, init } = buildUpstreamRequest(token, payload);

  let upstream: Response;
  try {
    upstream = await fetch(url, init);
  } catch {
    // Network/DNS failure — do not leak internals.
    return errorResponse(
      "Could not reach the model provider. Please try again.",
      502
    );
  }

  if (!upstream.ok) {
    return errorResponse(
      friendlyUpstreamError(upstream.status),
      // Surface the upstream status when it is a client-actionable one,
      // otherwise normalize to 502.
      [401, 403, 429].includes(upstream.status) ? upstream.status : 502
    );
  }

  // 4. Parse the upstream body defensively.
  let upstreamJson: unknown;
  try {
    upstreamJson = await upstream.json();
  } catch {
    return errorResponse(
      "The model provider returned a response we could not read.",
      502
    );
  }

  try {
    const result = extractAssistantMessage(upstreamJson);
    return NextResponse.json({
      content: result.content,
      model: result.model ?? payload.model,
    });
  } catch (err) {
    const message =
      err instanceof ValidationError
        ? err.message
        : "Unexpected response from the model provider.";
    return errorResponse(message, 502);
  }
}

// Reject other verbs explicitly so the route is unambiguous.
export async function GET() {
  return errorResponse("Method not allowed. Use POST.", 405);
}
