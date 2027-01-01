"""Fake text to speech: a tone."""

import io
import math
import struct
import wave

from homeassistant.components.tts import TextToSpeechEntity


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([FakeTts()])


class FakeTts(TextToSpeechEntity):
    _attr_name = "Home Assistant Link"
    _attr_unique_id = "fake_tts"
    _attr_default_language = "he-IL"
    _attr_supported_languages = ["he-IL", "en-US"]

    def get_tts_audio(self, message, language, options):
        data = self.hass.data["fake_speech"]
        data["said"] = [*data["said"], message]
        if "broken" in message:
            return None, None
        out = io.BytesIO()
        with wave.open(out, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(16000)
            w.writeframes(b"".join(struct.pack("<h", int(9000 * math.sin(i * 0.1))) for i in range(24000)))
        return "wav", out.getvalue()
