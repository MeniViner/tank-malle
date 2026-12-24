# Android Auto: fuel-first projection (draft)

Base: unified release 4b53bdafe9193bd4769fb4096d2b6857e5234e4d. Android Auto projection only; no change to phone/tablet UI, OCR, Firebase rules, storage or dependencies.

## Capability matrix

| Capability | API 1–5 | API 6–7 | API 8 | API 9+ |
|---|---|---|---|---|
| Fuel POI map, search, station details and external navigation | Standard templates | Standard / tabs | Standard / sectioned | Vector map + search header, fallback |
| Home: fuel range, map and search | Grid | List | Grid section | Branded condensed cards |
| Fuel and range | Range destination | Dedicated fuel tab | Sectioned fuel tab | Sectioned fuel tab with gauge |
| Previous fuel-specific summary and most recent fill-up | Range details (subject to host limit) | Home + fuel tab | Mixed sections | Mixed sections |
| Station filters | Standard list/search | Standard list/search | Standard list/search | Host-provided chips (all/visited/recorded price) |
| Station price comparison for routing | 40 L recorded estimate | 40 L recorded estimate | 40 L recorded estimate | 20/30/40/50 L chips when dated structured prices exist |
| Refuel draft and full prior fuel history | Parked-only action | Parked-only action | Parked-only action | Parked-only action |

The host renders chrome and controls, may hide or recolor features and decides the usable capacity. Core POI search, read-only information and navigation do not use a parked-only delegate. Creating a draft, permissions, and full history intentionally remain parked-only. Never draw arbitrary UI on map surfaces, bypass host driving restrictions, or restore unrelated finance, maintenance and document views. POI category and minCarApiLevel=1 remain unchanged. Old recorded prices are not current quotes; no cost is computed from formatted text or invented for unvisited stations.

## Verification gates (not executed in this environment)
- Android QA native unit tests (new API 6/8/9 tab, chips, dated price, filtering and old host regressions) and lint.
- Android OTA compatibility: this is a native shell change, so it needs a new signed APK/AAB/runtime and compatible signed channel, not an OTA for an older APK.
- DHU and physical head-unit check: narrow/wide screen, RTL/LTR, day/night, motion restrictions, search/map fallback, navigation, controls with low content limits. Confirm actual rendering on the host, not just serialized templates.
- Play policy review: https://developer.android.com/docs/quality-guidelines/car-app-quality and https://developer.android.com/training/cars/apps/poi.
- Do not merge or release ahead of PR #96 exact-head tests and release gates. Family sharing and owner console remain separate drafts.
