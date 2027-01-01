"""Config flow for Home Voice."""

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class HomeVoiceConfigFlow(ConfigFlow, domain=DOMAIN):
    """Add Home Voice. Its settings are in the page itself."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Confirm adding it."""
        if user_input is not None:
            return self.async_create_entry(title="Home Voice", data={})
        return self.async_show_form(step_id="user")
