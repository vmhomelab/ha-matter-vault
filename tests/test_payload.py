"""Tests for the Matter onboarding payload codec (Matter Core Spec, section 5.1)."""

from __future__ import annotations

import pytest

from custom_components.matter_vault.payload import (
    CommissioningFlow,
    InvalidPayload,
    SetupPayload,
    decode_qr,
    encode_qr,
    format_manual_code,
    manual_code_from_payload,
    normalize_manual_code,
    parse_manual_code,
    verhoeff_check_digit,
)

# Reference vector used throughout the connectedhomeip SDK and examples.
REF_QR = "MT:Y.K9042C00KA0648G00"
REF_MANUAL = "34970112332"
REF = SetupPayload(
    version=0,
    vendor_id=0xFFF1,
    product_id=0x8000,
    commissioning_flow=CommissioningFlow.STANDARD,
    discovery_capabilities=0x02,
    discriminator=3840,
    passcode=20202021,
)


# --- Verhoeff -----------------------------------------------------------------


@pytest.mark.parametrize(("digits", "expected"), [("236", 3), ("12345", 1), ("0", 4)])
def test_verhoeff_known_values(digits: str, expected: int) -> None:
    assert verhoeff_check_digit(digits) == expected


# --- QR code ------------------------------------------------------------------


def test_decode_reference_qr() -> None:
    assert decode_qr(REF_QR) == REF


def test_encode_reference_qr() -> None:
    assert encode_qr(REF) == REF_QR


def test_qr_roundtrip_custom_values() -> None:
    payload = SetupPayload(
        version=0,
        vendor_id=0x130A,
        product_id=0x0050,
        commissioning_flow=CommissioningFlow.CUSTOM,
        discovery_capabilities=0x06,
        discriminator=0x0ABC,
        passcode=69414998,
    )
    assert decode_qr(encode_qr(payload)) == payload


def test_decode_tolerates_surrounding_whitespace_and_lowercase_prefix() -> None:
    assert decode_qr(f"  mt:{REF_QR[3:]}\n") == REF


def test_discovery_capability_names() -> None:
    assert REF.discovery_names == ["ble"]
    multi = SetupPayload(**{**REF.__dict__, "discovery_capabilities": 0b0111})
    assert multi.discovery_names == ["soft_ap", "ble", "on_network"]


@pytest.mark.parametrize(
    "bad",
    [
        "",
        "Y.K9042C00KA0648G00",  # missing prefix
        "MT:Y.K9042C00KA0648G0",  # truncated
        "MT:Y.K9042C00KA0648G0!",  # invalid base38 character
        "MT:ZZZZZZZZZZZZZZZZZZZZ",  # chunk value overflows 3 bytes
    ],
)
def test_decode_rejects_invalid_qr(bad: str) -> None:
    with pytest.raises(InvalidPayload):
        decode_qr(bad)


def test_decode_rejects_multi_device_qr() -> None:
    with pytest.raises(InvalidPayload, match="multiple"):
        decode_qr(f"{REF_QR}*{REF_QR[3:]}")


@pytest.mark.parametrize(
    ("func", "value", "reason"),
    [
        (decode_qr, "Y.K9042C00KA0648G00", "prefix"),
        (decode_qr, "MT:Y.K9042C00KA0648G0!", "charset"),
        (decode_qr, "MT:Y.K9042C00KA0648G0", "length"),
        (decode_qr, "MT:ZZZZZZZZZZZZZZZZZZZZ", "range"),
        (decode_qr, f"{REF_QR}*{REF_QR[3:]}", "multi_device"),
        (parse_manual_code, "1234", "manual_length"),
        (parse_manual_code, "34970112333", "check_digit"),
        (parse_manual_code, "94970112332", "check_digit"),
    ],
)
def test_invalid_payload_reason(func, value: str, reason: str) -> None:
    with pytest.raises(InvalidPayload) as err:
        func(value)
    assert err.value.reason == reason


def test_invalid_passcode_reason() -> None:
    payload = SetupPayload(**{**REF.__dict__, "passcode": 12345678})
    with pytest.raises(InvalidPayload) as err:
        encode_qr(payload)
    assert err.value.reason == "passcode"


@pytest.mark.parametrize("passcode", [0, 11111111, 12345678, 87654321, 99999999, 2**27 - 1])
def test_invalid_passcode_rejected(passcode: int) -> None:
    payload = SetupPayload(**{**REF.__dict__, "passcode": passcode})
    with pytest.raises(InvalidPayload, match="passcode"):
        encode_qr(payload)


def test_invalid_discriminator_rejected() -> None:
    payload = SetupPayload(**{**REF.__dict__, "discriminator": 4096})
    with pytest.raises(InvalidPayload, match="discriminator"):
        encode_qr(payload)


# --- Manual pairing code --------------------------------------------------------


def test_manual_code_from_reference_payload() -> None:
    assert manual_code_from_payload(REF) == REF_MANUAL


def test_parse_short_manual_code() -> None:
    info = parse_manual_code("3497-011-2332")
    assert info.passcode == 20202021
    assert info.short_discriminator == 15
    assert info.vendor_id is None
    assert info.product_id is None
    assert info.digits == REF_MANUAL


def test_custom_flow_produces_long_manual_code_roundtrip() -> None:
    payload = SetupPayload(**{**REF.__dict__, "commissioning_flow": CommissioningFlow.CUSTOM})
    code = manual_code_from_payload(payload)
    assert len(code) == 21
    info = parse_manual_code(code)
    assert (info.vendor_id, info.product_id) == (0xFFF1, 0x8000)
    assert info.passcode == 20202021
    assert info.short_discriminator == 15


def test_parse_manual_code_rejects_bad_check_digit() -> None:
    with pytest.raises(InvalidPayload, match="check digit"):
        parse_manual_code("34970112333")


@pytest.mark.parametrize("bad", ["", "1234", "3497011233x", "123456789012", "94970112332"])
def test_parse_manual_code_rejects_malformed(bad: str) -> None:
    with pytest.raises(InvalidPayload):
        parse_manual_code(bad)


def test_normalize_manual_code_strips_separators() -> None:
    assert normalize_manual_code(" 3497 011-2332 ") == REF_MANUAL


def test_format_manual_codes() -> None:
    assert format_manual_code(REF_MANUAL) == "3497-011-2332"
    assert format_manual_code("749701123365521327694") == "7497-011-2336-55213-27694"


def test_manual_code_matches_payload() -> None:
    info = parse_manual_code(REF_MANUAL)
    assert info.matches(REF)
    other = SetupPayload(**{**REF.__dict__, "passcode": 20202022})
    assert not info.matches(other)
