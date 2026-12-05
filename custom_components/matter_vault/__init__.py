"""Matter Vault – keep Matter QR codes and pairing codes safe in Home Assistant."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType

from .const import DOMAIN
from .services import async_setup_services
from .store import VaultStore

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type MatterVaultConfigEntry = ConfigEntry[VaultStore]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register services once, independent of the config entry."""
    async_setup_services(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: MatterVaultConfigEntry) -> bool:
    """Load the vault from storage."""
    store = VaultStore(hass)
    await store.async_load()
    entry.runtime_data = store
    return True


async def async_unload_entry(hass: HomeAssistant, entry: MatterVaultConfigEntry) -> bool:
    """Unload the vault. Stored codes are kept on disk."""
    return True
