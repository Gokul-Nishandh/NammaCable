# NammaCable development roadmap

The blueprint targets 45 development days. Day 23 is the first end-to-end collections milestone. Day 45 is the V1 release target, contingent on the product checks below and on external approvals arriving in time. Plan the first pilot around one cable business and one owner account. Build business isolation into the database from the first migration.

## Days 1–5 · Foundation

- [x] Check the existing GitHub remote and wire it to the local project.
- [x] Scaffold React, TypeScript, Vite, Tailwind and Lucide with mobile tabs and desktop navigation.
- [x] Add Midnight Violet tokens and persistent English/Tamil and light/dark/system settings.
- [x] Configure shadcn/ui conventions and add the button and input primitives used by access and onboarding.
- [x] Run local Supabase and apply the first owner workspace migration.
- [ ] Check contrast and Tamil label wrapping on the operator’s physical Android device.
- [ ] Confirm billing cutoff, activation and disconnection rules, accepted opening balances, permitted payment allocations and the source notebook or CSV format with the operator.
- [ ] Begin Meta onboarding and request the supported DM GO links and API documentation through the operator’s distributor contact. Confirm portfolio ownership and access before connecting credentials.

**Exit check** — A clean checkout builds, CI passes, and the navigation and settings work on a phone and desktop. The local database can be recreated from source-controlled migrations.

## Days 6–10 · Authentication and onboarding

- Model the Phase 2 single-owner workspace with owner-only row-level security. Expand the model to membership and business-scoped relations before introducing employee accounts.
- Capture operator name, network, phone, address, UPI ID and locale in onboarding and Settings. Logo uploads remain a separate follow-up.
- Use Supabase for configured-owner password sign-in, recovery, logout and session-aware routing. The first release maps the single owner name to a configured account alias.
- Verify passkey enrollment, sign-in and recovery on the hosted HTTPS origin and the operator’s device. Keep password recovery available.
- Verify guest denial and use two fictional owner accounts to exercise read and write isolation.

**Exit check** — The owner can sign in, recover access and complete onboarding. A member of one business cannot read or mutate another business’s records.

## Days 11–16 · Customer book and search

- Create groups, plans, price history, customers, connections and set-top box records. Allocate permanent customer numbers transactionally per business.
- Implement creation, editing, group transfers, plan changes, deactivation and reactivation. Preserve history and default the actual payment method from the customer’s preference when collecting.
- Implement exact ID submission and partial search across English and Tamil names, normalized phone numbers, box numbers and addresses. Add common filters and verify search performance at realistic volume.
- Build a CSV import preview with field mapping, validation, duplicate detection and clear row errors. Reconcile a sample import with the source records before committing real data.

**Exit check** — The operator can find a known customer from an ID, Tamil name, phone fragment or box number and correct customer information without losing history.

## Days 17–23 · Billing and collections

- Create one bill per customer per billing month with the fee snapshotted at creation. Use the agreed billing rules and Asia/Kolkata business dates. Make generation safe to rerun.
- Store money in integer paise. Record payments, bill allocations and reversals transactionally, with a unique request identifier for retries. Lock or otherwise serialize conflicting allocations, validate tenant ownership, and derive balances from the ledger.
- Build the yearly Tap-to-Pay Calendar, month/year navigation, full and partial collections, multi-month allocation, cash/UPI overrides, transaction references and receipt previews. Add quick mode and audited undo.
- Populate dashboard current-month collection, active customers and overdue balances. Distinguish cash received during a period from amounts allocated to bills for that period.
- Verify concurrent submissions, duplicate retries, cross-year arrears, historical price changes, partial payments, reversals and reconciling report totals.

**Exit check** — The operator can search by ID, collect a full month in quick mode, undo a mistake and reconcile partial and multi-month collections against a known ledger.

## Days 24–29 · WhatsApp and announcements

- Capture opt-in and preferred language. Build bilingual reminder and receipt previews with all eligible overdue months, payment breakdown and the real network signature.
- Build targeted announcement and reminder campaigns with audience preview, explicit confirmation, eligibility checks, deduplicated delivery attempts and a cost estimate.
- Connect approved templates and test sending via a server-side queue and verified delivery webhooks. Record sent, delivered, read and failed statuses. Retry transient failures within configured limits.
- Add manual message handoff for individual reminders and receipts. Keep bulk automation gated until templates, consent, credentials and live delivery tests pass.

**Exit check** — Test recipients receive the correct personalized message in the intended language, ineligible contacts are excluded, and delivery events reconcile to the correct campaign.

## Days 30–34 · DM GO and field operations

- Add set-top box copy and LCO portal shortcuts. Enable the DM GO app link only after the distributor confirms a supported link and it works on the operator’s device. Keep direct distributor API operations for V2 pending authorized access.
- Add complaint intake, status, notes and resolution history. Track promised payment dates and follow-ups.
- Build Collection Walk Mode around route groups and consecutive collections. Generate and test the operator’s UPI QR. Confirm receipt of funds before manually recording a UPI payment.

**Exit check** — The operator can complete a practice collection route, open the DM GO fallback and log and resolve a service complaint.

## Days 35–39 · Reports, reconciliation and exports

- Build daily and monthly collections, cash/UPI breakdowns, group dues, pending balances and daily closing. Show which date each report uses.
- Finish customer and collection exports and receipt sharing. Compare day totals and outstanding balances to the notebook and exercise a reversal after closing.
- Establish a repeatable backup procedure and restore a copy into an isolated environment. Verify counts, ledger totals and operator access after restore.

**Exit check** — The operator can close a sample day and explain the exported totals. A restored database passes the same reconciliation.

## Days 40–45 · Pilot and release

- Test the full Android flow, desktop layouts, keyboard access, Tamil text, contrast, slow connectivity, session recovery and idempotent retried submissions.
- Ship an HTTPS staging build, validate PWA installation and update behavior, and verify direct page links and cache updates. Keep customer data out of service worker caches for V1.
- Review RLS, service secrets, backups and recovery. Confirm hosting and database limits and the current WhatsApp pricing for the country and template category before enabling live messaging.
- Pilot with a small reconciled group while the notebook remains available. Compare the tally each day, fix discrepancies and get operator sign-off before moving the remaining customers.
- Publish the verified build to the planned Cloudflare Pages environment, write a short operator guide and document rollback and support ownership. If provider approvals slip, keep the collections pilot moving and track the full V1 messaging gate separately.

**Exit check** — The operator independently finds customers, records and corrects payments, closes the day and handles reminders in both languages. Production data can be restored and the release checklist records the actual status of every integration.

## After V1

- **V1.1, 10–15 additional development days as a planning estimate** — Barcode scanning, Tamil voice search, offline collection sync with retry deduplication and conflict handling, expenses, profit reports, UPI statement matching and scheduled reminder improvements.
- **V2** — Authorized DM GO API operations and recharge approval, employee roles, route optimization, customer self-service, payment gateway integration and multiple operator businesses in production.

## Phase 4 implementation status

- Implemented for review: Ocean Graphite, bilingual billing settings, billing runs, effective-dated fee and activation history, private job leases with bounded retries and an uncertain terminal state, and DM GO portal settings and manual activity history.
- Added for review: campaign drafts, previews and cancellation, transactional delivery jobs, budget reservation, scheduled reminder selection, signed webhook ingestion and a bilingual Communication Centre.
- Pending production gates: verify Meta templates and account credentials, run the isolated provider pilot, register the scheduler, and publish the checked build.
- Release gates: verified hosted baseline migrations and backup, hosted owner smoke test, and an isolated provider pilot before any live automation.

## Phase 5 Android and messaging release

- Integrate the live customer groups, reports, dashboard and themes with the WhatsApp automation branch.
- Validate official Meta templates, consent and end-to-end delivery on a staging sender before live activation.
- Build and test the Capacitor Android package, complete account and privacy review, and verify signed artifacts and physical-device behaviour.
- Run the applicable Play testing track and submit only after release gates pass.
