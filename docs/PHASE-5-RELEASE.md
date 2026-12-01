# Phase 5 release runbook

Keep the existing private web release available during staging. Phase 5 is prepared on `phase-5-whatsapp-android-release`. Changes to the production database, website, WhatsApp sender and Play listing are separate release decisions.

## 1. Supabase staging

1. Create **NammaCable Staging** in Supabase. Enable Email sign-in, disable self-service sign-up and create a confirmed test owner with an inbox you control. Use fictional customers, payments and receipts.
2. Copy the project URL, publishable key and test account email into a Git-ignored `.env.hosted`. Keep service keys, database passwords and account passwords in the appropriate dashboards or secret stores. Password sign-in accepts the test user's email. The existing Gokul alias remains tied to the configured owner email.
3. From the Phase 5 branch, run the commands below with the staging project reference. Review the dry run against the staging project before applying. Keep production unlinked while testing.

```powershell
npm.cmd ci
npx.cmd supabase@2 link --project-ref STAGING_PROJECT_REF
npx.cmd supabase@2 db push --linked --include-all --dry-run
npx.cmd supabase@2 db push --linked --include-all
npx.cmd supabase@2 functions deploy automation-worker --project-ref STAGING_PROJECT_REF
npx.cmd supabase@2 functions deploy whatsapp-webhook --project-ref STAGING_PROJECT_REF
npm.cmd run check:hosted
```

The production database already received later Groups and Reports versions before the WhatsApp draft. The `--include-all` option lets the CLI include those earlier unapplied WhatsApp migrations. Check the exact pending versions and backup before any eventual production push.

### Production verification

1. Confirm which Supabase project the Vercel environment targets. Keep the staging and production databases separate. Add the production site's hostname to the allowed recovery redirects and, when using web passkeys, to the relying-party configuration for that origin.
2. Before applying production migrations, identify a recent recovery point and rehearse restoring it into a separate project. Verify owner access, customer and billing totals, sample historical receipts, and anonymous access denial on the restored project. Use the verified production project link for the migration dry run.
3. Run [the monthly billing registration script](../scripts/configure-monthly-billing.sql) on the intended project. Confirm the workspace has automatic billing enabled with the expected day. Check the scheduled job and its run history in Supabase Cron, then compare a completed billing run to the expected eligible customers. The job is registered daily at midnight India time so it can catch up.
4. On the hosted web build, verify the browser security headers, owner sign-in, recovery email arrival, and payment and export with a designated test workspace. The [Vercel configuration](../vercel.json) permits requests to the current staging and production Supabase hosts. Update that allowlist if either host changes.
5. On a physical Android phone, verify fingerprint setup, cancellation, password fallback, receipt and CSV sharing, and recovery. Keep live WhatsApp disabled until a separate Meta test delivery and its webhook status pass.

4. Allow the staging web recovery redirect and `com.nammacable.app://auth/recovery` in Supabase Auth. Test Android recovery by requesting and opening the email link on the same app installation. The Android app exchanges a PKCE code. Web passkeys remain available on a supported origin. Native biometrics require a separately validated credential implementation.
5. For Play review, provision a separate confirmed **fictional reviewer workspace** on the backend used by the uploaded build. Use an email sign-in and a limited-lived review credential. Supply the password privately through Play Console **App access**. Keep this reviewer workspace separate from production owner data and WhatsApp automation.

[Supabase Edge Functions](https://supabase.com/docs/guides/functions/quickstart) / [Auth configuration](https://supabase.com/docs/guides/auth/general-configuration)

## 2. Meta WhatsApp setup and pilot

1. In Meta for Developers, add WhatsApp to a business app and open API Setup. Use a test sender and verify an allowlisted recipient you control. Send the Meta sample message. Save the sender Phone Number ID, WhatsApp Business Account ID and API version. Set up and verify the production business and number separately.
2. Submit English and Tamil templates for payment reminders, emergency notices, restoration notices and receipts. Use one positional body parameter, `{{1}}`, and no dynamic header or buttons for this implementation. Register the exact provider language code (for example `en_US`) shown on the approved template. Check Meta's regional rate for each approved category and set a conservative reservation ceiling in paise. Meta can reject templates that use an overly broad variable, so test the exact approved copy.
3. In staging Supabase Edge Function Secrets, set the following. Keep all credentials out of Git and browser build variables.

| Secret or control | Value |
| --- | --- |
| `AUTOMATION_WORKER_SECRET` | Long random bearer token for the worker. Store the same token in Vault when configuring Cron. |
| `WHATSAPP_ACCESS_TOKEN` | Meta token for the staging account and sender. |
| `WHATSAPP_PHONE_NUMBER_ID` | Sender phone-number ID from Meta. |
| `WHATSAPP_GRAPH_VERSION` | Supported Graph API version selected for the app. |
| `WHATSAPP_APP_SECRET` | Meta app secret for verification of signed callbacks. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | A distinct random token for Meta subscription verification. |
| `AUTOMATION_WHATSAPP_ENABLED`, `AUTOMATION_REMINDERS_ENABLED`, `AUTOMATION_BILLING_ENABLED` | Start with all three set to `false`. |

4. In Meta configure the callback URL `https://STAGING_PROJECT_REF.supabase.co/functions/v1/whatsapp-webhook` and use the verify token from the previous step. Subscribe the app and business account to `messages`. Confirm that a verification challenge succeeds and invalid signatures are rejected.
5. As staging database administrator, create a `whatsapp_accounts` row for the staging workspace owner and test Phone Number ID, initially disabled. Set `VITE_ENABLE_WHATSAPP_CAMPAIGNS=true` on the staging frontend, rebuild, and register template drafts in **Communication Centre**. An administrator verifies Meta approval, exact language code and cost and then sets `whatsapp_templates.approved` for the verified rows. This owner interface cannot approve templates. Set a small budget in the Communication Centre.
6. POST to the worker with its bearer token and `?health=1`. Confirm its health check result in **Communication Centre**. Record consent for the allowlisted contact. Enable the staging account and `AUTOMATION_WHATSAPP_ENABLED` for the test, preview and confirm a single campaign, then invoke the worker. Verify receipt on the device and the recorded delivery event.
7. Pilot individual and group reminders, emergency and restoration notice, and one automatic receipt. Test STOP withdrawal, budget exhaustion, cancellation, an uncertain provider response, duplicate webhooks, exact English/Tamil template codes and no cross-owner exposure. Enable and test automatic reminders in staging only after this passes.
8. Review timing and cost, then configure a short-interval Supabase Cron job to call the worker using its Vault-backed secret. Keep `AUTOMATION_BILLING_ENABLED=false` on a host already using the separate monthly billing cron. Record actual scheduler history. Uncertain messages require reconciliation before any retry. Keep manual WhatsApp available throughout the pilot.

[Meta Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/) / [Meta pricing](https://business.whatsapp.com/products/platform-pricing) / [Supabase secrets](https://supabase.com/docs/guides/functions/secrets)

### Operator checks

- Open **Operations → Payment reminders** or **Announcements**, then choose the WhatsApp send action. Pick an approved template and select one customer, a group or all eligible customers. Enter the announcement text for emergency or restoration templates.
- Select **Review recipients** to see the eligible count and maximum estimated spend. Select **Send on WhatsApp** once to queue the campaign. Check delivery history to distinguish queued and delivered messages. Verify the manual WhatsApp fallback while the worker is disabled.
- On Android, sign in and select **Settings → Turn on fingerprint unlock**. Close and reopen the app, and also test returning after one minute away. Test successful verification, cancelling the system prompt, and signing out to return to password sign-in. Signing out clears this device's opt-in. Verify both English and Tamil.
- Fingerprint unlock protects the app screen for an existing Supabase session. First sign-in and expired-session recovery still use account authentication. Android selects from the strong biometrics enrolled on the device.

## 3. Android build and device verification

Install Android Studio with API 36, Build Tools 36 and a JDK 21 Gradle JVM, then accept the SDK licence. Capacitor targets API 36 and bundles Vite assets. Configure the staging backend in `.env.hosted` when building a staging APK. Use a separate browser or app installation for production and staging accounts.

```powershell
npm.cmd ci
npm.cmd run android:sync
npm.cmd run android:open
```

In Android Studio use an emulator and at least one physical phone. Check cold start, sign-in and same-device recovery, back navigation, keyboard, offline banner, all five themes, English/Tamil layout, WhatsApp/portal opening, group CSVs in the Android share sheet and receipt sharing. Verify on an Android 15+ 16 KB environment and inspect the release bundle/APKs using Android Studio APK Analyzer, bundletool and zipalign as applicable. Capture real phone screenshots from the fictional workspace for the Play listing.

Create a unique **upload key** in Android Studio or with JDK 21 `keytool`. Keep the keystore backed up privately. Configure these environment variables through a trusted secret manager before running Gradle. Set `ANDROID_VERSION_CODE` to an unused increasing integer.

- `ANDROID_UPLOAD_KEYSTORE_FILE`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`.
- For GitHub Actions, put the encoded keystore in `ANDROID_UPLOAD_KEYSTORE_BASE64` in the protected `android-release` environment, then set the other three signing secrets and the non-secret frontend environment variables. Require release approval. Run **Android release** with the desired version code and download the verified artifact.

```powershell
npm.cmd run android:sync
.\android\gradlew.bat -p android bundleRelease
jarsigner -verify -verbose android/app/build/outputs/bundle/release/app-release.aab
```

[Capacitor setup](https://capacitorjs.com/docs/getting-started/environment-setup) / [16 KB Android checks](https://developer.android.com/guide/practices/page-sizes) / [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756)

## 4. Public pages, account deletion and Play Console

1. Select a monitored developer support mailbox and add it to `public/support.html` and the account deletion page. Confirm the legal business name, retention policy and disclosures. Publish the four legal pages and `legal.css` on a separate public HTTPS endpoint outside the private operator site. Verify publicly reachable privacy and deletion URLs in a signed-out browser.
2. Assign an authorized operator to review `account_deletion_requests`. Confirm identity through the support channel and record the state in the database. Review what account and associated data can be deleted or must be retained, follow the signed-off retention procedure, confirm completion to the requester and mark the request complete. The app records the request and audit trail. Data removal is an administrative workflow.
3. Create a Play Console developer account, choose the correct account type and complete identity verification and any device verification requirements, and pay the one-time US$25 registration fee. Create the app as **NammaCable**. Reserve `com.nammacable.app` through the first upload and enrol in Play App Signing.
4. Complete App Access, Data Safety, content rating, ads, target audience and applicable financial-feature declarations based on the feature set in the uploaded build. Review account identifiers, customer contacts and addresses, billing/payment history, message delivery events and provider handling. Confirm the merged Android permissions and actual SDK behaviour. The app records offline cash and UPI collections as ledger entries.
5. Use the supplied [512 px icon](store-assets/play-icon.png) and [feature graphic](store-assets/play-feature-graphic.png). Add real screenshots from the installed test app, a support email and public privacy/deletion URLs. Use the draft [English and Tamil listing copy](play-listing.md).
6. Upload the signed AAB to **Internal testing** first. Test release installation through Google Play and check pre-launch reports. For qualifying new personal accounts, move to a closed test and keep at least 12 testers opted in continuously for 14 days before applying for production access. Collect tester feedback and fix release blockers.
7. Obtain production access, submit for review and roll out gradually. Keep the current hosted release as the web rollback point. For WhatsApp rollback, stop the worker and disable the account and automation flags. Keep audit and ledger data intact.

[Play account setup](https://support.google.com/googleplay/android-developer/answer/6112435) / [Closed testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465) / [Target SDK requirements](https://support.google.com/googleplay/android-developer/answer/11926878)
