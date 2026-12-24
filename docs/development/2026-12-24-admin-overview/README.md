# Admin overview & scan reporting follow-up

Stacked on the 1.12.0 release branch; no production changes, migration, rules changes, engine threshold changes, or new telemetry writer.

## Existing system reviewed

| Surface | Existing source and contract | Work in this change |
| --- | --- | --- |
| Owner desktop overview / monitoring | `OwnerConsole`, `ownerConsole/telemetry`, server probes, Hosting build-info, Firestore fuel-price automation, public scheduled GitHub runs | Promote service status and exceptions, timestamp/coverage state, stale price/job/telemetry signals, and report links. One scheduled-job read instead of loading unrelated GitHub endpoints. |
| Product / sync / API / cost | `Admin`, `AdminOperations`, `adminOperations/journey` (GA4 funnel/operations), `adminOperations/latest` (Cloud Monitoring), published user summaries | Show measured funnel counts and local saves/server acknowledgements/late acknowledgements/OTA failures/missing runtime channel (404) when supplied, with source limits. Do not treat acknowledgement differences as failed writes or a funnel count as active users/vehicles. Preserve existing detailed product, expenses, API, Android Auto, and parking reports. |
| Scan / Gemini | `ScanAccuracy`, `ScanInvestigation`, `scanSamples` existing legacy/v2 records, optional `scanImages`, `appConfig/scanTuning` | Shared read-only reporting model, bounded 7-day executive slice, full detail 7/30/90-day windows. Separate v2 automatic, confirmed, manual, failed, cancelled, legacy, unknown; per-attempt, per-observed-session, per-display-task totals; local/cloud delivery; coverage and save agreement scope. Detailed time/version/device/source breakdown, technical/invalid-capture links, provider stages, retained image-on-demand inspection and existing tuning readout. |
| Users / feedback / prices / operations / security | Existing bounded profile and published summaries, feedback tracked locally, price journal, delivery/backups, external provider consoles | Preserve functionality, link operational exceptions to existing views, retain existing per-device feedback caveats, and bind owner-console authorization to the current UID. No additional personal fields or ledger reads. |

## Definitions and limitations

- Session keys include UID; display tasks additionally include kind. Counts are unique **within the loaded window**, not lifetime journeys. Automatic/confirmed task buckets mean a delivery was observed in that window; they are not claims of the final outcome of the full session. Legacy or unknown records cannot establish no delivery, so those tasks remain unknown unless a modern delivery is observed.
- Confirmed v2 offers are not automatic readings or OCR failures. A no-delivery bucket must not be interpreted as a misread. The explicit legacy comparison remains separate, with no inference of confirmation.
- A comparable v2 saved value requires a delivered value, saved form value, actual applied display mask, no protected field or multiple attempt attribution, and compatible field-origin information. Comparison measures agreement to the form, never independent visual truth. No learning eligibility or accuracy percentage is asserted.
- Cloud stages describe attempts (not billable provider calls). A preflight or generated stage without an answer does not prove a failed provider request. Old fallback data is distinguished from modern verified delivery.
- Overview fetch caps at 250 records; full windows cap at 3,000. Each reads one extra record to detect truncation and flags parse omissions. A period is a rolling time window; daily bars use UTC and include both partial boundary dates. Only uploaded records are measured. No scan photos are loaded for the overview. Each visited full period is cached for that view and reset on refresh/account switch.
- OTA channel-missing events (404 for the installed runtime) are reported separately from update failures; a missing published channel is not a failed download or installation, counts are measured events and not unique devices. Missing counters from older snapshots remain unknown.
- Existing telemetry does not establish exact active-user/vehicle totals, definitive sync failures, visual OCR accuracy, or a complete provider-request census. These remain explicitly unavailable; deeper backend instrumentation is a separate decision.

## Verification

Read-only unit tests cover mixed legacy/v2, confirmed vs auto, session/display grouping, scoped attribution, incomplete saves, cloud stages and UTC days. Extend owner-console E2E with emulated v2 data, exception drill-down, outcome filters, desktop/mobile rendering and blocking access on switch to an unprivileged account. No production data is seeded or read by tests.
