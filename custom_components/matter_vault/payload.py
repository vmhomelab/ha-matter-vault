"""Matter onboarding payload codec.

Implements the QR code payload (``MT:...``) and the manual pairing code as
described in the Matter Core Specification, section 5.1 "Onboarding Payload".

This module is intentionally free of Home Assistant imports so it can be unit
tested and reused on its own.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from enum import IntEnum
from typing import Any

QR_PREFIX = "MT:"
BASE38_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-."
_BASE38_INDEX = {char: idx for idx, char in enumerate(BASE38_ALPHABET)}

# (bytes in chunk) <-> (base38 characters for that chunk)
_BYTES_TO_CHARS = {3: 5, 2: 4, 1: 2}
_CHARS_TO_BYTES = {chars: size for size, chars in _BYTES_TO_CHARS.items()}

# Packed bit layout of the 88-bit fixed QR payload, LSB first.
_FIELDS: tuple[tuple[str, int], ...] = (
    ("version", 3),
    ("vendor_id", 16),
    ("product_id", 16),
    ("commissioning_flow", 2),
    ("discovery_capabilities", 8),
    ("discriminator", 12),
    ("passcode", 27),
)
_PADDING_BITS = 4
_PAYLOAD_BYTES = (sum(bits for _, bits in _FIELDS) + _PADDING_BITS) // 8  # 11

_DISCOVERY_NAMES = ("soft_ap", "ble", "on_network", "wifi_paf", "nfc")

_INVALID_PASSCODES = frozenset({int(str(digit) * 8) for digit in range(10)} | {12345678, 87654321})
_MAX_PASSCODE = 99999998
_MAX_DISCRIMINATOR = 0xFFF


class InvalidPayload(ValueError):
    """Raised when a QR payload or manual pairing code is malformed.

    ``reason`` is a stable, machine-readable key used for localised messages.
    """

    def __init__(self, message: str, reason: str = "invalid") -> None:
        super().__init__(message)
        self.reason = reason


class CommissioningFlow(IntEnum):
    """Commissioning flow advertised by the device."""

    STANDARD = 0
    USER_INTENT = 1
    CUSTOM = 2


@dataclass(frozen=True)
class SetupPayload:
    """Decoded content of a Matter QR code."""

    version: int
    vendor_id: int
    product_id: int
    commissioning_flow: CommissioningFlow
    discovery_capabilities: int
    discriminator: int
    passcode: int

    @property
    def short_discriminator(self) -> int:
        """Return the upper 4 bits of the discriminator (used in manual codes)."""
        return self.discriminator >> 8

    @property
    def discovery_names(self) -> list[str]:
        """Return the advertised discovery transports as names."""
        return [
            name
            for bit, name in enumerate(_DISCOVERY_NAMES)
            if self.discovery_capabilities & (1 << bit)
        ]

    def as_dict(self) -> dict[str, Any]:
        """Return a JSON-serialisable representation."""
        data = asdict(self)
        data["commissioning_flow"] = self.commissioning_flow.name.lower()
        data["discovery"] = self.discovery_names
        data["short_discriminator"] = self.short_discriminator
        return data


@dataclass(frozen=True)
class ManualCodeInfo:
    """Information contained in a manual pairing code."""

    digits: str
    passcode: int
    short_discriminator: int
    vendor_id: int | None = None
    product_id: int | None = None

    def matches(self, payload: SetupPayload) -> bool:
        """Return True if this manual code belongs to the given QR payload."""
        if (
            self.passcode != payload.passcode
            or self.short_discriminator != payload.short_discriminator
        ):
            return False
        if self.vendor_id is not None and self.vendor_id != payload.vendor_id:
            return False
        return self.product_id is None or self.product_id == payload.product_id


# --- Verhoeff check digit --------------------------------------------------------

_VERHOEFF_D = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
    (2, 3, 4, 0, 1, 7, 8, 9, 5, 6),
    (3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
    (4, 0, 1, 2, 3, 9, 5, 6, 7, 8),
    (5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
    (6, 5, 9, 8, 7, 1, 0, 4, 3, 2),
    (7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
    (8, 7, 6, 5, 9, 3, 2, 1, 0, 4),
    (9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
)
_VERHOEFF_P = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
    (5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
    (8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
    (9, 4, 5, 8, 1, 3, 0, 7, 6, 2),
    (4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
    (2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
    (7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
)
_VERHOEFF_INV = (0, 4, 3, 2, 1, 5, 6, 7, 8, 9)


def verhoeff_check_digit(digits: str) -> int:
    """Return the Verhoeff check digit for a string of decimal digits."""
    check = 0
    for position, char in enumerate(reversed(digits), start=1):
        check = _VERHOEFF_D[check][_VERHOEFF_P[position % 8][int(char)]]
    return _VERHOEFF_INV[check]


# --- Validation ------------------------------------------------------------------


def _validate(payload: SetupPayload) -> None:
    if payload.version != 0:
        raise InvalidPayload(f"unsupported payload version {payload.version}", "version")
    if not 0 <= payload.discriminator <= _MAX_DISCRIMINATOR:
        raise InvalidPayload("discriminator must be between 0 and 4095", "discriminator")
    _validate_passcode(payload.passcode)
    for name in ("vendor_id", "product_id"):
        if not 0 <= getattr(payload, name) <= 0xFFFF:
            raise InvalidPayload(f"{name} must fit into 16 bits", "range")
    if not 0 <= payload.discovery_capabilities <= 0xFF:
        raise InvalidPayload("discovery capabilities must fit into 8 bits", "range")


def _validate_passcode(passcode: int) -> None:
    if not 1 <= passcode <= _MAX_PASSCODE or passcode in _INVALID_PASSCODES:
        raise InvalidPayload(f"invalid passcode {passcode:08d}", "passcode")


# --- QR code ---------------------------------------------------------------------


def _base38_encode(data: bytes) -> str:
    out = []
    for start in range(0, len(data), 3):
        chunk = data[start : start + 3]
        value = int.from_bytes(chunk, "little")
        for _ in range(_BYTES_TO_CHARS[len(chunk)]):
            value, rem = divmod(value, 38)
            out.append(BASE38_ALPHABET[rem])
    return "".join(out)


def _base38_decode(text: str) -> bytes:
    out = bytearray()
    for start in range(0, len(text), 5):
        chunk = text[start : start + 5]
        size = _CHARS_TO_BYTES.get(len(chunk))
        if size is None:
            raise InvalidPayload("invalid base38 length", "length")
        value = 0
        for char in reversed(chunk):
            idx = _BASE38_INDEX.get(char)
            if idx is None:
                raise InvalidPayload(f"invalid character {char!r} in QR payload", "charset")
            value = value * 38 + idx
        if value >= 1 << (8 * size):
            raise InvalidPayload("base38 chunk out of range", "range")
        out += value.to_bytes(size, "little")
    return bytes(out)


def encode_qr(payload: SetupPayload) -> str:
    """Encode a setup payload into its ``MT:`` QR code string."""
    _validate(payload)
    packed = 0
    offset = 0
    for name, bits in _FIELDS:
        packed |= int(getattr(payload, name)) << offset
        offset += bits
    return QR_PREFIX + _base38_encode(packed.to_bytes(_PAYLOAD_BYTES, "little"))


def decode_qr(text: str) -> SetupPayload:
    """Decode an ``MT:`` QR code string into a :class:`SetupPayload`."""
    text = (text or "").strip()
    if text[: len(QR_PREFIX)].upper() != QR_PREFIX:
        raise InvalidPayload("QR payload must start with 'MT:'", "prefix")
    body = text[len(QR_PREFIX) :].upper()
    if "*" in body:
        raise InvalidPayload(
            "QR codes describing multiple devices are not supported", "multi_device"
        )

    raw = _base38_decode(body)
    if len(raw) < _PAYLOAD_BYTES:
        raise InvalidPayload("QR payload is too short", "length")

    # Optional TLV extension data after the fixed part is ignored.
    packed = int.from_bytes(raw[:_PAYLOAD_BYTES], "little")
    values: dict[str, int] = {}
    for name, bits in _FIELDS:
        values[name] = packed & ((1 << bits) - 1)
        packed >>= bits

    try:
        flow = CommissioningFlow(values.pop("commissioning_flow"))
    except ValueError as err:
        raise InvalidPayload("reserved commissioning flow", "flow") from err

    payload = SetupPayload(commissioning_flow=flow, **values)
    _validate(payload)
    return payload


# --- Manual pairing code -----------------------------------------------------------


def normalize_manual_code(text: str) -> str:
    """Strip spaces and dashes from a manual pairing code."""
    return "".join(char for char in (text or "") if char not in " -\t\n")


def format_manual_code(digits: str) -> str:
    """Format a manual pairing code for display."""
    digits = normalize_manual_code(digits)
    groups = (4, 3, 4) if len(digits) == 11 else (4, 3, 4, 5, 5)
    parts, pos = [], 0
    for size in groups:
        parts.append(digits[pos : pos + size])
        pos += size
    return "-".join(part for part in parts if part)


def manual_code_from_payload(payload: SetupPayload) -> str:
    """Derive the manual pairing code from a QR payload."""
    _validate(payload)
    long_code = payload.commissioning_flow != CommissioningFlow.STANDARD
    short = payload.short_discriminator
    digits = (
        f"{(int(long_code) << 2) | (short >> 2)}"
        f"{((short & 0x3) << 14) | (payload.passcode & 0x3FFF):05d}"
        f"{payload.passcode >> 14:04d}"
    )
    if long_code:
        digits += f"{payload.vendor_id:05d}{payload.product_id:05d}"
    return digits + str(verhoeff_check_digit(digits))


def parse_manual_code(text: str) -> ManualCodeInfo:
    """Parse and validate a manual pairing code (11 or 21 digits)."""
    digits = normalize_manual_code(text)
    if len(digits) not in (11, 21) or not digits.isdigit():
        raise InvalidPayload("manual pairing code must have 11 or 21 digits", "manual_length")
    if verhoeff_check_digit(digits[:-1]) != int(digits[-1]):
        raise InvalidPayload("manual pairing code check digit mismatch", "check_digit")

    first = int(digits[0])
    if first > 7:
        raise InvalidPayload("manual pairing code has a reserved leading digit", "manual_type")
    long_code = bool(first & 0x4)
    if long_code != (len(digits) == 21):
        raise InvalidPayload("manual pairing code length does not match its type", "manual_type")

    chunk2 = int(digits[1:6])
    chunk3 = int(digits[6:10])
    short = ((first & 0x3) << 2) | (chunk2 >> 14)
    passcode = (chunk3 << 14) | (chunk2 & 0x3FFF)
    _validate_passcode(passcode)

    vendor_id = product_id = None
    if long_code:
        vendor_id, product_id = int(digits[10:15]), int(digits[15:20])
        if vendor_id > 0xFFFF or product_id > 0xFFFF:
            raise InvalidPayload("vendor or product id out of range", "range")

    return ManualCodeInfo(digits, passcode, short, vendor_id, product_id)
