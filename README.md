# Loop AI Console

A clean, mobile-first web app for testing **GitHub Models** prompts for the Loop
iOS app. The browser never sees your GitHub token — every model call is proxied
through a server-side API route.

- **Framework:** Next.js (App Router) + TypeScript
- **Styling:** Tailwind CSS
- **Server route:** `POST /api/chat`
- **Default deploy target:** Vercel

---

## Quick start

```bash
# 1. Install
npm install

# 2. Configure your token (see "Getting a token" below)
cp .env.example .env.local
#   then edit .env.local and set GITHUB_MODELS_API_KEY

# 3. Run
npm run dev
# open http://localhost:3000
```

Click **Test connection** in the sidebar — it sends `Reply with exactly: ok`
and lights up green when the token and endpoint work.

---

## Scripts

| Script             | What it does                                  |
| ------------------ | --------------------------------------------- |
| `npm run dev`      | Start the dev server                          |
| `npm run build`    | Production build                              |
| `npm start`        | Serve the production build                    |
| `npm run lint`     | Lint with `next lint`                         |
| `npm test`         | Unit tests (Vitest)                           |
| `npm run test:e2e` | Playwright smoke test (mocked API, no token)  |

---

## How it works

```
Browser ──POST /api/chat──▶ Next.js server route ──Bearer token──▶ GitHub Models
   ▲                                                                    │
   └──────────────── assistant reply (no token) ◀───────────────────────┘
```

The server route ([app/api/chat/route.ts](app/api/chat/route.ts)):

1. Resolves the token from the environment (never from the request).
2. Validates the request shape (model, temperature 0–2, non-empty messages).
3. Calls GitHub Models with the documented endpoint, headers, and body.
4. Returns friendly errors for `401`, `403`, `429`, and malformed upstream
   responses.

The request builder and validators live in
[lib/githubModels.ts](lib/githubModels.ts) and are unit-tested in isolation.

### The upstream call

```http
POST https://models.github.ai/inference/chat/completions
Authorization: Bearer ${token}
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2022-11-28
Content-Type: application/json

{
  "model": "openai/gpt-4o-mini",
  "temperature": 0.6,
  "messages": [
    { "role": "system", "content": "You are Sprout, a concise supportive coach." },
    { "role": "user", "content": "<the user's message>" }
  ]
}
```

---

## Getting a token with GitHub Models access

1. Go to **GitHub → Settings → Developer settings → Personal access tokens →
   Fine-grained tokens**.
2. **Generate new token.** Give it a name and an expiry.
3. Under **Permissions**, the token must be able to use GitHub Models. For
   fine-grained tokens this is the **Models** account permission (read).
   A classic token with the `read:org` / default scope also works on accounts
   where Models is enabled.
4. Make sure GitHub Models is enabled for your account or organization.
5. Copy the token (`github_pat_…`) and keep it secret.

> Docs: <https://docs.github.com/en/github-models/use-github-models/prototyping-with-ai-models>
> and the REST reference: <https://docs.github.com/en/rest/models/inference>

### Environment variables

The server checks these **in order** and uses the first non-empty one:

1. `GITHUB_MODELS_API_KEY` (preferred)
2. `GITHUB_TOKEN`
3. `GH_TOKEN`

Set it locally in `.env.local` (gitignored). Never commit a real token.

---

## Deploying to Vercel

1. **Push to GitHub.**
2. **Import** the repo in Vercel.
3. In the project, add **`GITHUB_MODELS_API_KEY`** as an Environment Variable
   (Production + Preview). Paste your token as the value.
4. **Deploy.**
5. Open the deployment and run **Test connection** to verify it works in
   production.

### Other hosts (if the stack changes)

- **Cloudflare Pages:** Use the Next.js preset (or `@cloudflare/next-on-pages`).
  Set `GITHUB_MODELS_API_KEY` under **Settings → Environment variables**. Note
  that the API route runs on the Edge/Workers runtime there; this route uses
  `runtime = "nodejs"`, so on Cloudflare switch it to the edge runtime or use a
  Pages Function.
- **Netlify:** Connect the repo; the official Next.js Runtime handles App Router
  routes. Add `GITHUB_MODELS_API_KEY` under **Site settings → Environment
  variables**.

In every case the rule is the same: the token is a **server-side** environment
variable. Never expose it with a `NEXT_PUBLIC_` prefix.

---

## Security notes

- Tokens are read only from the environment, never hardcoded.
- Tokens are never logged and never included in any response to the browser.
- Requests are validated server-side before any upstream call.
- Client JavaScript contains no token (verified by the route unit test, which
  asserts the response body excludes the token).

---

## Tests

- **Unit** (`npm test`): the request builder, token resolver, payload
  validator, and response parser — plus the route handler with a mocked upstream
  for success, auth failure (401), rate limit (429), and unexpected response
  shape.
- **E2E** (`npm run test:e2e`): a Playwright smoke test that mocks `/api/chat`
  and sends a message end-to-end (no token required). Run
  `npx playwright install chromium` once before the first run.
