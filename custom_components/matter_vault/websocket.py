"""Websocket API for the Matter Vault sidebar panel.

All commands are admin-only, matching the services and the panel itself.
Errors use the VaultError translation keys as error codes so the frontend can
show localised messages.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from functools import wraps
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.components.logbook import async_log_entry
from homeassistant.core import HomeAssistant, callback

from .backup import build_export, resolve_import_records
from .const import CONF_LOG_REVEALS, CONF_MASK_CODES, DEFAULT_OPTIONS, DOMAIN, REVEAL_ACTIONS, TITLE
from .qr import qr_image
from .store import (
    VaultCode,
    VaultError,
    VaultStore,
    describe_code,
    get_entry,
    get_settings,
    get_store,
    resolve_any,
)

type _Handler = Callable[
    [HomeAssistant, websocket_api.ActiveConnection, dict[str, Any], VaultStore],
    Awaitable[None],
]

_OPTIONAL_STR = vol.Any(None, str)
_METADATA = {
    vol.Optional("area_id"): _OPTIONAL_STR,
    vol.Optional("device_id"): _OPTIONAL_STR,
    vol.Optional("note"): _OPTIONAL_STR,
}


def _code_to_ws(code: VaultCode) -> dict[str, Any]:
    return {**code.as_dict(), "qr_image": qr_image(code.qr_payload)}


def _with_store(func: _Handler) -> websocket_api.AsyncWebSocketCommandHandler:
    """Resolve the store and translate VaultErrors into websocket errors."""

    @wraps(func)
    async def wrapper(
        hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
    ) -> None:
        if (store := get_store(hass)) is None:
            connection.send_error(msg["id"], "not_loaded", "Matter Vault is not loaded")
            return
        try:
            await func(hass, connection, msg, store)
        except VaultError as err:
            connection.send_error(
                msg["id"],
                err.translation_key,
                str(err),
                translation_key=err.translation_key,
                translation_domain=DOMAIN,
                translation_placeholders=err.placeholders,
            )

    return wrapper


@websocket_api.websocket_command({vol.Required("type"): "matter_vault/codes/list"})
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_list_codes(hass, connection, msg, store: VaultStore) -> None:
    """Return all stored codes."""
    connection.send_result(msg["id"], {"codes": [_code_to_ws(code) for code in store.codes]})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "matter_vault/codes/add",
        vol.Required("name"): vol.All(str, vol.Length(min=1)),
        vol.Optional("qr_payload"): _OPTIONAL_STR,
        vol.Optional("manual_code"): _OPTIONAL_STR,
        **_METADATA,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_add_code(hass, connection, msg, store: VaultStore) -> None:
    """Store a new code."""
    data = {key: value for key, value in msg.items() if key not in ("id", "type")}
    code = await store.async_add(**data)
    connection.send_result(msg["id"], {"code": _code_to_ws(code)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "matter_vault/codes/update",
        vol.Required("code_id"): str,
        vol.Optional("name"): vol.All(str, vol.Length(min=1)),
        **_METADATA,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_update_code(hass, connection, msg, store: VaultStore) -> None:
    """Update the metadata of a code."""
    changes = {key: value for key, value in msg.items() if key not in ("id", "type", "code_id")}
    code = await store.async_update(msg["code_id"], **changes)
    connection.send_result(msg["id"], {"code": _code_to_ws(code)})


@websocket_api.websocket_command(
    {vol.Required("type"): "matter_vault/codes/remove", vol.Required("code_id"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_remove_code(hass, connection, msg, store: VaultStore) -> None:
    """Delete a code."""
    await store.async_remove(msg["code_id"])
    connection.send_result(msg["id"], {"code_id": msg["code_id"]})


@websocket_api.websocket_command(
    {vol.Required("type"): "matter_vault/labels/printed", vol.Required("code_ids"): [str]}
)
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_labels_printed(hass, connection, msg, store: VaultStore) -> None:
    """Remember that labels were printed."""
    await store.async_mark_printed(msg["code_ids"])
    connection.send_result(msg["id"], {"code_ids": msg["code_ids"]})


@websocket_api.websocket_command(
    {vol.Required("type"): "matter_vault/decode", vol.Required("payload"): str}
)
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_decode(hass, connection, msg, store: VaultStore) -> None:
    """Decode a QR payload or manual code without storing it."""
    qr, manual = resolve_any(msg["payload"])
    connection.send_result(
        msg["id"], {"qr_payload": qr, **describe_code(qr, manual), "qr_image": qr_image(qr)}
    )


@websocket_api.websocket_command({vol.Required("type"): "matter_vault/export"})
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_export(hass, connection, msg, store: VaultStore) -> None:
    """Return all codes in the portable export format (clear text!)."""
    connection.send_result(msg["id"], build_export(hass, store))


@websocket_api.websocket_command(
    {vol.Required("type"): "matter_vault/import", vol.Required("codes"): [dict]}
)
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_import(hass, connection, msg, store: VaultStore) -> None:
    """Import codes; duplicates are skipped and invalid rows reported per index."""
    result = await store.async_import(resolve_import_records(hass, msg["codes"]))
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "matter_vault/settings"})
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_settings(hass, connection, msg, store: VaultStore) -> None:
    """Return the effective settings."""
    connection.send_result(msg["id"], get_settings(get_entry(hass)))


@websocket_api.websocket_command(
    {
        vol.Required("type"): "matter_vault/settings/update",
        vol.Optional(CONF_MASK_CODES): bool,
        vol.Optional(CONF_LOG_REVEALS): bool,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_settings_update(hass, connection, msg, store: VaultStore) -> None:
    """Change settings (stored as config entry options, no reload)."""
    entry = get_entry(hass)
    assert entry is not None
    changes = {key: msg[key] for key in DEFAULT_OPTIONS if key in msg}
    hass.config_entries.async_update_entry(entry, options={**get_settings(entry), **changes})
    connection.send_result(msg["id"], get_settings(entry))


_REVEAL_MESSAGES = {
    "de": {
        "show": "Kopplungscode von „{name}“ angezeigt",
        "copy": "Kopplungscode von „{name}“ kopiert",
        "details": "Details von „{name}“ geöffnet",
        "print": "Etikett für „{name}“ gedruckt",
    },
    "en": {
        "show": "pairing code of “{name}” shown",
        "copy": "pairing code of “{name}” copied",
        "details": "details of “{name}” opened",
        "print": "label for “{name}” printed",
    },
}


@websocket_api.websocket_command(
    {
        vol.Required("type"): "matter_vault/codes/reveal",
        vol.Required("code_id"): str,
        vol.Required("action"): vol.In(REVEAL_ACTIONS),
    }
)
@websocket_api.require_admin
@websocket_api.async_response
@_with_store
async def ws_reveal(hass, connection, msg, store: VaultStore) -> None:
    """Record that a code was revealed; logged to the logbook if enabled."""
    code = store.get(msg["code_id"])
    logged = get_settings(get_entry(hass))[CONF_LOG_REVEALS]
    if logged:
        language = (hass.config.language or "en").split("-")[0]
        template = _REVEAL_MESSAGES.get(language, _REVEAL_MESSAGES["en"])[msg["action"]]
        async_log_entry(
            hass,
            TITLE,
            template.format(name=code.name),
            domain=DOMAIN,
            context=connection.context(msg),
        )
    connection.send_result(msg["id"], {"logged": logged})


@callback
def async_setup_websocket(hass: HomeAssistant) -> None:
    """Register the websocket commands."""
    for command in (
        ws_list_codes,
        ws_add_code,
        ws_update_code,
        ws_remove_code,
        ws_labels_printed,
        ws_decode,
        ws_export,
        ws_import,
        ws_settings,
        ws_settings_update,
        ws_reveal,
    ):
        websocket_api.async_register_command(hass, command)
