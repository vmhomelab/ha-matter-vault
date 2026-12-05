"""Persistent storage for Matter Vault.

Only the user-provided data (QR payload, manual code, metadata) is persisted.
Decoded fields such as vendor id or discriminator are derived on read, so the
QR payload stays the single source of truth.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any
from uuid import uuid4

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN, STORAGE_KEY, STORAGE_VERSION
from .payload import (
    InvalidPayload,
    decode_qr,
    format_manual_code,
    manual_code_from_payload,
    parse_manual_code,
)


class VaultError(Exception):
    """Base error carrying a translation key for user-facing messages."""

    translation_key = "unknown"

    def __init__(self, message: str, **placeholders: str) -> None:
        super().__init__(message)
        self.placeholders = placeholders


class InvalidCode(VaultError):
    """The provided QR payload or manual code is invalid."""

    translation_key = "invalid_code"


class CodeMismatch(VaultError):
    """QR payload and manual code describe different devices."""

    translation_key = "code_mismatch"


class DuplicateCode(VaultError):
    """The code is already stored."""

    translation_key = "duplicate_code"


class UnknownCode(VaultError):
    """No code with the given id exists."""

    translation_key = "unknown_code"


EDITABLE_FIELDS = ("name", "area_id", "device_id", "note")


@dataclass
class VaultCode:
    """A stored Matter pairing code."""

    id: str
    name: str
    manual_code: str
    qr_payload: str | None = None
    area_id: str | None = None
    device_id: str | None = None
    note: str | None = None
    created_at: str = ""
    updated_at: str = ""
    label_printed_at: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)

    def to_storage(self) -> dict[str, Any]:
        """Return the persisted representation."""
        return {
            "id": self.id,
            "name": self.name,
            "qr_payload": self.qr_payload,
            "manual_code": self.manual_code,
            "area_id": self.area_id,
            "device_id": self.device_id,
            "note": self.note,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "label_printed_at": self.label_printed_at,
            **self.extra,
        }

    def as_dict(self) -> dict[str, Any]:
        """Return the stored data enriched with decoded information."""
        data = self.to_storage()
        data.update(describe_code(self.qr_payload, self.manual_code))
        return data

    @classmethod
    def from_storage(cls, data: dict[str, Any]) -> VaultCode:
        """Create a code from its persisted representation."""
        known = {
            "id", "name", "qr_payload", "manual_code", "area_id",
            "device_id", "note", "created_at", "updated_at", "label_printed_at",
        }  # fmt: skip
        return cls(
            id=data["id"],
            name=data["name"],
            manual_code=data["manual_code"],
            qr_payload=data.get("qr_payload"),
            area_id=data.get("area_id"),
            device_id=data.get("device_id"),
            note=data.get("note"),
            created_at=data.get("created_at") or "",
            updated_at=data.get("updated_at") or "",
            label_printed_at=data.get("label_printed_at"),
            extra={key: value for key, value in data.items() if key not in known},
        )


def describe_code(qr_payload: str | None, manual_code: str) -> dict[str, Any]:
    """Return decoded information for a QR payload and/or manual code."""
    info: dict[str, Any] = {
        "manual_code": manual_code,
        "manual_code_formatted": format_manual_code(manual_code),
        "vendor_id": None,
        "product_id": None,
        "discriminator": None,
        "commissioning_flow": None,
        "discovery": [],
    }
    manual = parse_manual_code(manual_code)
    info["short_discriminator"] = manual.short_discriminator
    info["vendor_id"] = manual.vendor_id
    info["product_id"] = manual.product_id
    if qr_payload:
        payload = decode_qr(qr_payload).as_dict()
        payload.pop("passcode")
        payload.pop("version")
        info.update(payload)
    return info


def resolve_codes(qr_payload: str | None, manual_code: str | None) -> tuple[str | None, str]:
    """Validate the input and return the normalised (qr_payload, manual_code)."""
    try:
        payload = decode_qr(qr_payload) if qr_payload else None
        manual = parse_manual_code(manual_code) if manual_code else None
    except InvalidPayload as err:
        raise InvalidCode(str(err), error=str(err), reason=err.reason) from err

    if payload is None and manual is None:
        raise InvalidCode("no code given", error="no code given", reason="missing")
    if payload is not None and manual is not None and not manual.matches(payload):
        raise CodeMismatch("manual pairing code does not belong to the QR code")

    normalized_qr = qr_payload.strip().upper() if qr_payload else None
    if payload is not None:
        return normalized_qr, manual_code_from_payload(payload)
    assert manual is not None
    return None, manual.digits


def resolve_any(value: str) -> tuple[str | None, str]:
    """Resolve a single scanned/typed value that may be a QR payload or a pairing code.

    Only digits, spaces and dashes are treated as a manual pairing code; anything
    else (e.g. a scanned URL or Wi-Fi QR code) is validated as QR payload so the
    user gets the meaningful "must start with MT:" error.
    """
    value = (value or "").strip()
    if value and all(char.isdigit() or char in " -" for char in value):
        return resolve_codes(None, value)
    return resolve_codes(value, None)


class VaultStore:
    """In-memory view of the vault backed by Home Assistant storage."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Initialise the store."""
        self._store: Store[dict[str, Any]] = Store(
            hass, STORAGE_VERSION, STORAGE_KEY, private=True, atomic_writes=True
        )
        self._codes: dict[str, VaultCode] = {}

    async def async_load(self) -> None:
        """Load all codes from disk."""
        data = await self._store.async_load() or {}
        self._codes = {item["id"]: VaultCode.from_storage(item) for item in data.get("codes", [])}

    async def _async_save(self) -> None:
        await self._store.async_save(
            {"codes": [code.to_storage() for code in self._codes.values()]}
        )

    @property
    def codes(self) -> list[VaultCode]:
        """Return all codes sorted by name."""
        return sorted(self._codes.values(), key=lambda code: code.name.casefold())

    def get(self, code_id: str) -> VaultCode:
        """Return a code or raise UnknownCode."""
        try:
            return self._codes[code_id]
        except KeyError:
            raise UnknownCode(f"unknown code {code_id}", code_id=code_id) from None

    async def async_add(
        self,
        name: str,
        qr_payload: str | None = None,
        manual_code: str | None = None,
        **fields: Any,
    ) -> VaultCode:
        """Validate and store a new code."""
        qr, manual = resolve_codes(qr_payload, manual_code)
        for existing in self._codes.values():
            if existing.manual_code == manual or (qr and existing.qr_payload == qr):
                raise DuplicateCode(f"code already stored as {existing.name}", name=existing.name)

        now = dt_util.utcnow().isoformat()
        code = VaultCode(
            id=uuid4().hex,
            name=name,
            manual_code=manual,
            qr_payload=qr,
            created_at=now,
            updated_at=now,
            area_id=fields.get("area_id"),
            device_id=fields.get("device_id"),
            note=fields.get("note"),
        )
        self._codes[code.id] = code
        await self._async_save()
        return code

    async def async_update(self, code_id: str, **changes: Any) -> VaultCode:
        """Update editable metadata of a code."""
        code = self.get(code_id)
        for key, value in changes.items():
            if key in EDITABLE_FIELDS:
                setattr(code, key, value)
        code.updated_at = dt_util.utcnow().isoformat()
        await self._async_save()
        return code

    async def async_remove(self, code_id: str) -> None:
        """Delete a code."""
        self.get(code_id)
        del self._codes[code_id]
        await self._async_save()

    async def async_mark_printed(self, code_ids: list[str]) -> None:
        """Remember that labels were printed for the given codes."""
        codes = [self.get(code_id) for code_id in code_ids]
        now = dt_util.utcnow().isoformat()
        for code in codes:
            code.label_printed_at = now
        await self._async_save()


def get_store(hass: HomeAssistant) -> VaultStore | None:
    """Return the store of the loaded config entry, if any."""
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state is ConfigEntryState.LOADED:
            return entry.runtime_data
    return None
