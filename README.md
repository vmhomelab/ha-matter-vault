# Matter Vault

Home Assistant integration that keeps the **QR codes and manual pairing codes** of your
Matter devices safe – so you never have to search for a tiny sticker or a lost box again.

> Status: **beta (0.2.0-beta.2)**. Pre-releases are built from the `dev` branch, which is
> the default branch until the first stable release.

## Installing a beta version via HACS

1. Add this repository as custom repository (see *Installation* below).
2. Open **Matter Vault** in HACS → **Download**.
3. Expand **Need a different version?** and pick the newest `v0.2.0-beta.*` (marked *pre-release*),
   download, then restart Home Assistant.

![Matter Vault panel](docs/screenshots/desktop-list.png)

## Features

- **Sidebar panel** (admins only) with overview, search, filters (linked / not linked / area)
  and one card per device. Codes are **masked by default** – QR code blurred, pairing code
  hidden – until you click *Show*.
- **Add codes three ways**
  - *Scan QR code* with the camera (needs HTTPS, see below),
  - *Photo* – take or pick a picture of the sticker (works on plain HTTP too; on phones this
    opens the camera app),
  - *Type in* the `MT:…` content or the 11/21-digit pairing code.
- **Detail view** with a large, scannable QR code, the pairing code and all decoded data
  (vendor/product ID, discriminator, commissioning transports).
- **Link codes** to a Home Assistant device and area. Matter devices are listed first;
  choosing a device pre-fills name and area.
- **Print labels** – A4 sheets 3 × 7 (63.5 × 38.1 mm, Avery L7160-compatible) or 62 mm
  label printer rolls (62 × 29 mm). Tracks which codes already have a printed label.
- Decodes QR payloads according to the Matter Core Spec (5.1), derives the manual pairing
  code from the QR code and validates the Verhoeff check digit. Detects mismatching
  QR/manual codes, duplicates and foreign (non-Matter) QR codes – with clear,
  localised error messages.
- **Export & import** – JSON (complete, re-importable), CSV (Excel-friendly, `;`, UTF-8)
  and a printable **PDF overview** with QR codes. Import accepts the JSON export or any CSV
  with a `name` and `manual_code`/`qr_payload` column (German headers like *Kopplungscode*,
  *Bereich*, *Notiz* work too). Existing codes are skipped, invalid rows are listed with
  the reason; areas are matched by name, so a backup can move to another instance.
- **Dashboard card** `custom:matter-vault-card` – all codes or only one area, with or
  without QR codes, visual editor included. Loaded automatically (no Lovelace resource
  needed) and only shows codes to administrators.
- **Settings** (panel ⚙ or *Settings → Devices & services → Matter Vault → Configure*):
  *mask codes by default* and *log revealed codes in the logbook* (who showed, copied,
  opened or printed which code – never the code itself).
- Panel and cards **update live** when codes or settings change (other tab, other user,
  service call, import).
- Stored in `.storage/matter_vault` (file mode `0600`) – part of every Home Assistant backup.
- German and English UI. Works with light and dark themes and on phones.

| Add (photo / camera / manual) | Details | Label (62 mm) |
|---|---|---|
| ![Add](docs/screenshots/add-dialog-detected.png) | ![Details](docs/screenshots/detail.png) | ![Label](docs/screenshots/label-62mm.png) |

| Dashboard card | Export & import | PDF overview |
|---|---|---|
| ![Card](docs/screenshots/card.png) | ![Export & import](docs/screenshots/export-import.png) | ![PDF overview](docs/screenshots/export-overview.png) |

### Dashboard card

```yaml
type: custom:matter-vault-card
title: Küche          # optional, default "Matter Vault"
area: kuche           # optional area_id – only codes of this area
show_qr: false        # optional, default true
```

## Installation (HACS, custom repository)

1. HACS → ⋮ → *Custom repositories* → `https://github.com/vmhomelab/ha-matter-vault`,
   category *Integration*.
2. Install **Matter Vault**, restart Home Assistant.
3. *Settings → Devices & services → Add integration → Matter Vault*.
4. **Matter Vault** appears in the sidebar for administrators.

Requires Home Assistant 2024.10 or newer.

### Camera scanning

Browsers only allow camera access on secure origins. Live scanning therefore needs
Home Assistant via **HTTPS** (e.g. Nabu Casa, reverse proxy, Cloudflare Tunnel) or the
companion app. On plain HTTP use **Photo** – it opens the phone's camera app and decodes
the picture. QR detection uses the browser's native `BarcodeDetector` where available
and falls back to the bundled [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0).

## Services

| Service | Response | Purpose |
|---|---|---|
| `matter_vault.add_code` | optional | Store a code (`name`, `qr_payload` and/or `manual_code`, `area_id`, `device_id`, `note`) |
| `matter_vault.update_code` | optional | Change name / area / device / note |
| `matter_vault.remove_code` | optional | Delete a code |
| `matter_vault.list_codes` | only | Return all stored codes |
| `matter_vault.decode_payload` | only | Decode a QR payload or manual code without storing it |
| `matter_vault.export` | only | Return all codes in the export format (e.g. for an automation that writes a backup) |

Example:

```yaml
action: matter_vault.add_code
data:
  name: Steckdose Waschmaschine
  qr_payload: "MT:Y.K9042C00KA0648G00"
response_variable: result
```

## Security notes

- A pairing code lets anyone commission the device **after a factory reset**. Treat the
  vault like a password store; service responses contain the codes in clear text.
- Panel, websocket commands and services are restricted to **administrators**.
- The storage file is protected by file permissions, not encrypted. Protect your backups.
- **Exports (JSON, CSV, PDF) contain all codes in clear text** – keep them in a password
  manager or another safe place, not in a shared folder.
- The logbook option records *that* a code was revealed and by whom; the code itself is
  never written to the logbook or the event bus.
- To add an already paired device to another ecosystem (Apple Home, Google Home), open a
  new commissioning window from Home Assistant – the original code only works after a reset.

## Development

```bash
uv venv -p 3.13 .venv
uv pip install -p .venv/bin/python pytest-homeassistant-custom-component segno==1.6.6 \
  "$(.venv/bin/python -c "import json,pathlib,homeassistant.components.frontend as f; print(json.loads((pathlib.Path(f.__file__).parent/'manifest.json').read_text())['requirements'][0])")"
.venv/bin/python -m pytest -q          # backend
node --test tests/frontend/*.test.mjs  # frontend (translations, error texts)
```

The panel is plain JavaScript modules (no build step) in
`custom_components/matter_vault/frontend/`. A clickable concept mockup lives in
[`docs/mockup`](docs/mockup/index.html).

Workflow: develop on `dev`, test, then merge into `main` and release.
