"""Fake speech to text: says what the test scripted."""

from homeassistant.components import stt


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([FakeStt()])


class FakeStt(stt.SpeechToTextEntity):
    _attr_name = "Home Assistant Link"  # gives the entity id the real one has
    _attr_unique_id = "fake_stt"
    supported_languages = ["he-IL", "en-US"]
    supported_formats = [stt.AudioFormats.WAV]
    supported_codecs = [stt.AudioCodecs.PCM]
    supported_bit_rates = [stt.AudioBitRates.BITRATE_16]
    supported_sample_rates = [stt.AudioSampleRates.SAMPLERATE_16000]
    supported_channels = [stt.AudioChannels.CHANNEL_MONO]
    # Like Link's newer engine: it finds the end of speech itself.
    audio_processing = stt.SpeechAudioProcessing(
        requires_external_vad=False, prefers_auto_gain_enabled=False, prefers_noise_reduction_enabled=False
    )

    async def async_process_audio_stream(self, metadata, stream):
        data = self.hass.data["fake_speech"]
        text = data["heard"].pop(0) if data["heard"] else ""
        size, limit = 0, None if text.startswith("[tap]") else 48000  # 1.5 s, or until the user taps
        peak = 0
        async for chunk in stream:
            size += len(chunk)
            peak = max(peak, max(chunk, default=0))
            if limit and size >= limit:
                break
        data["received"] = [*data["received"], {"bytes": size, "language": metadata.language, "sound": peak > 0}]
        return stt.SpeechResult(text.removeprefix("[tap]"), stt.SpeechResultState.SUCCESS)
