"""Adds the fake engines without questions."""

from homeassistant.config_entries import ConfigFlow


class FakeFlow(ConfigFlow, domain="fake_speech"):
    async def async_step_user(self, user_input=None):
        return self.async_create_entry(title="Fake speech", data={})
