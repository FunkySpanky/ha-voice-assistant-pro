"""Home Voice: a voice assistant page in the Home Assistant sidebar."""

from pathlib import Path

from homeassistant.components.frontend import (
    async_register_built_in_panel,
    async_remove_panel,
)
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration

from .const import DOMAIN, PANEL_PATH, STATIC_URL

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Serve the page. A path can't be removed again, so this runs once."""
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC_URL, str(Path(__file__).parent / "frontend"), False)]
    )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Add the page to the sidebar."""
    integration = await async_get_integration(hass, DOMAIN)
    async_register_built_in_panel(
        hass,
        "iframe",
        sidebar_title="Home Voice",
        sidebar_icon="mdi:account-voice",
        frontend_url_path=PANEL_PATH,
        # The version makes browsers load the new page after an update.
        config={"url": f"{STATIC_URL}/index.html?v={integration.version}"},
    )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Remove the page from the sidebar."""
    async_remove_panel(hass, PANEL_PATH)
    return True
