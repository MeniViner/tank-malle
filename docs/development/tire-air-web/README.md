# Refuel tire-air reminder, Hosting candidate

- The existing pump-price question is unchanged. Finish opens a separate reminder only when an opted-in interval is due. The user can mark air filled, snooze for five minutes, or wait for another refuel.
- The browser keeps the opt-in and alarm deadline separately per signed-in account and own fuel vehicle; it does not sync settings between devices. Imported fuel records and charging do not count. Account and vehicle erasure clear the associated local state. No new Firestore collection, Rules, or index is needed for this feature itself.
- Snoozing does not mark completion. The web page presents the same choices when the time has passed and it is visible. The browser can play a short tone if sound is allowed and the audio context is still active. Closing the page, running in the background or blocking sound can delay or prevent the tone; this version does not send a push notification.
- The review branch is based on the unified code in PR #96. Shipping that whole Hosting build also ships the new web sharing, erasure and admin flows. Verify their matching production Rules and the enabled `recordAuthors.authorUid` collection-group index before promotion. Emulator results do not verify production provisioning. Do not include Rules, indexes, Functions, Play or OTA in a Hosting-only deployment.
- For a browser verification with non-production test data: `npm run test:e2e -- --project=chromium e2e/tire-air-reminder.spec.ts`; family sharing and former-guest account erasure: `npx playwright test --config=playwright.sharing.config.ts`.

## Android 1.12.1

The same per-vehicle flow runs in the native shell. A five-minute snooze requests notification permission on explicit interaction, schedules an inexact local alarm and retains the in-app deadline when permission is denied. Android may defer delivery. Switching active vehicle reconciles the pending alarm. Check foreground, background, repeat snooze, cancellation and logout on a signed device before rollout.
