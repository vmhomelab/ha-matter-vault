"""Config flow for Matter Vault."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.core import callback

from .const import CONF_LOG_REVEALS, CONF_MASK_CODES, DOMAIN, TITLE
from .store import get_settings


class MatterVaultConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle the setup of Matter Vault (single instance)."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Confirm the setup."""
        if user_input is not None:
            return self.async_create_entry(title=TITLE, data={})
        return self.async_show_form(step_id="user")

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Return the options flow (same settings as in the panel)."""
        return MatterVaultOptionsFlow()


class MatterVaultOptionsFlow(OptionsFlow):
    """Edit the Matter Vault settings."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Show the settings form."""
        if user_input is not None:
            return self.async_create_entry(data=user_input)
        # Resolved via the handler (entry id) so this also works before HA 2024.11.
        current = get_settings(self.hass.config_entries.async_get_entry(self.handler))
        schema = vol.Schema(
            {
                vol.Required(CONF_MASK_CODES, default=current[CONF_MASK_CODES]): bool,
                vol.Required(CONF_LOG_REVEALS, default=current[CONF_LOG_REVEALS]): bool,
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema)
