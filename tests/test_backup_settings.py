"""Tests for export/import, settings, reveal logging and the dashboard card (0.2.0b2)."""

from __future__ import annotations

from typing import Any

import pytest
from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL
from homeassistant.const import EVENT_LOGBOOK_ENTRY
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_capture_events

from custom_components.matter_vault.const import DOMAIN, EVENT_UPDATED

REF_QR = "MT:Y.K9042C00KA0648G00"
REF_MANUAL = "34970112332"
OTHER_QR = "MT:-AM14GPJ01ONQW2R010"  # 2444-172-9427
OTHER_MANUAL = "24441729427"
MANUAL_ONLY = "13857937746"


@pytest.fixture
async def ws(hass: HomeAssistant, setup_vault, hass_ws_client):
    """Return a websocket sender for an admin user."""
    client = await hass_ws_client(hass)
    msg_id = 0

    async def send(msg_type: str, **data: Any) -> dict[str, Any]:
        nonlocal msg_id
        msg_id += 1
        await client.send_json({"id": msg_id, "type": msg_type, **data})
        return await client.receive_json()

    return send


async def _add(ws, name: str) -> str:
    msg = await ws("matter_vault/codes/add", name=name, qr_payload=REF_QR)
    return msg["result"]["code"]["id"]


# --- export ------------------------------------------------------------------------


async def test_export_contains_codes_with_names(hass: HomeAssistant, ws) -> None:
    area = ar.async_get(hass).async_create("Küche")
    await ws("matter_vault/codes/add", name="Steckdose", qr_payload=REF_QR, area_id=area.id)
    await ws("matter_vault/codes/add", name="Sensor", manual_code=MANUAL_ONLY, note="Büro")

    msg = await ws("matter_vault/export")
    assert msg["success"], msg
    data = msg["result"]
    assert data["format"] == "matter_vault"
    assert data["version"] == 1
    assert data["exported_at"]
    by_name = {code["name"]: code for code in data["codes"]}
    assert by_name["Steckdose"]["qr_payload"] == REF_QR
    assert by_name["Steckdose"]["manual_code"] == REF_MANUAL
    assert by_name["Steckdose"]["manual_code_formatted"] == "3497-011-2332"
    assert by_name["Steckdose"]["area_name"] == "Küche"
    assert by_name["Sensor"]["qr_payload"] is None
    assert by_name["Sensor"]["note"] == "Büro"
    assert "qr_image" not in by_name["Steckdose"]


async def test_export_service(hass: HomeAssistant, ws) -> None:
    await ws("matter_vault/codes/add", name="Steckdose", qr_payload=REF_QR)
    result = await hass.services.async_call(
        DOMAIN, "export", {}, blocking=True, return_response=True
    )
    assert result["format"] == "matter_vault"
    assert [c["name"] for c in result["codes"]] == ["Steckdose"]


# --- import ------------------------------------------------------------------------


async def test_import_roundtrip_resolves_area_and_device(hass: HomeAssistant, ws) -> None:
    area = ar.async_get(hass).async_create("Wohnzimmer")
    entry = MockConfigEntry(domain="test")
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id, identifiers={("matter", "x")}, name="Licht"
    )
    msg = await ws(
        "matter_vault/import",
        codes=[
            {
                "name": "Licht",
                "qr_payload": REF_QR,
                "area_name": "wohnzimmer",
                "device_id": device.id,
            },
            {"name": "Sensor", "manual_code": "1385-793-7746", "area_id": "gibt_es_nicht"},
            {"name": "Ohne Gerät", "qr_payload": OTHER_QR, "device_id": "deleted-device"},
        ],
    )
    assert msg["success"], msg
    assert msg["result"]["added"] == ["Licht", "Sensor", "Ohne Gerät"]
    assert msg["result"]["skipped"] == []
    assert msg["result"]["failed"] == []

    codes = {c["name"]: c for c in (await ws("matter_vault/codes/list"))["result"]["codes"]}
    assert codes["Licht"]["area_id"] == area.id
    assert codes["Licht"]["device_id"] == device.id
    assert codes["Sensor"]["area_id"] is None
    assert codes["Ohne Gerät"]["device_id"] is None


async def test_import_skips_duplicates_and_reports_invalid(ws) -> None:
    await ws("matter_vault/codes/add", name="Bestehend", qr_payload=REF_QR)
    msg = await ws(
        "matter_vault/import",
        codes=[
            {"name": "Doppelt", "manual_code": REF_MANUAL},
            {"name": "Neu", "qr_payload": OTHER_QR},
            {"name": "Neu nochmal", "manual_code": OTHER_MANUAL},
            {"name": "Kaputt", "manual_code": "3497-011-2333"},
            {"name": "", "manual_code": MANUAL_ONLY},
            {"qr_payload": OTHER_QR},
        ],
    )
    assert msg["success"], msg
    result = msg["result"]
    assert result["added"] == ["Neu"]
    assert result["skipped"] == [
        {"index": 0, "name": "Doppelt", "existing": "Bestehend"},
        {"index": 2, "name": "Neu nochmal", "existing": "Neu"},
    ]
    assert [(f["index"], f["error"]) for f in result["failed"]] == [
        (3, "invalid_code"),
        (4, "name_required"),
        (5, "name_required"),
    ]
    assert result["failed"][0]["placeholders"]["reason"] == "check_digit"


async def test_import_persists_once(hass: HomeAssistant, ws) -> None:
    events = async_capture_events(hass, EVENT_UPDATED)
    await ws(
        "matter_vault/import",
        codes=[{"name": "A", "qr_payload": REF_QR}, {"name": "B", "qr_payload": OTHER_QR}],
    )
    await hass.async_block_till_done()
    assert len(events) == 1


async def test_import_rejects_non_list(ws) -> None:
    msg = await ws("matter_vault/import", codes="nope")
    assert not msg["success"]
    assert msg["error"]["code"] == "invalid_format"


# --- update event ------------------------------------------------------------------


async def test_changes_fire_update_event_without_secrets(hass: HomeAssistant, ws) -> None:
    events = async_capture_events(hass, EVENT_UPDATED)
    code_id = await _add(ws, "A")
    await ws("matter_vault/codes/update", code_id=code_id, name="B")
    await ws("matter_vault/codes/remove", code_id=code_id)
    await hass.async_block_till_done()
    assert len(events) == 3
    assert all(event.data == {} for event in events)


# --- settings ----------------------------------------------------------------------


async def test_settings_defaults_and_update(hass: HomeAssistant, setup_vault, ws) -> None:
    assert (await ws("matter_vault/settings"))["result"] == {
        "mask_codes": True,
        "log_reveals": False,
    }
    msg = await ws("matter_vault/settings/update", log_reveals=True)
    assert msg["result"] == {"mask_codes": True, "log_reveals": True}
    assert setup_vault.options == {"mask_codes": True, "log_reveals": True}

    msg = await ws("matter_vault/settings/update", mask_codes=False)
    assert msg["result"] == {"mask_codes": False, "log_reveals": True}


async def test_settings_change_fires_update_event(hass: HomeAssistant, setup_vault, ws) -> None:
    """Open dashboards/panels must pick up new settings without a page reload."""
    events = async_capture_events(hass, EVENT_UPDATED)
    await ws("matter_vault/settings/update", mask_codes=False)
    await hass.async_block_till_done()
    assert len(events) == 1

    result = await hass.config_entries.options.async_init(setup_vault.entry_id)
    await hass.config_entries.options.async_configure(
        result["flow_id"], {"mask_codes": True, "log_reveals": False}
    )
    await hass.async_block_till_done()
    assert len(events) == 2


async def test_options_flow(hass: HomeAssistant, setup_vault) -> None:
    store = setup_vault.runtime_data
    result = await hass.config_entries.options.async_init(setup_vault.entry_id)
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], {"mask_codes": False, "log_reveals": True}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    assert setup_vault.options == {"mask_codes": False, "log_reveals": True}
    # Options changes must not reload the entry (panel stays open, no flicker).
    assert setup_vault.runtime_data is store


# --- reveal logging ----------------------------------------------------------------


async def test_reveal_not_logged_by_default(hass: HomeAssistant, ws) -> None:
    events = async_capture_events(hass, EVENT_LOGBOOK_ENTRY)
    code_id = await _add(ws, "A")
    msg = await ws("matter_vault/codes/reveal", code_id=code_id, action="show")
    assert msg["success"]
    await hass.async_block_till_done()
    assert events == []


async def test_reveal_logged_with_user(hass: HomeAssistant, ws, hass_admin_user) -> None:
    await ws("matter_vault/settings/update", log_reveals=True)
    events = async_capture_events(hass, EVENT_LOGBOOK_ENTRY)
    code_id = await _add(ws, "Steckdose")
    for action in ("show", "copy", "details", "print"):
        assert (await ws("matter_vault/codes/reveal", code_id=code_id, action=action))["success"]
    await hass.async_block_till_done()
    assert len(events) == 4
    assert events[0].data["name"] == "Matter Vault"
    assert events[0].data["domain"] == DOMAIN
    assert "Steckdose" in events[0].data["message"]
    assert events[0].context.user_id == hass_admin_user.id
    assert "3497" not in " ".join(e.data["message"] for e in events)


async def test_reveal_unknown_code(ws) -> None:
    msg = await ws("matter_vault/codes/reveal", code_id="missing", action="show")
    assert msg["error"]["code"] == "unknown_code"


@pytest.mark.parametrize(
    "command",
    ["matter_vault/export", "matter_vault/settings", "matter_vault/settings/update"],
)
async def test_new_commands_require_admin(
    hass: HomeAssistant, setup_vault, hass_ws_client, hass_read_only_access_token, command
) -> None:
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json({"id": 1, "type": command})
    msg = await client.receive_json()
    assert msg["error"]["code"] == "unauthorized"


# --- dashboard card ----------------------------------------------------------------


async def test_card_module_registered_and_removed(hass: HomeAssistant, setup_vault) -> None:
    urls = hass.data[DATA_EXTRA_MODULE_URL].urls
    card = [url for url in urls if url.endswith("/matter-vault-card.js")]
    assert len(card) == 1

    await hass.config_entries.async_unload(setup_vault.entry_id)
    assert card[0] not in hass.data[DATA_EXTRA_MODULE_URL].urls

    assert await hass.config_entries.async_setup(setup_vault.entry_id)
    assert card[0] in hass.data[DATA_EXTRA_MODULE_URL].urls
