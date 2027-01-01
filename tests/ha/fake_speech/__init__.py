"""Stand-ins for Home Assistant Link's engines, for tests only."""

DOMAIN = "fake_speech"


async def async_setup_entry(hass, entry):
    """Load the fake engines. What they should do is set with the fake_speech.script action."""
    hass.data[DOMAIN] = {"heard": ["hello"], "received": [], "said": []}

    async def script(call):
        hass.data[DOMAIN].update(call.data)

    async def report(call):
        return {k: v for k, v in hass.data[DOMAIN].items() if k != "heard"}

    hass.services.async_register(DOMAIN, "script", script)
    hass.services.async_register(DOMAIN, "report", report, supports_response="only")
    await hass.config_entries.async_forward_entry_setups(entry, ["stt", "tts", "conversation"])
    return True
