# Family vehicle sharing — foundation (draft, not ready to merge)

## Implemented
- Canonical records remain under the vehicle owner's existing Firestore subtree. No copied vehicle or second journal.
- Random 7-day invitations: link access alone never grants data access; link invitations carry no email. Verified-email invitations are discoverable only by the authenticated account with the matching, verified email. This creates an in-app invitation; no email delivery service is configured.
- Request → explicit owner approval (atomic grant + request consumption), rejection, revoke, and member leave; owner/member listings scoped by UID. The member cannot access owner profile, private pricing rules, other cars, global queries or notification states.
- Members are authorized to read only the live shared vehicle and its canonical records, create records with a validated attribution document in the same batch, and edit permitted vehicle/record fields. Vehicle archive/delete, record deletion and sharing management remain owner-only. Full mode transitions and the normal guest UI are not yet implemented.
- Record attribution is immutable, separate from the existing record schema, and labels creator rather than latest editor. Existing readers display the name in journal and tablet receipt. Old rows without attribution remain unlabeled. Removal preserves history. New normal owner refuel/maintenance/observation/plan creations stamp attribution while an approved member list is live.
- Management page, entry links from Account and Vehicle Manager; owner vehicle badge. Recipient can accept/request/leave. No parallel guest vehicle journal.
- New account/vehicle deletion flow revokes/cleans up grants, requests, invitations and (for erased owner vehicles) attribution subcollections. Server rules disable access on deletion/archive. Tests use an isolated emulator.

## Not ready for release
- Guest selection must be integrated into the existing active vehicle provider and history/entry flows with explicit actor UID and canonical owner/vehicle path. Existing durable outbox, retry, conflict/reconciliation, undo, device scope and export paths are owner-UID-bound and must not be bypassed. The management page currently shows approved incoming grants but cannot select a guest vehicle. Do not ship or deploy this draft foundation as a finished feature.
- Extend owner attribution to parked-stop creation, imports and interrupted/retried operations; current owner stamping uses a live approved-member snapshot, so attribution may be absent when the sharing metadata is unavailable. Implement stable owner alias selection if needed. Do not fabricate authors for prior records.
- A deleted member's UID and chosen display name remain in the historical author document stored in someone else's vehicle. A deliberate cross-account data retention/anonymization policy and implementation is required before claiming complete account erasure. Do not silently erase the vehicle's history or disclose identity via analytics.
- Define behavior for legacy clients that delete and restore a vehicle with the same ID while sharing data exists; current new-client deletion explicitly revokes sharing and rules deny orphan/archived vehicle access.
- Add invite-to-active-vehicle browser and Android tests with multiple real authenticated test accounts, test offline revocation and cached reads, confirm invite links round-trip through native sign-in or use web, update privacy/consent and owner console aggregate usage/outcome visibility (no UID/email).
- Direct email invitations do not send email; recipient sees them after verified sign-in or owner can copy the link. No new backend dependency or Firebase plan change.

## Test
```sh
RULES_FIRESTORE_PORT=8186 npx --no-install firebase emulators:exec --config firebase.sharing-test.json --only firestore --project demo-family-vehicle-sharing 'vitest run --config vitest.rules.config.ts tests/rules/vehicle-sharing.rules.test.ts'
npx tsc -b
npm run lint -- --quiet
```
