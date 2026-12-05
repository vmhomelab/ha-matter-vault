# Matter Vault

Home Assistant integration that keeps the **QR codes and manual pairing codes** of your
Matter devices safe – so you never have to search for a tiny sticker or a lost box again.

> Status: **early development (0.1.0, `dev` branch)**. Backend and services work; the
> sidebar panel from the [UI mockup](docs/mockup/index.html) is the next milestone.

![Mockup](docs/mockup/screenshots/01-geraete.png)

## Features

- Store a Matter QR payload (`MT:...`), a manual pairing code, or both.
- Decodes QR payloads according to the Matter Core Spec (5.1): vendor/product ID,
  discriminator, commissioning flow, discovery transports.
- Derives the manual pairing code from the QR code and validates the Verhoeff check digit.
- Detects mismatching QR/manual codes and duplicates.
- Stored in `.storage/matter_vault` (file mode `0600`) – part of every Home Assistant backup.
- All services are **admin-only**.

## Installation (HACS, custom repository)

1. HACS → ⋮ → *Custom repositories* → `https://github.com/vmhomelab/ha-matter-vault`,
   category *Integration*.
2. Install **Matter Vault**, restart Home Assistant.
3. *Settings → Devices & services → Add integration → Matter Vault*.

## Services

| Service | Response | Purpose |
|---|---|---|
| `matter_vault.add_code` | optional | Store a code (`name`, `qr_payload` and/or `manual_code`, `area_id`, `device_id`, `note`) |
| `matter_vault.update_code` | optional | Change name / area / device / note |
| `matter_vault.remove_code` | optional | Delete a code |
| `matter_vault.list_codes` | only | Return all stored codes |
| `matter_vault.decode_payload` | only | Decode a QR payload or manual code without storing it |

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
  vault like a password store; exports and service responses contain the codes in clear text.
- The storage file is protected by file permissions, not encrypted. Protect your backups.
- To add an already paired device to another ecosystem (Apple Home, Google Home), open a
  new commissioning window from Home Assistant – the original code only works after a reset.

## Development

```bash
uv venv -p 3.13 .venv
uv pip install -p .venv/bin/python pytest-homeassistant-custom-component
.venv/bin/python -m pytest -q
```

Workflow: develop on `dev`, test, then merge into `main` and release.
