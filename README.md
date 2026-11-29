# NammaCable · நம்ம கேபிள்

Mobile-first cable TV operations and collections software for a Tamil- and English-speaking operator.

## Run locally

Use Node.js 22.12+ and npm. On Windows, `npm.cmd` also works when PowerShell blocks `npm.ps1`.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the URL printed by Vite. Use Settings to switch language and appearance. The initial routes show the application shell and can run without backend credentials.

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd run preview
```

## Local backend

With Docker running, use the Supabase CLI from the repository root.

```powershell
npx.cmd supabase start
npx.cmd supabase status
Copy-Item .env.example .env.local
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the local CLI output. An older CLI may label the browser key `anon`. Restart Vite when changing environment variables. `VITE_` variables are bundled into the browser. Keep server credentials in the backend environment. Apply schema changes through versioned SQL migrations under `supabase/migrations/` when the first data model lands.

[Vite environment variables](https://vite.dev/guide/env-and-mode) · [Supabase local development](https://supabase.com/docs/guides/local-development)

## Project plan

See the [45-day roadmap](ROADMAP.md) for work items, delivery gates and external dependencies. The source blueprint PDF remains in the workspace.
