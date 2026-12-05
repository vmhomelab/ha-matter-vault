"""Tests for Matter Vault storage and services."""

from __future__ import annotations

from dataclasses import replace
from typing import Any

import pytest
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.matter_vault.const import DOMAIN, STORAGE_KEY
from custom_components.matter_vault.payload import decode_qr, manual_code_from_payload

REF_QR = "MT:Y.K9042C00KA0648G00"
REF_MANUAL = "34970112332"


async def _call(hass: HomeAssistant, service: str, data: dict[str, Any] | None = None, **kw):
    return await hass.services.async_call(
        DOMAIN, service, data or {}, blocking=True, return_response=True, **kw
    )


async def test_add_code_from_qr(hass: HomeAssistant, setup_vault, hass_storage) -> None:
    result = await _call(hass, "add_code", {"name": "Steckdose", "qr_payload": REF_QR})
    code = result["code"]
    assert code["name"] == "Steckdose"
    assert code["qr_payload"] == REF_QR
    assert code["manual_code"] == REF_MANUAL
    assert code["manual_code_formatted"] == "3497-011-2332"
    assert code["vendor_id"] == 0xFFF1
    assert code["product_id"] == 0x8000
    assert code["discriminator"] == 3840
    assert code["id"]

    await hass.async_block_till_done()
    stored = hass_storage[STORAGE_KEY]["data"]["codes"]
    assert [c["id"] for c in stored] == [code["id"]]


async def test_add_code_from_manual_code_only(hass: HomeAssistant, setup_vault) -> None:
    result = await _call(hass, "add_code", {"name": "Sensor", "manual_code": "3497-011-2332"})
    code = result["code"]
    assert code["qr_payload"] is None
    assert code["manual_code"] == REF_MANUAL
    assert code["vendor_id"] is None
    assert code["discriminator"] is None
    assert code["short_discriminator"] == 15


async def test_add_code_with_matching_qr_and_manual(hass: HomeAssistant, setup_vault) -> None:
    result = await _call(
        hass, "add_code", {"name": "Beides", "qr_payload": REF_QR, "manual_code": REF_MANUAL}
    )
    assert result["code"]["manual_code"] == REF_MANUAL


async def test_add_code_rejects_mismatching_codes(hass: HomeAssistant, setup_vault) -> None:
    ref = decode_qr(REF_QR)
    other_manual = manual_code_from_payload(replace(ref, passcode=20202022))
    with pytest.raises(ServiceValidationError, match="does not belong"):
        await _call(
            hass, "add_code", {"name": "X", "qr_payload": REF_QR, "manual_code": other_manual}
        )


@pytest.mark.parametrize(
    "data",
    [
        {"name": "X", "qr_payload": "MT:INVALID"},
        {"name": "X", "manual_code": "12345"},
    ],
)
async def test_add_code_rejects_invalid_input(hass: HomeAssistant, setup_vault, data) -> None:
    with pytest.raises(ServiceValidationError):
        await _call(hass, "add_code", data)


async def test_add_code_requires_a_code(hass: HomeAssistant, setup_vault) -> None:
    with pytest.raises(Exception):  # noqa: B017 - voluptuous schema error
        await _call(hass, "add_code", {"name": "X"})


async def test_add_code_rejects_duplicates(hass: HomeAssistant, setup_vault) -> None:
    await _call(hass, "add_code", {"name": "A", "qr_payload": REF_QR})
    with pytest.raises(ServiceValidationError):
        await _call(hass, "add_code", {"name": "B", "manual_code": REF_MANUAL})


async def test_list_update_remove(hass: HomeAssistant, setup_vault) -> None:
    code_id = (await _call(hass, "add_code", {"name": "A", "qr_payload": REF_QR}))["code"]["id"]

    listed = await _call(hass, "list_codes")
    assert [c["id"] for c in listed["codes"]] == [code_id]

    updated = await _call(
        hass, "update_code", {"code_id": code_id, "name": "Neu", "note": "Rückseite"}
    )
    assert updated["code"]["name"] == "Neu"
    assert updated["code"]["note"] == "Rückseite"
    assert updated["code"]["updated_at"] >= updated["code"]["created_at"]

    await _call(hass, "remove_code", {"code_id": code_id})
    assert (await _call(hass, "list_codes"))["codes"] == []


async def test_unknown_code_id(hass: HomeAssistant, setup_vault) -> None:
    with pytest.raises(ServiceValidationError):
        await _call(hass, "remove_code", {"code_id": "does-not-exist"})
    with pytest.raises(ServiceValidationError):
        await _call(hass, "update_code", {"code_id": "does-not-exist", "name": "x"})


@pytest.mark.parametrize("value", [REF_QR, "3497-011-2332"])
async def test_decode_payload_does_not_store(hass: HomeAssistant, setup_vault, value) -> None:
    result = await _call(hass, "decode_payload", {"payload": value})
    assert result["manual_code"] == REF_MANUAL
    assert result["manual_code_formatted"] == "3497-011-2332"
    assert (await _call(hass, "list_codes"))["codes"] == []


async def test_decode_payload_foreign_qr(hass: HomeAssistant, setup_vault) -> None:
    with pytest.raises(ServiceValidationError) as err:
        await _call(hass, "decode_payload", {"payload": "WIFI:S:home;T:WPA;P:secret;;"})
    assert err.value.translation_placeholders["reason"] == "prefix"


async def test_codes_survive_restart(hass: HomeAssistant, hass_storage) -> None:
    hass_storage[STORAGE_KEY] = {
        "version": 1,
        "minor_version": 1,
        "key": STORAGE_KEY,
        "data": {
            "codes": [
                {
                    "id": "abc",
                    "name": "Persistiert",
                    "qr_payload": REF_QR,
                    "manual_code": REF_MANUAL,
                    "area_id": None,
                    "device_id": None,
                    "note": None,
                    "created_at": "2026-12-01T10:00:00+00:00",
                    "updated_at": "2026-12-01T10:00:00+00:00",
                }
            ]
        },
    }
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    codes = (await _call(hass, "list_codes"))["codes"]
    assert codes[0]["name"] == "Persistiert"
    assert codes[0]["vendor_id"] == 0xFFF1


async def test_services_require_admin(
    hass: HomeAssistant, setup_vault, hass_read_only_user
) -> None:
    with pytest.raises(Unauthorized):
        await _call(hass, "list_codes", context=Context(user_id=hass_read_only_user.id))


async def test_services_fail_when_not_loaded(hass: HomeAssistant, setup_vault) -> None:
    await hass.config_entries.async_unload(setup_vault.entry_id)
    assert setup_vault.state is ConfigEntryState.NOT_LOADED
    with pytest.raises(ServiceValidationError):
        await _call(hass, "list_codes")
