# Flag Forge

A feature flag platform for rolling out features gradually, targeting the right users, and killing switches instantly — without a redeploy. Includes a first-party SDK for consuming flags from any Node or browser application, and an AI assistant that answers questions about why flags were changed.

**Live:** [flag-forge-tawny.vercel.app](https://flag-forge-tawny.vercel.app)

## Preview

---

### landing page

![Landing Page](./screenshots/landing.png)

### dashboard page

![Dashboard](./screenshots/dashboard.png)

### project view 

![Project View](./screenshots/project-view.png)

### flag detail

![Flag Detail](./screenshots/flag-detail.png)

## features

---

- Google/email auth via Kinde
- Projects, environments, and flags with role-based project membership
- Percentage-based gradual rollouts using consistent hashing, so a given user always lands in the same bucket
- Rule-based targeting with nested AND/OR conditions (e.g. `country equals AE`)
- Per-environment flag state — the same flag can be on in staging and off in production
- Scoped API keys — one key per environment, doubling as the tenant boundary for evaluation requests
- Public evaluation endpoint any application can call to check a flag
- Real-time flag change streaming over Server-Sent Events
- A standalone SDK package with both one-shot (`getFlag`) and real-time (`subscribe`) methods
- Audit log of flag state changes (who changed what, when, before/after values, and an optional reason), shown per project
- "Ask the audit log" — ask in plain English why a flag was changed and get an answer with its sources (RAG)
- Delete/revoke for projects, environments, flags, and API keys, each behind a confirmation step
- Dockerized for local/self-hosted deployment

## ask the audit log (RAG)

---

Ask something like *"Why did we roll back the recommendation engine?"* and get a short answer built only from that project's audit log, with numbered sources. If the log doesn't have the answer, it says so instead of guessing.

*"What happened with the Stripe problem on checkout?"* (demo data)

![Ask the audit log](./screenshots/ask-audit-log.png)

**when a flag is changed**

1. the audit entry is turned into one readable sentence: who, which flag, which environment, what changed, and why
2. the sentence is embedded and stored with its vector in Postgres (pgvector). this runs after the response is sent, so saving a flag stays fast

**when someone asks a question**

1. login and project membership are checked before anything is searched
2. the question is embedded with the same model
3. one SQL query filters by project and ranks by vector distance, keeping the 5 closest entries
4. the model answers only from those entries and cites them like `[1]`. an answer without a valid source is never shown

**design choices**

- **pgvector instead of a separate vector database:** the project filter and the vector search run in the same query, and there is no extra service to run
- **no approximate index (HNSW):** with a filter it can return fewer results than asked for. each project has few entries, so an exact search is fast enough and always correct
- **the embedding model's name is saved with every vector:** vectors from different models can't be compared, so search only uses the current model's
- **failures are visible:** if the AI is down, the flag change is still saved and the panel shows how many changes aren't searchable yet

**testing:** `scripts/rag-eval.ts` runs 13 questions with known outcomes: direct answers, different wording, answers that need two entries, questions it must refuse, and checks that one project can never see another project's entries.

**limits:** it answers "why" questions. it sees only the closest entries, so current state, counts, and "what is the newest change" belong to a normal database query.

## tech used 

---

### stack

- TypeScript
- Next.js (App Router, Server Components, Server Actions)
- PostgreSQL + pgvector
- Prisma
- Tailwind
- Vercel AI SDK
- Cloudflare Workers AI (live site) / Ollama (local)
- Docker
- Vercel
- Neon

## libraries  

---

- [Kinde](https://kinde.com) – Authentication and session management.
- [Prisma](https://www.prisma.io) – type-safe ORM for POSTGRESQL.
- [@prisma/adapter-pg](https://www.prisma.io/docs/orm/overview/databases/postgresql) – Driver adapter for Prisma's Postgres connections.
- [AI SDK](https://ai-sdk.dev) – embeddings and text generation, with any OpenAI-compatible provider.
- [Zod](https://zod.dev) – input validation.
- [lucide-react](https://lucide.dev) – for icons.


## Using the SDK

---

the SDK lives in `/sdk` as a standalone package. to try it in the live deployment:

```bash
cd sdk
npm install
npm run build
```

create a project, environment, flag, and API key on the [live dashboard](https://flag-forge-tawny.vercel.app), then create a small script,  example `sdk/test.mjs`:

```js
import { FlagForgeClient } from "./dist/index.js";

const client = new FlagForgeClient({
  apiKey: "YOUR_API_KEY",
  baseUrl: "https://flag-forge-tawny.vercel.app",
});

const result = await client.getFlag("your-flag-key", {
  userId: "test-user-1",
  country: "AE",
});

console.log(result);
// { flagKey: "your-flag-key", enabled: true, reason: "ROLLOUT" }

const unsubscribe = await client.subscribe((event) => {
  console.log("flag changed:", event.flagKey);
});
```

run  it:

```bash
node test.mjs
```

`getFlag` returns the current evaluation for that flag and user. `subscribe` opens a live connection and calls the callback whenever a flag changes in that environment — this works reliably on local dev or docker, but not on the live vercel deployment, since vercel serverless functions don't share memory betwen invocations

## how to run locally 

---

```bash
git clone https://github.com/IzzAbdullah223/flag-forge
cd flag-forge
npm install
```

you need a PostgreSQL database with the [pgvector](https://github.com/pgvector/pgvector) extension available. create a `.env` file:

```
DATABASE_URL=postgresql://user:password@localhost:5432/flags?schema=public
SECRET_KEY=< random string >
KINDE_CLIENT_ID=
KINDE_CLIENT_SECRET=
KINDE_ISSUER_URL=
KINDE_SITE_URL=http://localhost:3000
KINDE_POST_LOGOUT_REDIRECT_URL=http://localhost:3000
KINDE_POST_LOGIN_REDIRECT_URL=http://localhost:3000/api/auth/success
```

```bash
npx prisma migrate deploy
npm run dev
```

### AI assistant (optional)

everything else works without it. install [Ollama](https://ollama.com) and set up the two models (about 3 GB):

```bash
ollama pull qwen3-embedding:0.6b
ollama create qwen3-4b -f ollama/Modelfile
```

the app uses them by default, so there is nothing to add to `.env`.

to use a hosted provider instead, set `AI_PROVIDER_NAME`, `AI_BASE_URL`, `AI_API_KEY`, `AI_CHAT_MODEL` and `AI_EMBEDDING_MODEL`. the API has to be OpenAI-compatible and the embedding model has to return 1024 dimensions.

after switching the embedding model, or to embed changes that were missed, run:

```bash
npx tsx --env-file=.env scripts/backfill-embeddings.ts
```

### docker

```bash
docker compose up --build
```

this starts the database, creates the tables, then starts the app on http://localhost:3000. it needs the same `.env` file as above. the AI assistant uses Ollama running on your machine
