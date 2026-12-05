"""Shared fixtures for Matter Vault tests."""

from __future__ import annotations

import pytest
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.matter_vault.const import DOMAIN


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Enable loading custom integrations in all tests."""
    return


@pytest.fixture
async def setup_vault(hass: HomeAssistant) -> MockConfigEntry:
    """Set up a loaded Matter Vault config entry."""
    entry = MockConfigEntry(domain=DOMAIN, title="Matter Vault")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry
