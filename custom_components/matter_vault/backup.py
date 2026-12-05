"""Export and import helpers for Matter Vault.

The export contains the pairing codes in clear text – it is meant to be stored
somewhere safe (password manager, offline backup). Area and device names are
included so an import into another Home Assistant instance can re-link them.
"""

from __future__ import annotations

from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.util import dt as dt_util

from .const import EXPORT_FORMAT, EXPORT_VERSION
from .payload import format_manual_code
from .store import VaultStore


def build_export(hass: HomeAssistant, store: VaultStore) -> dict[str, Any]:
    """Return all codes in the portable export format."""
    areas = ar.async_get(hass)
    devices = dr.async_get(hass)
    codes = []
    for code in store.codes:
        area = areas.async_get_area(code.area_id) if code.area_id else None
        device = devices.async_get(code.device_id) if code.device_id else None
        codes.append(
            {
                "name": code.name,
                "qr_payload": code.qr_payload,
                "manual_code": code.manual_code,
                "manual_code_formatted": format_manual_code(code.manual_code),
                "area_id": code.area_id,
                "area_name": area.name if area else None,
                "device_id": code.device_id,
                "device_name": (device.name_by_user or device.name) if device else None,
                "note": code.note,
                "created_at": code.created_at,
                "updated_at": code.updated_at,
                "label_printed_at": code.label_printed_at,
            }
        )
    return {
        "format": EXPORT_FORMAT,
        "version": EXPORT_VERSION,
        "exported_at": dt_util.utcnow().isoformat(),
        "codes": codes,
    }


def resolve_import_records(
    hass: HomeAssistant, records: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """Map areas/devices of imported records onto this instance.

    An ``area_id`` is kept if it exists here, otherwise ``area_name`` is matched
    (case-insensitive). Unknown devices are dropped instead of creating dangling links.
    """
    areas = ar.async_get(hass)
    devices = dr.async_get(hass)
    resolved = []
    for record in records:
        item = dict(record)
        area_id = item.get("area_id")
        area = areas.async_get_area(area_id) if isinstance(area_id, str) and area_id else None
        if area is None and isinstance(item.get("area_name"), str) and item["area_name"].strip():
            area = areas.async_get_area_by_name(item["area_name"].strip())
        item["area_id"] = area.id if area else None

        device_id = item.get("device_id")
        known = isinstance(device_id, str) and devices.async_get(device_id) is not None
        item["device_id"] = device_id if known else None
        resolved.append(item)
    return resolved
