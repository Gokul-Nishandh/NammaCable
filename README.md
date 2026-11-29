# NammaCable · நம்ம கேபிள்

Mobile-first cable TV operations and collections software for a Tamil- and English-speaking operator.

## Run locally

Use Node.js 22.12+ and npm. On Windows, `npm.cmd` also works when PowerShell blocks `npm.ps1`.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the URL printed by Vite. Without Supabase variables, use the sample-data preview with username **Gokul** and password **admin**. Save the prefilled business profile for **Cable TV admin** to reach the dashboard. The preview stores its profile in that browser and uses fictional customers. Use Settings to switch language and appearance. The example password belongs solely to the sample preview.

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd run preview
```

For browser tests, install Chromium with `npx.cmd playwright install chromium`, then run `npm.cmd test`. Set `PLAYWRIGHT_CHANNEL=msedge` to use installed Microsoft Edge. The local Supabase integration test also expects `TEST_SUPABASE_SERVICE_KEY` in the test runner environment, the local browser variables and a unique test email in `VITE_OWNER_EMAIL`. It provisions and removes temporary test users.

## Local backend

With Docker running, use the Supabase CLI from the repository root.

```powershell
npx.cmd supabase@2 start
npx.cmd supabase@2 status
Copy-Item .env.example .env.local
```

The CLI applies the owner workspace migration on first startup. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the local CLI output. An older CLI may label the browser key `anon`. In local Supabase Studio, provision a confirmed owner under Authentication → Users with a test email and a password of at least eight characters. Set `VITE_OWNER_EMAIL` to that address. The sign-in screen maps the single supported username `Gokul` to this address. That Vite value is visible in the browser bundle. Use an account alias suitable for client-side configuration. Keep server credentials in the backend environment. Restart Vite after changes.

To test recovery locally, request a link with the test email, open Mailpit from `supabase status`, and follow the latest recovery link. To test passkeys, enable `VITE_ENABLE_PASSKEYS=true`, start Vite at `http://localhost:5173`, add a passkey in Settings, sign out and sign in using the passkey. The local Supabase configuration declares `localhost` as the relying party.

## Hosted authentication

For live owner data, deploy the migrations to a hosted Supabase project, disable self-service sign-up, provision the owner with a private strong password, and build with the public frontend variables above. Set the Site URL and recovery redirect to your HTTPS origin and `/?recovery=1`, respectively. Configure email delivery. Enable passkeys on the hosted project with that origin and its hostname as the relying party ID, then verify enrollment and sign-in on the target device. Use a build without these variables only for sample data.

[Vite environment variables](https://vite.dev/guide/env-and-mode) · [Supabase local development](https://supabase.com/docs/guides/local-development) · [Supabase passkey configuration](https://supabase.com/docs/guides/auth/passkeys)

## Project plan

See the [45-day roadmap](ROADMAP.md) for work items, delivery gates and external dependencies. The source blueprint PDF remains in the workspace.
