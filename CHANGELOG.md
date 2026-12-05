# Changelog

## 0.2.0-beta.2 – 2026-12-05 (pre-release)

- **Export & import** in the panel: JSON (complete), CSV (Excel-friendly) and a printable
  PDF overview with QR codes. Import of JSON exports and CSV files (also with German column
  names); duplicates are skipped, invalid entries listed with the reason, areas matched by
  name. New admin service `matter_vault.export`.
- **Dashboard card** `custom:matter-vault-card` with visual editor (title, area filter,
  QR codes on/off). Registered automatically, shows codes only to administrators.
- **Settings** in the panel and as options flow: mask codes by default, log revealed codes
  (show, copy, details, print) in the logbook with the user – without the code itself.
- Panel and cards update live via the `matter_vault_updated` event (no payload).
- Fix: register the card only after the frontend has installed its custom-element
  registry, otherwise the card could randomly fail with "Custom element doesn't exist".

## 0.2.0-beta.1 – 2026-12-05 (pre-release)

- Brand icon shipped in `custom_components/matter_vault/brand/` (shown by Home Assistant 2026.12+).
- **Sidebar panel** (admins only): overview with statistics, search, filters and code cards;
  codes masked until revealed.
- Add codes by camera scan, photo of the sticker or manual input; native `BarcodeDetector`
  with bundled jsQR 1.4.0 fallback.
- Detail view with large QR code, decoded data, copy, edit and delete.
- Link codes to Home Assistant devices and areas (Matter devices listed first).
- Label printing: A4 3 × 7 sheets and 62 mm label rolls; remembers printed labels.
- Admin-only websocket API (`matter_vault/codes/*`, `matter_vault/labels/printed`,
  `matter_vault/decode`) with QR images rendered by `segno`.
- Localised error messages with machine-readable reasons (e.g. wrong check digit,
  foreign QR code, duplicate code).
- Scanned non-Matter QR codes are reported as such instead of as a wrong pairing code.

## 0.1.0

- Initial integration skeleton: config flow (single instance), persistent storage.
- Matter onboarding payload codec (QR `MT:` payload, manual pairing code, Verhoeff check digit).
- Admin-only services: `add_code`, `update_code`, `remove_code`, `list_codes`, `decode_payload`.
- German and English translations.
- UI mockup with screenshots in `docs/mockup`.
