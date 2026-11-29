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

1. Open the [Supabase dashboard](https://supabase.com/dashboard), sign in, and create a project named `NammaCable`. Choose South Asia (Mumbai) for operators in Tamil Nadu. Save the generated database password in your password manager.
2. From PowerShell in this repository, sign in with `npx.cmd supabase@2 login` and finish the browser authorization. Run `npx.cmd supabase@2 link --project-ref YOUR_PROJECT_REF`, then `npx.cmd supabase@2 db push --dry-run`. Confirm the project and pending migration, then run `npx.cmd supabase@2 db push`. Keep the migration tracked in Git.
3. Under Authentication, enable the Email provider and disable self-service sign-up. In Users, create a confirmed owner with an accessible recovery email and a strong password. In URL Configuration, enter `https://nammacable-gokul.pileddrift16.chatgpt.site` as the Site URL and add `https://nammacable-gokul.pileddrift16.chatgpt.site/?recovery=1` under Redirect URLs.
4. For recovery email to recipients outside the Supabase organization, configure custom SMTP in Authentication. For an initial smoke test using the built-in mailer, use an owner address that is an authorized member of the Supabase organization. Keep SMTP credentials in Supabase.
5. Under Authentication → Passkeys, enable passkeys and set the display name to `NammaCable`, the relying party ID to `nammacable-gokul.pileddrift16.chatgpt.site`, and the allowed origin to `https://nammacable-gokul.pileddrift16.chatgpt.site`.
6. Use the project's Connect dialog to copy the Project URL and publishable key. Copy `.env.example` to `.env.hosted` and fill in those values and the owner email. Set `VITE_ENABLE_PASSKEYS=true` after enabling the server setting. `.env.hosted` is Git-ignored. The build embeds the publishable key and owner email, so use a recovery email alias suitable for that audience. Keep the database password, service-role key and access token out of this file.

```powershell
Copy-Item .env.example .env.hosted
# Fill in .env.hosted before running these commands.
npm.cmd run check:hosted
npm.cmd run build:hosted
```

Deploy that build's `dist` directory to the private site. Open the live URL directly in your phone's browser. Sign in as `Gokul` with the owner password, save the `Cable TV admin` profile, and test sign-out, the recovery email link, and Settings → Add a passkey followed by Sign in with a passkey. Use the sample preview only with fictional data.

[Vite environment variables](https://vite.dev/guide/env-and-mode) · [Supabase local development](https://supabase.com/docs/guides/local-development) · [Supabase passkey configuration](https://supabase.com/docs/guides/auth/passkeys)

## Project plan

See the [45-day roadmap](ROADMAP.md) for work items, delivery gates and external dependencies. The source blueprint PDF remains in the workspace.
