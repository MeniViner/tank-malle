# Family vehicle sharing — integrated draft (not ready to merge)

## Implemented
- The owner's original Firestore vehicle and records stay canonical. No copied car, journal, or shadow accounting.
- Random 7-day invitations: link access alone never grants data access; link invitations carry no email. Verified-email invitations are discoverable only by the account with the matching verified email. This creates an in-app invitation; no outbound email service is configured.
- Request → explicit owner approval (atomic grant + request consumption), rejection, revoke, and member leave; owner/member listings scoped by UID. A guest cannot access the owner's profile, private pricing rules, unrelated vehicles, global queries or notification states.
- Normal vehicle selector, Home, Journal and fillup form now accept approved guest vehicles. Guest IDs encode the owner/vehicle/member tuple so identical raw vehicle IDs under different accounts cannot collide. Only the selected synthetic key is session-scoped; the actor UID and canonical owner path remain distinct. Revocation removes the vehicle and falls back to an owned vehicle.
- A guest can add and edit fillups and supported care records through the existing screens. Tank observations/plans can be created on the canonical vehicle. Shared writes use live, server-acknowledged transactions including a membership/vehicle check and compare-before-write, not the personal offline outbox. Vehicle archive/delete, record deletion, document editing, imports and sharing management are owner-only. No guest Android Auto/trip/benchmark/telemetry publication under the wrong account.
- Record attribution is immutable and separate from the existing record schema. Labels identify the creator, not the latest editor, in the journal and tablet receipt. Guest chooses a short display name when requesting access. Owner defaults to their account name. Old records without attribution remain unlabeled. Revocation preserves records and author labels. New normal owner refuel/maintenance/observation/plan creations stamp attribution while an approved member list is live.
- Small management page accessible from Account and Vehicle Manager; owner and guest shared-car badges. The incoming grant opens the normal Home after approval.
- New account/vehicle deletion flow revokes/cleans up grants, requests, invitations and (for erased owner vehicles) attribution subcollections. Server rules disable access when membership or either account is removed/deleting, or the vehicle is archived/deleting.

## Validation / reproducible
The isolated browser test runs two real emulator-authenticated accounts with identical own raw vehicle IDs. It requests via link, ensures no premature grant, approves, opens ordinary Home, adds and edits an ordinary fillup on the owner's original vehicle, verifies the other user's private car was unchanged, checks the creator label, revokes, and verifies both fallback and owner history retention.
Rules tests cover cross-account/private data isolation, unverified/wrong/mixed-case email, expired/revoked invite rejection, owner-only approval, atomic author binding, immutable attribution, edits by a second approved guest, membership/account/vehicle revocation, and deletion restrictions.

```sh
RULES_FIRESTORE_PORT=8186 npx --no-install firebase emulators:exec --config firebase.sharing-test.json --only firestore --project demo-family-vehicle-sharing 'vitest run --config vitest.rules.config.ts'
npx playwright test --config playwright.sharing.config.ts
npx tsc -b
npm run lint -- --quiet
npm test
```

## Before release / known boundaries
- Sharing is an **online-only guest workflow**. The app does not hydrate shared rows from its custom offline cache or queue them in the personal outbox. The existing Firebase SDK persistent cache may still contain previously authorized reads; the UI will not render a guest vehicle or record from a cache-only snapshot. Previously viewed data cannot be remotely unseen, and persistent SDK storage isolation/cleanup and offline revocation scenarios still need security/device validation. Guest native Android Auto, trip capture, guest offline edits, durable drafts/retries across full reload, bulk imports, and guest document edits are intentionally excluded. Test care forms, stats, multi-tab/offline transitions, native invite handoff plus Android QA.
- Extend owner attribution to parked-stop creation, imports, interrupted/retried operations and periods when sharing metadata is unavailable. Add an owner-selected alias beyond the account display name. Do not fabricate authors for prior records.
- Account erasure now anonymizes creator identity (UID and display name) across canonical author metadata, including vehicles no longer shared with that account. The original records and timestamps remain with the owner; the journal shows a neutral deleted-user label. Direct invitations addressed to the current verified email are also removed. The required collection-group index on recordAuthors.authorUid must be deployed and READY before release; failed anonymization blocks profile/Auth erasure and is retryable. Free-text notes and previously exported data are not scrubbed. This is the supported app deletion flow; out-of-band Auth/profile deletions or clients predating sharing do not invoke this step and may need support-assisted cleanup.
- Define behavior for legacy clients that delete and restore a vehicle with the same ID while sharing data exists. New-client deletion explicitly revokes sharing; rules deny orphan/archived vehicle access.
- Direct email invitations do not send email; recipient sees them after verified sign-in or owner can copy the link. No new backend dependency or Firebase plan change. Update release guides and owner console aggregate usage/outcome visibility (without UID/email) before shipping.
- This PR is stacked on the 1.12.0 release workstream and must be independently reviewed and retested after rebasing against the final merged release. Do not deploy from this draft.
