"""QR code image rendering for Matter Vault."""

from __future__ import annotations

from functools import lru_cache

import segno


@lru_cache(maxsize=256)
def qr_image(qr_payload: str | None) -> str | None:
    """Return the QR code for a Matter payload as SVG data URI.

    Error correction level M matches the Matter recommendation; the quiet zone
    of 4 modules keeps the code scannable when printed on labels.
    """
    if not qr_payload:
        return None
    qr = segno.make(qr_payload, error="m", micro=False)
    return qr.svg_data_uri(scale=4, border=4, dark="#000", light="#fff")
