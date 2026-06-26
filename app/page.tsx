"use client";

import {
  FormEvent,
  KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

const MODELS = [
  "openai/gpt-4o-mini",
  "openai/gpt-4o",
  "meta/Llama-3.3-70B-Instruct",
  "microsoft/Phi-3.5-mini-instruct",
  "mistral-ai/Mistral-Nemo",
];

const DEFAULT_SYSTEM_PROMPT = "You are Sprout, a concise supportive coach.";

type Turn = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

type ConnectionState = "idle" | "testing" | "ok" | "failed";

let turnCounter = 0;
function nextId() {
  turnCounter += 1;
  return `turn-${turnCounter}`;
}

export default function Home() {
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_SYSTEM_PROMPT);
  const [model, setModel] = useState(MODELS[0]);
  const [temperature, setTemperature] = useState(0.6);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionState>("idle");

  const transcriptRef = useRef<HTMLDivElement>(null);
  const lastUserMessage = useRef<string | null>(null);

  useEffect(() => {
    const el = transcriptRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [turns, loading]);

  /**
   * Send `text` as a user turn. `record` controls whether we add the user
   * bubble to the transcript (the connection test sends silently).
   */
  const send = useCallback(
    async (text: string, opts: { record?: boolean } = { record: true }) => {
      const trimmed = text.trim();
      if (!trimmed || loading) return;

      setError(null);
      lastUserMessage.current = trimmed;

      const history = turns;
      if (opts.record !== false) {
        setTurns((prev) => [
          ...prev,
          { id: nextId(), role: "user", content: trimmed },
        ]);
      }
      setLoading(true);

      const messages = [
        { role: "system", content: systemPrompt },
        ...history.map((t) => ({ role: t.role, content: t.content })),
        { role: "user", content: trimmed },
      ];

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, temperature, messages }),
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(
            data?.error || `Request failed with status ${res.status}.`
          );
        }

        const content = String(data?.content ?? "").trim();
        setTurns((prev) => [
          ...prev,
          { id: nextId(), role: "assistant", content },
        ]);
        return content;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong.");
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [loading, model, systemPrompt, temperature, turns]
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = input;
    setInput("");
    void send(text).catch(() => {
      /* error surfaced via state */
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Cmd/Ctrl + Enter submits.
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      const text = input;
      setInput("");
      void send(text).catch(() => {});
    }
  };

  const retry = () => {
    const text = lastUserMessage.current;
    if (!text) return;
    void send(text, { record: false }).catch(() => {});
  };

  const runConnectionTest = async () => {
    setConnection("testing");
    setError(null);
    try {
      const reply = await send("Reply with exactly: ok", { record: false });
      setConnection(
        reply && reply.toLowerCase().includes("ok") ? "ok" : "failed"
      );
    } catch {
      setConnection("failed");
    }
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-4 p-4 lg:flex-row lg:gap-6 lg:p-6">
      {/* Controls */}
      <aside className="flex w-full flex-col gap-4 rounded-2xl border border-ink-700 bg-ink-800/60 p-4 lg:w-80 lg:shrink-0">
        <header className="flex items-center gap-2">
          <span
            aria-hidden
            className="grid h-8 w-8 place-items-center rounded-lg bg-sprout-600 text-base"
          >
            🌱
          </span>
          <div>
            <h1 className="text-sm font-semibold leading-tight">
              Loop AI Console
            </h1>
            <p className="text-xs text-slate-400">GitHub Models tester</p>
          </div>
        </header>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="system-prompt"
            className="text-xs font-medium text-slate-300"
          >
            System prompt
          </label>
          <textarea
            id="system-prompt"
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            rows={4}
            className="resize-y rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm outline-none transition focus:border-sprout-500 focus:ring-1 focus:ring-sprout-500"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="model" className="text-xs font-medium text-slate-300">
            Model
          </label>
          <select
            id="model"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm outline-none transition focus:border-sprout-500 focus:ring-1 focus:ring-sprout-500"
          >
            {MODELS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="temperature"
              className="text-xs font-medium text-slate-300"
            >
              Temperature
            </label>
            <span className="font-mono text-xs text-sprout-400">
              {temperature.toFixed(2)}
            </span>
          </div>
          <input
            id="temperature"
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={temperature}
            onChange={(e) => setTemperature(Number(e.target.value))}
            className="accent-sprout-500"
          />
        </div>

        <button
          type="button"
          onClick={runConnectionTest}
          disabled={loading || connection === "testing"}
          className="btn-press flex items-center justify-center gap-2 rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-sprout-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span
            aria-hidden
            className={
              "h-2 w-2 rounded-full " +
              (connection === "ok"
                ? "bg-sprout-400"
                : connection === "failed"
                  ? "bg-red-400"
                  : connection === "testing"
                    ? "animate-dot-pulse bg-amber-400"
                    : "bg-slate-500")
            }
          />
          {connection === "testing"
            ? "Testing connection…"
            : connection === "ok"
              ? "Connection OK"
              : connection === "failed"
                ? "Connection failed — retest"
                : "Test connection"}
        </button>

        <p className="mt-auto text-[11px] leading-relaxed text-slate-500">
          Your GitHub token stays on the server. The browser only talks to{" "}
          <code className="text-slate-400">/api/chat</code>.
        </p>
      </aside>

      {/* Conversation */}
      <section className="flex min-h-[60vh] flex-1 flex-col overflow-hidden rounded-2xl border border-ink-700 bg-ink-800/40">
        <div
          ref={transcriptRef}
          className="scroll-thin flex-1 space-y-3 overflow-y-auto p-4"
          aria-live="polite"
          aria-label="Conversation transcript"
        >
          {turns.length === 0 && !loading && (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-slate-500">
              <span className="text-3xl" aria-hidden>
                💬
              </span>
              <p className="max-w-xs text-sm">
                Send a message to test your prompt. Edit the system prompt,
                model, and temperature on the left.
              </p>
            </div>
          )}

          {turns.map((turn) => (
            <div
              key={turn.id}
              className={
                "flex animate-message-in " +
                (turn.role === "user" ? "justify-end" : "justify-start")
              }
            >
              <div
                className={
                  "max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm " +
                  (turn.role === "user"
                    ? "rounded-br-sm bg-sprout-600 text-white"
                    : "rounded-bl-sm bg-ink-700 text-slate-100")
                }
              >
                <span className="mb-0.5 block text-[10px] uppercase tracking-wide opacity-60">
                  {turn.role === "user" ? "You" : "Assistant"}
                </span>
                {turn.content || <em className="opacity-60">(empty reply)</em>}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex animate-message-in justify-start">
              <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm bg-ink-700 px-4 py-3">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="h-2 w-2 animate-dot-pulse rounded-full bg-slate-400"
                    style={{ animationDelay: `${i * 0.15}s` }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mx-4 mb-2 flex items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={retry}
              className="btn-press shrink-0 rounded-md bg-red-500/20 px-2.5 py-1 text-xs font-medium text-red-100 hover:bg-red-500/30"
            >
              Retry
            </button>
          </div>
        )}

        <form
          onSubmit={onSubmit}
          className="flex items-end gap-2 border-t border-ink-700 p-3"
        >
          <label htmlFor="composer" className="sr-only">
            Message
          </label>
          <textarea
            id="composer"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Type a message…  (⌘/Ctrl + Enter to send)"
            rows={1}
            className="scroll-thin max-h-40 min-h-[44px] flex-1 resize-y rounded-xl border border-ink-600 bg-ink-900 px-3 py-2.5 text-sm outline-none transition focus:border-sprout-500 focus:ring-1 focus:ring-sprout-500"
          />
          <button
            type="submit"
            disabled={loading || input.trim().length === 0}
            className="btn-press grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sprout-600 text-white transition hover:bg-sprout-500 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Send message"
          >
            {loading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                aria-hidden
              >
                <path
                  d="M4 12l16-8-6 8 6 8-16-8z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>
            )}
          </button>
        </form>
      </section>
    </main>
  );
}
