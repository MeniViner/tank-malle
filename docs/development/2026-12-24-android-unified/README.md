# Android unified release 1.12.0

- Base: `345a33ed3bb86cc3ae6a8be715fb02d96931e8bb` (GitHub main, PR #95). The public web currently reports version 1.11.20 with a different commit, `77737426bc1d18c3b6693bf4db6b078c15629e64`, which GitHub does not resolve. The accessible main includes the corresponding web changes. Exact provenance of the live binary still needs reconciliation.
- Integrated local `codex/auto-tabs` head `937fb9e`: Engine 11 production candidate with conservative review, cloud eligibility and visual/provenance gates; Android Auto recovery, station POIs, car dashboard and tablet layouts; app links. Isolated PP-OCRv6 experiments and Scan Review are not production dependencies.
- Preserved web settings, parking metadata and local receipt OCR, notification preferences, quick actions, web icon changes and existing security hardening. Enabled the refuel/parking switcher, compact parking form and foreground parking reminder on Android. A reminder while the app is suspended/closed is not promised; calendar export remains the alternative. Native-specific share, auth, insets, update and system behaviors remain native.
- PR #89 uses a superseded data-storage strategy; #93 and #95 carry its compatible successor. PR #88 is incorporated in the local candidate. PR #19 is an older scanner experiment; preserve history and close only after the replacement is verified. PR #80 remains an isolated OBD lab (not a production capability). PR #91 is blocked by missing repository WIF variables and manual IAM provisioning; do not merge it blindly and break scheduled jobs.
- Phone: existing Play-installed version 1.11.21, build 33. Release candidate 1.12.0, build 34, subject to confirming Play version codes before upload.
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

## 1.12.0 release review and Avi feedback closure

- Version: 1.12.0 (user-directed); Android versionCode 34 remains reserved pending store verification. PR #96 was converted to draft before review to prevent the earlier merge gate from publishing an incomplete candidate.
- Scanner reporting: enable the optional v2 evidence and provenance for both production web and Android. Confirmed readings report the presented value separately from the training guess; they are not automatic readings and no confirmed crop is submitted to training. Owner Gemini summaries use the presented reading, including confirmed values. The production Firestore rules fetched on 24 December matched main exactly and did NOT support v2. Deploy and verify the tested rules BEFORE any new client is distributed; older clients remain supported.
- Android Auto: restart sensors when permissions are granted; use the shared native per-litre formatter. Keep branded tabs/condensed cards, station map, station search with price and address, details, nearby station and fuel/range context, measured consumption and a parked-only fuel history. Do not project unrelated expenses, maintenance, insurance, or ownership graphs. The existing MapLibre 3-error recovery, search preservation, device-transfer rules and cluster projection tests are retained.
- Avi feedback report (22 December): keep the three different cost bases explicit, with identical calculations for matching vehicle/period; add a synthetic regression for 1.03, 0.93, 0.71 and 1.00 shekel/km. Clarify estimated monthly distance and unallocated legacy insurance invoices (do not guess their type or change records).
- Deduplicate identical station IDs across nearby and history, preserving a history badge and price. Keep distinct IDs even if the names match. Preserve completed maintenance links, add a user-initiated existing-service link and show the projected next due date before saving. Correct synthetic demo mileage, account sign-in terms, device-versus-account notification explanation, chart initial viewport and return-to-latest control, title clipping, opaque bottom bar, export/recovery labels, and pre-save validation feedback.
- Existing journal filters, manual export/recovery, price-change alert, sustained consumption detection, and distance reminder thresholds are preserved. The feedback's separate new product proposals (scheduled external backups, shared family vehicle access, budget alerts, predictive refuel/maintenance advice, expanded map and advanced filters) are not claimed as implemented by these bug fixes; they need independent requirements and validation. Do not silently change users' financial records to reconcile differing statistical denominators.

Verification: initial local full Vitest run timed out in a pre-existing 5s OCR performance test under concurrent load; the serial run passed. Android packaging initially failed incrementally; retry succeeded. QA Debug unit tests: 57 passed; lint: 0 errors / 25 warnings, no DataExtractionRules; physical Samsung QA instrumentation: 6 passed including RTL/LTR dense-pin fit. Release-specific smoke and final post-review test/CI outcomes are recorded separately before publication.


## Critical review of 24 December
- The manual odometer suggestion is now a placeholder, not editable input. A complete typed/pasted reading remains unchanged. Three digits complete the prior thousands block only on leaving the field if the candidate is not below the prior reading; near a rollover, the complete reading is required.
- Rules reject forged per-vehicle community benchmark IDs, require an existing owned vehicle, and preserve the single legacy UID document for older clients. Existing samples are not declared authentic; multiple real vehicles and legacy rows remain a residual abuse surface.
- OCR images must have a matching sample, uid and creation timestamp; both timestamps are bounded to one day ahead of server time. Existing retention cleanup still applies. The automated learner currently receives no independent visual proof and therefore cannot tune global acceptance thresholds from client labels alone.
- XLSX materialized tables are bounded to 20,000 rows, 256 columns and 250,000 cells; malformed/excessively sparse imports fail explicitly.
- Restore Car App minimum API 1 from main; native features continue to be runtime-gated. Physical older-host validation remains outstanding.
- Family sharing is being handled independently, not in the stabilization PR. No production rules/client deployment until final CI and native release smoke pass.

## Consolidated candidate and store rollout (24 Dec, afternoon)

- PR #96 now contains PR #97 (family vehicle sharing), PR #98 (owner console), PR #99 (fuel-first Android Auto) as ancestors. There is one release head, not four independently deployable releases. The first consolidated head was `5812204`. Individual branch test receipts do not replace the full checks on the eventual release head.
- The connected phone's installed Play base APK was read without modifying the app or its data. Embedded build info confirms 1.11.21, versionCode 33, commit `937fb9e6a21070b2d7e3e1d06c353d6b1069b0d4`, `native-personal`, runtime `d5d9ac1eb6203d9d22004cbde906e3b44fe2a773841c0b9cada3b92ebe217886`. The old client creates the scan sample first, then optional images with the same UID and timestamp, then attaches the label. The upgraded rules retain that legacy shape; v2 evidence and provenance are optional, and the image linkage tests exercise the existing parent sequence. The old production rules do not accept new v2 writes. Rules must be deployed and verified before introducing the new client; do not roll rules back underneath a distributed v2 client.
- Play Console verified the highest uploaded versionCode was 33 (internal testing, 1.11.21); the closed Alpha track remains 32 (1.11.20). Production access is not yet enabled. Build 34 is the next candidate; upload to the existing internal testing track, not an unapproved production rollout. Check again before uploading.
- A previously failing APK packaging run now has an actual stack trace: Actions run `51588794705`, `:app:packageQaRelease`, `IncrementalSplitterRunnable`, caused by `java.lang.OutOfMemoryError: Java heap space` in ApkFlinger. The OTA workflow uses a CI-only bounded worker count and increased heap, not a retry or skipped test. This is a confirmed cause of that run; the old run with no stack trace cannot be retroactively diagnosed with certainty.
- The Android Auto numeric spans were not serializable on the native test host after adding richer templates. Numeric labels are plain strings; original branded gauge/logos, tab style and filter chips remain. The revised #99 head `8002131` passed all 60 native unit tests, lint and 6 connected QA device tests, and its OTA workflow passed. The consolidated head also passed local QA unit/lint/connected instrumentation. Car-host field validation is still a separate step after internal distribution.

### Ordered release gates

1. Freeze the exact consolidated commit and verify all GitHub CI jobs including OCR E2E, rules, Android OTA and APK jobs. Verify QA device and release-minified bridge tests on that exact content. Keep the production app installed; never uninstall it to bypass a signature mismatch.
2. Prepare and verify the compatible Firestore indexes and rules with the same candidate; confirm any new indexes are READY. Save the previous live rules outside Git for a controlled rollback (only before new-client distribution). On 24 December the fetched live rules exactly matched pre-release `main` (SHA-256 `70d57ff1a0eee0ac9c8648f2538684dadde64a6ff13cd21ac82c2cc6643f8271`). Do not confuse Hosting deployment with rules/index deployment.
3. Merge the verified PR to `main` without unrelated commits. Verify the final source identity and build a signed personal AAB with matching Firebase configuration and versionCode 34 (if still unused). Verify the bundle, embedded commit/version, upload certificate, minification and native-library alignment; use the dedicated smoke emulator, not the production phone for upload-key APK installs.
4. Prepare a signed OTA baseline for the exact personal wrapper runtime, publish only under that runtime, verify the external manifest/ZIP and signature, and do not overwrite the legacy channel with incompatible native content. Deploy and verify compatible rules before Play distribution. Review product privacy/data-safety declarations in the current console; do not assert unverified policy compliance.
5. Submit the verified AAB to the existing Play internal testing track and confirm the resulting release state. Test Play-signed upgrade on the existing phone, OCR under actual movement/zoom, Android Auto on a physical car host, and family sharing with two authorized accounts before broader rollout. An artifact or a saved draft is not a published release.
