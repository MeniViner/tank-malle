# Android unified release 1.11.22

- Base: `345a33ed3bb86cc3ae6a8be715fb02d96931e8bb` (GitHub main, PR #95). The public web currently reports version 1.11.20 with a different commit, `77737426bc1d18c3b6693bf4db6b078c15629e64`, which GitHub does not resolve. The accessible main includes the corresponding web changes. Exact provenance of the live binary still needs reconciliation.
- Integrated local `codex/auto-tabs` head `937fb9e`: Engine 11 production candidate with conservative review, cloud eligibility and visual/provenance gates; Android Auto recovery, station POIs, car dashboard and tablet layouts; app links. Isolated PP-OCRv6 experiments and Scan Review are not production dependencies.
- Preserved web settings, parking metadata and local receipt OCR, notification preferences, quick actions, web icon changes and existing security hardening. Enabled the refuel/parking switcher, compact parking form and foreground parking reminder on Android. A reminder while the app is suspended/closed is not promised; calendar export remains the alternative. Native-specific share, auth, insets, update and system behaviors remain native.
- PR #89 uses a superseded data-storage strategy; #93 and #95 carry its compatible successor. PR #88 is incorporated in the local candidate. PR #19 is an older scanner experiment; preserve history and close only after the replacement is verified. PR #80 remains an isolated OBD lab (not a production capability). PR #91 is blocked by missing repository WIF variables and manual IAM provisioning; do not merge it blindly and break scheduled jobs.
- Phone: existing Play-installed version 1.11.21, build 33. Release candidate 1.11.22, build 34, subject to confirming Play version codes before upload.
- Cumulative field exports imported read-only from the phone: latest contains 80 labelled images and 423 attempt records, including 7 newly labelled images versus the previous export. All 80 source-image hashes match. Joined against the original reference: 77 verified, 3 requiring adjudication. These are a deliberately hard odometer-review dataset, not a random sample of production trips. Raw evidence, identifiers, source photos and credentials remain local and are not committed. No unvalidated learned models are enabled.
- Initial local integration checks: 1,691 unit tests passed (7 documented skips), 313 Firestore Rules tests passed, 18 focused Chromium tests passed, production build and lint passed (20 warnings, existing budget). Final checks must be repeated for the exact release commit.
- Release gates: exact commit CI green, signed APK/AAB verification and native test, live rules compatibility for added scan evidence/provenance, no destructive install on an existing Play-signed device. Physical Android Auto host and camera behavior still require field validation. Preserve rollback and do not discard the preexisting worktrees.

## Follow-up: physical phone OCR feedback (24 Dec, 12:58 local)

Pulled the cumulative reviewer export privately: 105 answers, 516 attempts;
25 new answers (24 match the independent reference, one requires adjudication),
93 new attempts, of which 46 completed and 47 interrupted. All 105 original
reviewer assets match their SHA-256 keys. Four documented view/zoom recoveries
across the cumulative study (one in the new answers). No private data or images
are committed. Offline whole-frame replay on the 24 new reference-matched hard
cases, without simulated journal history or cloud, abstained on all 24 (21
eligible cloud crops, median 1008 ms). This is a failure-selected dataset,
not an accuracy estimate for normal scans.

Product changes use the existing Engine 11 and two-step scan. Camera zoom now
supports up to 12× centered digital crop and up to 20× combined zoom where the
physical track supports it. Preview and worker use the same crop, and pending
frames are invalidated on zoom changes. A weak full odometer row with actual
optical alternatives can offer up to three journal-ranked readings after
local recovery (and eligible cloud fallback); never auto-accept an inferred
digit, never turn a typed guess into verified optical evidence. No fabricated
confidence percentages. Manual input pre-fills only the stable prefix on focus,
with history loaded and no following record; near a thousand boundary (last
200 km) leave the entire field available. Prefix alone is neither persisted nor
saved. Existing single-choice review remains when no alternatives are present.
