"""Tests for the Matter Vault websocket API used by the sidebar panel."""

from __future__ import annotations

from typing import Any

import pytest
from homeassistant.core import HomeAssistant

REF_QR = "MT:Y.K9042C00KA0648G00"
REF_MANUAL = "34970112332"


@pytest.fixture
async def ws(hass: HomeAssistant, setup_vault, hass_ws_client):
    """Return a websocket client for an admin user."""
    client = await hass_ws_client(hass)
    msg_id = 0

    async def send(msg_type: str, **data: Any) -> dict[str, Any]:
        nonlocal msg_id
        msg_id += 1
        await client.send_json({"id": msg_id, "type": msg_type, **data})
        return await client.receive_json()

    return send


async def test_list_empty(ws) -> None:
    msg = await ws("matter_vault/codes/list")
    assert msg["success"]
    assert msg["result"] == {"codes": []}


async def test_add_and_list_includes_qr_image(ws) -> None:
    msg = await ws("matter_vault/codes/add", name="Steckdose", qr_payload=REF_QR, area_id="kueche")
    assert msg["success"], msg
    code = msg["result"]["code"]
    assert code["manual_code_formatted"] == "3497-011-2332"
    assert code["area_id"] == "kueche"
    assert code["qr_image"].startswith("data:image/svg+xml")

    listed = (await ws("matter_vault/codes/list"))["result"]["codes"]
    assert [c["id"] for c in listed] == [code["id"]]
    assert listed[0]["qr_image"] == code["qr_image"]


async def test_manual_only_code_has_no_qr_image(ws) -> None:
    msg = await ws("matter_vault/codes/add", name="Sensor", manual_code="3497-011-2332")
    assert msg["success"], msg
    assert msg["result"]["code"]["qr_image"] is None


@pytest.mark.parametrize(
    ("data", "error"),
    [
        ({"name": "X", "qr_payload": "MT:INVALID"}, "invalid_code"),
        ({"name": "X", "manual_code": "12345"}, "invalid_code"),
        ({"name": "X"}, "invalid_code"),
    ],
)
async def test_add_errors(ws, data, error) -> None:
    msg = await ws("matter_vault/codes/add", **data)
    assert not msg["success"]
    assert msg["error"]["code"] == error


async def test_add_duplicate(ws) -> None:
    await ws("matter_vault/codes/add", name="A", qr_payload=REF_QR)
    msg = await ws("matter_vault/codes/add", name="B", manual_code=REF_MANUAL)
    assert msg["error"]["code"] == "duplicate_code"
    assert msg["error"]["translation_domain"] == "matter_vault"
    assert msg["error"]["translation_key"] == "duplicate_code"
    assert msg["error"]["translation_placeholders"] == {"name": "A"}


async def test_invalid_code_error_carries_reason(ws) -> None:
    msg = await ws("matter_vault/decode", payload="3497-011-2333")
    assert msg["error"]["code"] == "invalid_code"
    assert msg["error"]["translation_placeholders"]["reason"] == "check_digit"

    msg = await ws("matter_vault/codes/add", name="X")
    assert msg["error"]["translation_placeholders"]["reason"] == "missing"


async def test_update_and_remove(ws) -> None:
    code_id = (await ws("matter_vault/codes/add", name="A", qr_payload=REF_QR))["result"]["code"][
        "id"
    ]

    msg = await ws(
        "matter_vault/codes/update", code_id=code_id, name="Neu", note=None, area_id="bad"
    )
    assert msg["success"], msg
    assert msg["result"]["code"]["name"] == "Neu"
    assert msg["result"]["code"]["area_id"] == "bad"

    msg = await ws("matter_vault/codes/remove", code_id=code_id)
    assert msg["success"]
    assert (await ws("matter_vault/codes/list"))["result"]["codes"] == []

    msg = await ws("matter_vault/codes/remove", code_id=code_id)
    assert msg["error"]["code"] == "unknown_code"


async def test_mark_labels_printed(ws) -> None:
    code_id = (await ws("matter_vault/codes/add", name="A", qr_payload=REF_QR))["result"]["code"][
        "id"
    ]
    assert (await ws("matter_vault/codes/list"))["result"]["codes"][0]["label_printed_at"] is None

    msg = await ws("matter_vault/labels/printed", code_ids=[code_id])
    assert msg["success"], msg
    assert (await ws("matter_vault/codes/list"))["result"]["codes"][0]["label_printed_at"]

    msg = await ws("matter_vault/labels/printed", code_ids=["missing"])
    assert msg["error"]["code"] == "unknown_code"


@pytest.mark.parametrize("payload", [REF_QR, "3497 011 2332"])
async def test_decode_does_not_store(ws, payload) -> None:
    msg = await ws("matter_vault/decode", payload=payload)
    assert msg["success"], msg
    assert msg["result"]["manual_code"] == REF_MANUAL
    assert (await ws("matter_vault/codes/list"))["result"]["codes"] == []


async def test_decode_qr_returns_details_and_image(ws) -> None:
    result = (await ws("matter_vault/decode", payload=REF_QR))["result"]
    assert result["vendor_id"] == 0xFFF1
    assert result["discriminator"] == 3840
    assert result["qr_image"].startswith("data:image/svg+xml")


async def test_decode_invalid(ws) -> None:
    msg = await ws("matter_vault/decode", payload="MT:nonsense")
    assert msg["error"]["code"] == "invalid_code"


async def test_decode_foreign_qr_reports_prefix(ws) -> None:
    """A scanned non-Matter QR code (e.g. a URL) must not be treated as a pairing code."""
    msg = await ws("matter_vault/decode", payload="https://example.org/setup")
    assert msg["error"]["translation_placeholders"]["reason"] == "prefix"


async def test_commands_require_admin(
    hass: HomeAssistant, setup_vault, hass_ws_client, hass_read_only_access_token
) -> None:
    client = await hass_ws_client(hass, hass_read_only_access_token)
    await client.send_json({"id": 1, "type": "matter_vault/codes/list"})
    msg = await client.receive_json()
    assert not msg["success"]
    assert msg["error"]["code"] == "unauthorized"


async def test_commands_fail_when_not_loaded(hass: HomeAssistant, setup_vault, ws) -> None:
    await hass.config_entries.async_unload(setup_vault.entry_id)
    msg = await ws("matter_vault/codes/list")
    assert msg["error"]["code"] == "not_loaded"
