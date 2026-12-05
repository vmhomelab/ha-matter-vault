"""Sidebar panel and dashboard card registration for Matter Vault."""

from __future__ import annotations

from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant
from homeassistant.loader import async_get_integration

from .const import (
    CARD_MODULE,
    DOMAIN,
    PANEL_COMPONENT,
    PANEL_ICON,
    PANEL_URL_PATH,
    STATIC_URL_BASE,
    TITLE,
)

FRONTEND_DIR = Path(__file__).parent / "frontend"
_STATIC_REGISTERED = f"{DOMAIN}_static_registered"
_CARD_URL = f"{DOMAIN}_card_url"


async def async_register_panel(hass: HomeAssistant) -> None:
    """Serve the frontend files, add the admin-only sidebar panel and the card."""
    version = (await async_get_integration(hass, DOMAIN)).version
    # Versioned URL: browsers fetch fresh modules (incl. relative imports) after an update.
    url_base = f"{STATIC_URL_BASE}/{version}"

    if not hass.data.get(_STATIC_REGISTERED):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(url_base, str(FRONTEND_DIR), cache_headers=False)]
        )
        hass.data[_STATIC_REGISTERED] = True

    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL_PATH,
        webcomponent_name=PANEL_COMPONENT,
        sidebar_title=TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=f"{url_base}/{PANEL_COMPONENT}.js",
        require_admin=True,
        config={},
    )

    # Loaded on every dashboard so `custom:matter-vault-card` works without a manual
    # Lovelace resource. The card itself only shows data to administrators.
    card_url = f"{url_base}/{CARD_MODULE}"
    frontend.add_extra_js_url(hass, card_url)
    hass.data[_CARD_URL] = card_url


def async_unregister_panel(hass: HomeAssistant) -> None:
    """Remove the sidebar panel and the card module."""
    frontend.async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)
    if card_url := hass.data.pop(_CARD_URL, None):
        frontend.remove_extra_js_url(hass, card_url)
