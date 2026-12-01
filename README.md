# NammaCable · நம்ம கேபிள்

NammaCable is a mobile-first app for cable TV operators to manage customers, collect monthly payments, and track service work in English or Tamil.

**Project owner:** Gokul Nishandh S T

- **Web:** [Open NammaCable on Vercel](https://namma-cable.vercel.app/)
- **Android:** Install the staging APK on a supported Android phone. See [Android APK](#android-apk) for the current build and installation instructions.

## Features

| Area | What you can do |
| --- | --- |
| **Customers and groups** | Add and edit customers, organize them by group, manage monthly fees, phone numbers and set-top box numbers, or import customers using CSV. |
| **Monthly billing** | Generate bills manually or turn on scheduled billing for the workspace. A run on billing day 1 creates bills for eligible customers at the start of the month when the backend scheduler is configured. Existing bills retain their original prices. |
| **Payments and receipts** | Open a customer's unpaid month to record a cash or UPI payment. Share a receipt and reverse an incorrect payment with an audit trail. |
| **Reports and cash closing** | Filter by date and customer group, export customer bill and collection CSVs, and compare recorded cash with counted cash at closing. |
| **Field operations** | Work through customers with outstanding balances, record payment promises, track complaints and group outages, and copy box numbers for the DM GO portal. |
| **WhatsApp** | Open prefilled reminders, receipts and announcements for manual sending. Reminders can include outstanding months and the balance. The automated campaign flow supports approved English and Tamil templates, audience review, a cost estimate and delivery tracking. |
| **Language and appearance** | Switch between English and Tamil, choose a colour palette, and use light, dark or system appearance. |
| **Account access** | Sign in with an owner account. The staging Android APK offers optional fingerprint unlock for an existing session. Web passkeys depend on the host's configuration. |

Live WhatsApp sending is paused. Meta setup, approved templates and a verified staging delivery are required before enabling it. Manual sending remains available. [WhatsApp and Android release runbook](docs/PHASE-5-RELEASE.md)

## Vercel deployment

The public Vercel URL uses the NammaCable staging Supabase project. Use it with staging accounts and test data. The newer build from commit `78cba2b` passed Vercel's deployment check. As checked on December 1, 2026, the public URL was still serving the previous build. [Open the verified deployment in Vercel](https://vercel.com/gokulnishandh-gmailcoms-projects/namma-cable/AAsX1AtZQJxs4Cap8mPWtrvKh3Na)

To deploy an update:

1. In Vercel, connect the GitHub repository and use the `vercel-staging` branch for staging. The checked-in [Vercel configuration](vercel.json) builds with `npm run build:hosted`, publishes `dist`, and routes app URLs to the frontend.
2. Copy the staging URL, publishable key and owner email into the matching Vercel environment using the names in [.env.example](.env.example). Keep service-role keys, database passwords and WhatsApp secrets in the backend. Apply and verify the database migrations against the intended project before deployment.
3. After the build passes, open the preview and check sign-in, password recovery and direct navigation to Customers and Reports. Promote the verified deployment in Vercel when it should replace the build on the public domain.
4. Where password recovery is enabled, configure Supabase Auth for the deployed origin and add `https://namma-cable.vercel.app/?recovery=1` to its allowed redirect URLs.

The web and Android apps share customer and billing data when configured for the same Supabase project. Vercel updates the web frontend. To update the Android frontend, build and install a new APK.

## Android APK

The latest verified APK in the maintainer's workspace is **NammaCable-Staging-v3-Fingerprint.apk**. It is a staging debug build with version code **3**, signed with the same certificate as the previous staging APK. The APK is distributed separately from the source repository.

- **Build output:** `android/app/build/outputs/apk/staging/NammaCable-Staging-v3-Fingerprint.apk`
- **SHA-256:** `12822bc492f7762af3b063b2b9fff69ad031609590bcff903447483dee42a110`

Copy the APK to your phone, open it, and allow installation from that source if Android prompts you. Sign in with your existing staging account. To try fingerprint unlock, go to **Settings → Turn on fingerprint unlock**, then close and reopen the app. First sign-in and account recovery still use Supabase authentication.

To build a staging APK from source, set the staging browser variables in a Git-ignored `.env.hosted`. With Android Studio and the SDK configured, run:

```powershell
npm.cmd ci
npm.cmd run android:sync
npm.cmd run android:open
```

Build a debug APK from Android Studio. Use the [Android release runbook](docs/PHASE-5-RELEASE.md) for SDK setup, versioning and release signing.

## Local development

Use Node.js 22.12+ and npm.

```powershell
npm.cmd ci
npm.cmd run dev
```

Without Supabase settings, the local development server offers a fictional-data preview. Use **admin** and **admin@123** for that preview. For a local backend, start Supabase with Docker and `npx.cmd supabase@2 start`, copy `.env.example` to `.env.local`, and fill in the local project details. Create a confirmed test owner in Supabase Auth and set `VITE_OWNER_EMAIL` to that address. Sign in with the owner email or the configured `Gokul` alias.

```powershell
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd test
```

For integration checks, use a disposable migrated database and run [billing](scripts/test-billing.sh), [operations](scripts/test-operations.sql), [automation](scripts/test-automation.sql), [WhatsApp campaigns](scripts/test-whatsapp-campaigns.sql) and [dispatch](scripts/test-whatsapp-dispatch.sql) in that order. The billing test creates fixtures used by the later checks. For a hosted build, configure `.env.hosted` and run `npm.cmd run build:hosted`.

Built with React, TypeScript, Vite, Supabase and Capacitor. See the [project roadmap](ROADMAP.md) for planned work.
