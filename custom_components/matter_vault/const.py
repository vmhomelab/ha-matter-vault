"""Constants for Matter Vault."""

from __future__ import annotations

DOMAIN = "matter_vault"
TITLE = "Matter Vault"

STORAGE_KEY = DOMAIN
STORAGE_VERSION = 1

PANEL_URL_PATH = "matter-vault"
PANEL_COMPONENT = "matter-vault-panel"
PANEL_ICON = "mdi:qrcode-scan"
STATIC_URL_BASE = "/matter_vault_frontend"
CARD_MODULE = "matter-vault-card.js"

# Fired (without data) whenever the vault changes; the panel and cards reload on it.
EVENT_UPDATED = f"{DOMAIN}_updated"

EXPORT_FORMAT = DOMAIN
EXPORT_VERSION = 1

CONF_MASK_CODES = "mask_codes"
CONF_LOG_REVEALS = "log_reveals"
DEFAULT_OPTIONS: dict[str, bool] = {CONF_MASK_CODES: True, CONF_LOG_REVEALS: False}
REVEAL_ACTIONS = ("show", "copy", "details", "print")

SERVICE_ADD_CODE = "add_code"
SERVICE_UPDATE_CODE = "update_code"
SERVICE_REMOVE_CODE = "remove_code"
SERVICE_LIST_CODES = "list_codes"
SERVICE_DECODE_PAYLOAD = "decode_payload"
SERVICE_EXPORT = "export"

ATTR_CODE_ID = "code_id"
ATTR_NAME = "name"
ATTR_QR_PAYLOAD = "qr_payload"
ATTR_MANUAL_CODE = "manual_code"
ATTR_AREA_ID = "area_id"
ATTR_DEVICE_ID = "device_id"
ATTR_NOTE = "note"
ATTR_PAYLOAD = "payload"
