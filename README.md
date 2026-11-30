# NammaCable · நம்ம கேபிள்

[Open NammaCable on Vercel](https://namma-cable.vercel.app/)

Mobile-first cable TV operations and collections software for a Tamil- and English-speaking operator.

## Run locally

Use Node.js 22.12+ and npm. On Windows, `npm.cmd` also works when PowerShell blocks `npm.ps1`.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the URL printed by Vite. Without Supabase variables, use the sample-data preview with username **admin** and password **admin@123** in the local Vite dev server. Save the prefilled business profile for **Cable TV admin** to reach the dashboard. The preview stores its profile in that browser and uses fictional customers. Use Settings to switch language and appearance. The example password belongs solely to the sample preview.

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

The CLI applies the repository migrations on first startup. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the local CLI output. An older CLI may label the browser key `anon`. In local Supabase Studio, provision a confirmed owner under Authentication → Users with a test email and a password of at least eight characters. Set `VITE_OWNER_EMAIL` to that address. The sign-in screen maps the single supported username `Gokul` to this address. That Vite value is visible in the browser bundle. Use an account alias suitable for client-side configuration. Keep server credentials in the backend environment. Restart Vite after changes.

To test recovery locally, request a link with the test email, open Mailpit from `supabase status`, and follow the latest recovery link. To test passkeys, enable `VITE_ENABLE_PASSKEYS=true`, start Vite at `http://localhost:5173`, add a passkey in Settings, sign out and sign in using the passkey. The local Supabase configuration declares `localhost` as the relying party.

## Phase 3 billing API

Apply the migrations to local Supabase before calling these endpoints. An authenticated owner with a saved workspace can insert a customer with `customer_number` and `display_name` and read back its UUID.

| Supabase RPC | Inputs and result |
| --- | --- |
| `create_monthly_bill` | Pass `p_customer_id`, `p_billing_month` as the first day of a current or past month, and `p_items` as an array of objects with `description` and integer `amount_paise`. Returns the bill UUID. A repeat for the same customer and month returns the original bill and preserves its prices. |
| `record_payment` | Pass `p_customer_id`, a client-generated UUID `p_request_id`, `p_amount_paise`, `p_method` (`cash` or `upi`), and `p_allocations` as an object mapping bill UUIDs to positive integer paise. Optional inputs are `p_reference` and `p_notes`. Returns the receipt UUID. Reuse the same request ID and payload on retry. |
| `reverse_payment` | Pass `p_payment_id` from the receipt, a client-generated UUID `p_request_id`, and `p_reason`. Returns the reversed payment UUID. Reuse the same request ID and reason on retry. |

The Customers screen supports adding and editing customers, setting a monthly fee and preferred payment method, billing active customers for the current month, and recording and reversing payments. Bulk generation skips customers without a configured fee and preserves existing bill prices. Use individual bill entry for earlier months or one-off charges. Every payment must be fully allocated to existing bills for the same customer. A reversal restores all allocations on the original payment and retains the original receipt. Look up its payment ID in `payment_reversals` to determine whether it was reversed.

Use `billing_balances` to read bill statuses and outstanding amounts. Use `collection_entries` for cash and UPI movements by Asia/Kolkata transaction date. A reversal is a negative movement on its own transaction date, while it immediately restores the balances on the original bills. The Dashboard shows amounts received during the calendar month separately from allocations to bills for that month. Billing cutoff rules and scheduled generation are subsequent work.

Run the billing integration test with Bash and `psql` against a fresh, disposable local Supabase database after migrations. The test creates two owners and leaves its fixtures in that database. Use a new or reset disposable instance for another run.

```bash
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres ./scripts/test-billing.sh
```

## Operations and reporting

- In Customers, set the service address, route group, box number, international phone number and message language. The box number is unique within each owner workspace. Use the CSV template to preview and import up to 500 new customers in one transaction. Existing customer or box numbers reject the whole batch.
- In Operations, record permission before opening WhatsApp reminders, individual announcements, or receipts for that customer. Changing the number requires new consent. Sending takes place in WhatsApp. Provider credentials, approved Meta templates and a verified webhook are required for automated messaging.
- Use Collection Walk to filter customers with balances by route and open the payment screen. Record promises, complaints, and route outages in Service cases.
- Reports groups cash, UPI movements and expenses by Asia/Kolkata business date. Reversals are signed movements on their own dates. CSV amounts are integer paise. Cash closing preserves the ledger value at closing time alongside counted cash and discrepancy notes.
- DM GO supports copying the selected customer's box number. Launch and direct API operations require a confirmed distributor link or API.

On a disposable migrated database, run the billing integration test above followed by these operations checks using the same database. The operations fixtures are rolled back.

```bash
psql "$DATABASE_URL" -X -f scripts/test-operations.sql
```

## Hosted authentication

1. Open the [Supabase dashboard](https://supabase.com/dashboard), sign in, and create a project named `NammaCable`. Choose South Asia (Mumbai) for operators in Tamil Nadu. Save the generated database password in your password manager.
2. From PowerShell in this repository, sign in with `npx.cmd supabase@2 login` and finish the browser authorization. Run `npx.cmd supabase@2 link --project-ref YOUR_PROJECT_REF`, then `npx.cmd supabase@2 db push --dry-run`. Confirm the project and pending migrations, then run `npx.cmd supabase@2 db push`. Apply all repository migrations before deploying the frontend. Keep the migration tracked in Git.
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

## Phase 4 review branch

Apply the Phase 4 migrations to a disposable environment for review. In Settings, an owner can configure a billing day from 1 to 28 and view completed monthly runs. An authorized backend can invoke `run_scheduled_billing()` without an owner session. It processes up to 25 due workspaces per invocation using the Asia/Kolkata calendar. The existing manual billing action still works. Monthly fees are recorded when a customer changes and existing bill prices remain fixed. The grace period is stored for future reminder scheduling.

After `scripts/test-billing.sh` and `scripts/test-operations.sql`, run `psql "$DATABASE_URL" -X -f scripts/test-automation.sql` on the same disposable database. Set `PLAYWRIGHT_PORT` to use a different local test port.

For the hosted baseline, use a clean checkout of verified `main`. Match the linked project to `VITE_SUPABASE_URL`, verify a recovery point, inspect `supabase migration list --linked`, and preview `supabase db push --linked --dry-run`. After the baseline migrations and hosted checks pass, build using `npm.cmd run build:hosted` and publish the resulting `dist` through the existing private Site. Smoke-test owner sign-in and a reversible test collection.



## Monthly billing and customer report

The hosted scheduler checks billing daily at midnight India time, so it can catch up after a missed run. Workspaces with automatic billing on and billing day set to 1 get one run per month. Eligible customers have an active account and a monthly fee. Run `scripts/configure-monthly-billing.sql` as the hosted database administrator to configure the job. Enable billing for the intended workspace under Settings. Check job history in Supabase Cron and billing runs in the app.

Reports defaults to the first of the current month through today, India time. The customer bill CSV includes bills issued or touched by payment or reversal activity during the selected dates. Payment status and outstanding amounts reflect transactions through the end date. Cash and UPI columns show net collections in the selected range. Use the group dropdown to filter, or export all groups in group order. The daily collections CSV remains available for expense and cash-closing reconciliation.

### WhatsApp staging and activation

1. Use a separate Supabase staging project. Apply all migrations and verify the existing billing and operations suites, then run `scripts/test-automation.sql`, `scripts/test-whatsapp-campaigns.sql` and `scripts/test-whatsapp-dispatch.sql` against the same test fixture database. Run `node --test scripts/test-whatsapp-signature.mjs`.
2. Deploy `automation-worker` and `whatsapp-webhook` to staging. Keep `AUTOMATION_BILLING_ENABLED`, `AUTOMATION_WHATSAPP_ENABLED` and `AUTOMATION_REMINDERS_ENABLED` off by default. The worker requires an `AUTOMATION_WORKER_SECRET` bearer token. The webhook verifies `WHATSAPP_APP_SECRET` against request bytes and uses a separate `WHATSAPP_WEBHOOK_VERIFY_TOKEN` during subscription.
3. Configure Meta's test phone number and test recipients in staging. Set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` and the supported `WHATSAPP_GRAPH_VERSION` in Edge Function secrets. Provision the matching owner account in `whatsapp_accounts`. Record provider-approved English and Tamil template names and verified cost ceilings in `whatsapp_templates`. The first sender contract uses one positional body text parameter and no other dynamic components.
4. Test delivery, read receipts, cancellation, revoked consent, exhausted budget and a lost provider response with test contacts. Verify usage and recipient consent before enabling the account. In Supabase Cron call the worker endpoint with its bearer token held in Vault. Use a short interval for the worker and start with the feature switches off. Enable and verify billing and messaging independently in staging.
5. Review and merge before deployment. Apply the verified migrations to production from the approved commit, run the hosted checks, deploy the exact hosted build to the private Site, and smoke-test the owner workflows. Leave the automation flags off until production credentials and checks are verified. Keep manual WhatsApp handoff available throughout rollout.

The worker reserves the approved cost ceiling before dispatch. Ambiguous responses retain the reservation for reconciliation. Stop future sends by disabling the messaging feature switch or the owner account. An already dispatched message may still be delivered.

## Phase 5 Android and WhatsApp release

See the [Phase 5 release runbook](docs/PHASE-5-RELEASE.md) for staging, signing, verification, compliance and Google Play submission.
