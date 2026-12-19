# Parking expenses (Parking quick action)

Base: main at 87f9a8611eb7f502a7901e8b27db7aad727b3651.

- Home-only secondary parking action above the existing refuel/charge FAB; four navigation links and original refuel dimensions/route remain.
- Reuses the existing vehicleExpenses parking category, scoped durable editor, journal, ownership/TCO, whole-shekel display, and offline outbox. City and place are optional, user-confirmed fields. Repeat-place suggestions are account/vehicle history only and never prefill old prices.
- Parking spend detail honors selected civil-day range, excluded expenses, unknown costs, free parking and legacy records without city/place. CSV and complete JSON backups preserve metadata.
- Receipt photo OCR uses local, lazy-loaded Tesseract Hebrew + English models (no third-party request, image upload, AI call or raw receipt persistence). PDF with embedded text and pasted text use explicit labelled fields. Ambiguous fields remain empty; user reviews before transferring into the editable form. A similar date/amount/place warns before a second expense is saved. It is not an exact cross-device receipt identity guarantee.
- OCR assets are loaded on demand rather than adding ~7 MB to each PWA precache; they are cached after use. Native packaging includes them. Cold offline OCR on the web may be unavailable; manual entry remains available.
- No external reverse-geocoding provider exists in this repository; city is manually selected/entered or read from the receipt, not guessed from GPS. No live payment, parking timer, or automatic charge.
- Owner-console usage follows existing opt-in event counters: entry opens, successful local saves, receipt attempts/applied/failed. No city, amount, location or receipt text are reported.

## Release gates

Do **not** deploy this branch automatically. Firestore rules must be updated before introducing the optional city/place writes. Older already-installed clients use an exact-key allowlist and would reject newer parking records with these fields when reading (and consequently omit costs); coordinate a reader-compatible app update or a backwards-compatible storage strategy before rolling out metadata writes. No production rules, hosting, OTA, Android release, or version bump is part of this PR.

Run emulator UI regression and rules tests in CI and validate camera/gallery input on actual Android and iOS; local OCR smoke receipts are synthetic, not a measured accuracy guarantee on paid or damaged real-world receipts.
