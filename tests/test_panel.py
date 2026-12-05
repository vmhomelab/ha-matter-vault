"""Tests for the Matter Vault sidebar panel registration."""

from __future__ import annotations

from homeassistant.components.frontend import DATA_PANELS
from homeassistant.core import HomeAssistant
from homeassistant.loader import async_get_integration

from custom_components.matter_vault.const import DOMAIN, PANEL_URL_PATH


async def test_panel_registered_for_admins_only(hass: HomeAssistant, setup_vault) -> None:
    panel = hass.data[DATA_PANELS][PANEL_URL_PATH]
    assert panel.require_admin is True
    assert panel.sidebar_title == "Matter Vault"
    assert panel.sidebar_icon == "mdi:qrcode-scan"

    module_url = panel.config["_panel_custom"]["module_url"]
    version = (await async_get_integration(hass, DOMAIN)).version
    assert f"/{version}/" in module_url
    assert module_url.endswith("/matter-vault-panel.js")


async def test_panel_removed_on_unload(hass: HomeAssistant, setup_vault) -> None:
    await hass.config_entries.async_unload(setup_vault.entry_id)
    assert PANEL_URL_PATH not in hass.data[DATA_PANELS]

    # Reloading registers the panel again without errors (static path stays registered).
    assert await hass.config_entries.async_setup(setup_vault.entry_id)
    assert PANEL_URL_PATH in hass.data[DATA_PANELS]


async def test_frontend_files_are_served(hass: HomeAssistant, setup_vault, hass_client) -> None:
    panel = hass.data[DATA_PANELS][PANEL_URL_PATH]
    module_url = panel.config["_panel_custom"]["module_url"]
    base = module_url.rsplit("/", 1)[0]
    client = await hass_client()

    for name in ("matter-vault-panel.js", "vendor/jsQR.js"):
        resp = await client.get(f"{base}/{name}")
        assert resp.status == 200, name
        assert len(await resp.text()) > 100
