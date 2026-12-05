"""Matter Vault – keep Matter QR codes and pairing codes safe in Home Assistant."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN, EVENT_UPDATED
from .panel import async_register_panel, async_unregister_panel
from .services import async_setup_services
from .store import VaultStore
from .websocket import async_setup_websocket

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type MatterVaultConfigEntry = ConfigEntry[VaultStore]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register services and websocket commands once, independent of the config entry."""
    async_setup_services(hass)
    async_setup_websocket(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: MatterVaultConfigEntry) -> bool:
    """Load the vault from storage and add the sidebar panel."""
    store = VaultStore(hass)
    await store.async_load()
    entry.runtime_data = store
    # Settings are read on every request, so a change needs no reload – only a nudge
    # for open panels/cards (covers the panel and the options flow alike).
    entry.async_on_unload(entry.add_update_listener(_async_options_updated))
    await async_register_panel(hass)
    return True


async def _async_options_updated(hass: HomeAssistant, entry: MatterVaultConfigEntry) -> None:
    hass.bus.async_fire(EVENT_UPDATED)


async def async_unload_entry(hass: HomeAssistant, entry: MatterVaultConfigEntry) -> bool:
    """Unload the vault. Stored codes are kept on disk."""
    async_unregister_panel(hass)
    return True
