"""Services for Matter Vault.

All services are admin-only: pairing codes allow taking over a device after a
factory reset, so they must not be exposed to regular users.
"""

from __future__ import annotations

from typing import Any, NoReturn

import voluptuous as vol
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.service import async_register_admin_service

from .const import (
    ATTR_AREA_ID,
    ATTR_CODE_ID,
    ATTR_DEVICE_ID,
    ATTR_MANUAL_CODE,
    ATTR_NAME,
    ATTR_NOTE,
    ATTR_PAYLOAD,
    ATTR_QR_PAYLOAD,
    DOMAIN,
    SERVICE_ADD_CODE,
    SERVICE_DECODE_PAYLOAD,
    SERVICE_LIST_CODES,
    SERVICE_REMOVE_CODE,
    SERVICE_UPDATE_CODE,
)
from .store import VaultError, VaultStore, describe_code, resolve_codes

_METADATA = {
    vol.Optional(ATTR_AREA_ID): vol.Any(None, cv.string),
    vol.Optional(ATTR_DEVICE_ID): vol.Any(None, cv.string),
    vol.Optional(ATTR_NOTE): vol.Any(None, cv.string),
}

ADD_SCHEMA = vol.All(
    vol.Schema(
        {
            vol.Required(ATTR_NAME): cv.string,
            vol.Optional(ATTR_QR_PAYLOAD): cv.string,
            vol.Optional(ATTR_MANUAL_CODE): cv.string,
            **_METADATA,
        }
    ),
    cv.has_at_least_one_key(ATTR_QR_PAYLOAD, ATTR_MANUAL_CODE),
)
UPDATE_SCHEMA = vol.Schema(
    {vol.Required(ATTR_CODE_ID): cv.string, vol.Optional(ATTR_NAME): cv.string, **_METADATA}
)
REMOVE_SCHEMA = vol.Schema({vol.Required(ATTR_CODE_ID): cv.string})
DECODE_SCHEMA = vol.Schema({vol.Required(ATTR_PAYLOAD): cv.string})


def _get_store(hass: HomeAssistant) -> VaultStore:
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state is ConfigEntryState.LOADED:
            return entry.runtime_data
    raise ServiceValidationError(
        "Matter Vault is not loaded",
        translation_domain=DOMAIN,
        translation_key="not_loaded",
    )


def _raise(err: VaultError) -> NoReturn:
    raise ServiceValidationError(
        str(err),
        translation_domain=DOMAIN,
        translation_key=err.translation_key,
        translation_placeholders=err.placeholders,
    ) from err


def async_setup_services(hass: HomeAssistant) -> None:
    """Register the Matter Vault services."""

    async def add_code(call: ServiceCall) -> ServiceResponse:
        store = _get_store(hass)
        data: dict[str, Any] = dict(call.data)
        try:
            code = await store.async_add(**data)
        except VaultError as err:
            _raise(err)
        return {"code": code.as_dict()}

    async def update_code(call: ServiceCall) -> ServiceResponse:
        store = _get_store(hass)
        data = dict(call.data)
        try:
            code = await store.async_update(data.pop(ATTR_CODE_ID), **data)
        except VaultError as err:
            _raise(err)
        return {"code": code.as_dict()}

    async def remove_code(call: ServiceCall) -> ServiceResponse:
        store = _get_store(hass)
        try:
            await store.async_remove(call.data[ATTR_CODE_ID])
        except VaultError as err:
            _raise(err)
        return {"code_id": call.data[ATTR_CODE_ID]}

    async def list_codes(call: ServiceCall) -> ServiceResponse:
        store = _get_store(hass)
        return {"codes": [code.as_dict() for code in store.codes]}

    async def decode_payload(call: ServiceCall) -> ServiceResponse:
        _get_store(hass)
        value: str = call.data[ATTR_PAYLOAD].strip()
        is_qr = value.upper().startswith("MT:")
        try:
            qr, manual = resolve_codes(value if is_qr else None, None if is_qr else value)
        except VaultError as err:
            _raise(err)
        return {"qr_payload": qr, **describe_code(qr, manual)}

    for name, func, schema, response in (
        (SERVICE_ADD_CODE, add_code, ADD_SCHEMA, SupportsResponse.OPTIONAL),
        (SERVICE_UPDATE_CODE, update_code, UPDATE_SCHEMA, SupportsResponse.OPTIONAL),
        (SERVICE_REMOVE_CODE, remove_code, REMOVE_SCHEMA, SupportsResponse.OPTIONAL),
        (SERVICE_LIST_CODES, list_codes, vol.Schema({}), SupportsResponse.ONLY),
        (SERVICE_DECODE_PAYLOAD, decode_payload, DECODE_SCHEMA, SupportsResponse.ONLY),
    ):
        async_register_admin_service(
            hass, DOMAIN, name, func, schema=schema, supports_response=response
        )
