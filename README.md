# Home Voice

A real-time voice assistant for Home Assistant, in Hebrew and English. You talk, it answers out loud and controls your home. It lives in Home Assistant's sidebar, and uses either **Home Assistant Link** or **Gemini Live** for the voice.

> [!NOTE]
> **4.0 beta.** This version adds Home Assistant Link and installs as an integration. The Android app and the installer below still open version 3, so you can use both side by side.

> [!WARNING]
> **This project was built by AI.** The code, the tests and this documentation were written by an AI assistant (Claude), directed by a person who is not a professional developer. It has had no independent security review.
>
> It can control real devices, including locks, alarms, heating and garage doors. **Read the code and test it yourself before you rely on it.** You alone are responsible for installing and using it, and for anything that results. See the [full disclaimer](#disclaimer).

<p>
  <img src="docs/idle.png" width="240" alt="Idle screen: a glowing orb and the words Tap to talk">
  <img src="docs/speaking.png" width="240" alt="Speaking screen: the orb, captions in Hebrew, and a card showing the light that was turned off">
</p>

## Two voice services

You choose one when you first open it, and can switch in Settings.

| | Home Assistant Link (Assist) | Gemini Live |
|---|---|---|
| You need | A [Link](https://www.home-assistant.io/link/) subscription (formerly Home Assistant Cloud) | A Gemini API key |
| Who hears and speaks | The speech engines of the Assist assistant you choose | Google |
| Who answers | That assistant's agent: built-in Assist, or an AI agent you added | Gemini |
| Controls | Devices you exposed to Assist | Most device types, minus the ones you hide |
| Asks before locks, covers and alarms | **No.** Assist acts at once | Yes |
| Follow-up questions | Yes, when the agent asks something, or always (a setting) | Yes |
| Interrupt by talking | No, tap the orb | Yes |
| DJ mode, whisper mode, one-time schedules | No | Yes |

No Link subscription? Any other Assist assistant with speech-to-text works too, including a local one.

With Link, pick a different assistant under Settings → Assist assistant. "Automatic" takes one that uses Link and matches the phone's language. The line below it shows who hears, answers and speaks. If the agent that answers is a Google or OpenAI one, that company still receives the text of what you said.

## Features

These describe Gemini Live; the table above shows what differs with Link.

- **Real conversation.** Speech in, speech out, through Google's Gemini Live. No wake word: tap the orb or press the phone's side button. You can interrupt it.
- **Hebrew and English**, also mixed. It answers in the language you used.
- **Controls your home.** Lights, switches, climate, covers, fans, media players, scenes, scripts, buttons, vacuums, locks and alarms. It also answers questions about sensors and states.
- **Asks before risky actions.** Locks, alarms, covers, and anything named garage, gate or boiler need a spoken "yes" or a tap on Confirm.
- **Timers and one-time schedules.** "Turn on the fan in 5 minutes and off at sunrise." They run in Home Assistant, also with the app closed.
- **Music and DJ mode** (with Music Assistant). Ask for a song, or describe a vibe and it picks a set.
- **Whisper mode.** Whisper, and it whispers back at a lower volume.
- **Personal.** Choose its name and voice, what it calls you, and your own instructions.
- **No long-lived Home Assistant token.** You sign in with your normal Home Assistant account.

## What you need

- Home Assistant 2026.12 or newer.
- A Home Assistant Link subscription, **or** a [Gemini API key](https://aistudio.google.com/apikey) from Google AI Studio.
- An https address for Home Assistant, such as Link's remote access. Browsers allow the microphone only over https.
- Optional: an Android 8 or newer phone for the version 3 app.
- Optional: Music Assistant for music, and the Home Assistant phone app for timer alerts.

**About the free Gemini tier:** when checked in December 2026 it allowed about 20 requests a day. That runs out quickly. Check Google's current limits and prices.

## Installation

1. Get the integration, either way:
   - **By hand:** copy `custom_components/home_voice` from this repository to `config/custom_components/home_voice`.
   - **Marketplace** (once 4.0 is released): open the Marketplace, add `https://github.com/FunkySpanky/ha-voice-assistant-pro` as a custom repository of type Integration, and download Home Voice.
2. Restart Home Assistant.
3. Settings → Devices & services → Add integration → **Home Voice**.
4. Open **Home Voice** in the sidebar, choose a voice service, and tap the orb.

To remove it, delete the integration there, then delete the folder and restart.

## Version 3: the page and the Android app

### 1. Put the page on Home Assistant

**With the installer.** Open Home Assistant's Terminal app and run:

```sh
curl -fsSL https://github.com/FunkySpanky/ha-voice-assistant-pro/releases/latest/download/install.sh -o install.sh
cat install.sh     # read it first
sh install.sh
```

It only writes `config/www/voice/index.html`.

**By hand.** Download `index.html` from the [latest release](https://github.com/FunkySpanky/ha-voice-assistant-pro/releases/latest) and copy it to `config/www/voice/index.html`, with the File editor or Samba share app.

If the `www` folder did not exist before, restart Home Assistant once.

### 2. Install the Android app

Download `home-voice.apk` from the latest release, open it on the phone, and allow installs from that source. The app asks for your Home Assistant address:

| You type | How it connects |
|---|---|
| `xxxx.ui.nabu.casa` | Nabu Casa, works anywhere |
| `192.168.1.10:8123` or `homeassistant.local` | Your home Wi-Fi |
| `100.x.y.z:8123` | Tailscale, works wherever Tailscale is on |
| `https://my.domain:8443` | Any other https address |

Then sign in with your Home Assistant account and allow the microphone.

### 3. Add the Gemini key

- **Simple:** paste it into the app when asked. It is saved in your Home Assistant account, and the app can read it.
- **Safer:** keep it on the server, so the app only gets single-use passes that expire after 30 minutes:
  1. Add `gemini_api_key: "your key"` to `secrets.yaml`.
  2. Add [`ha/configuration-snippet.yaml`](ha/configuration-snippet.yaml) to `configuration.yaml`, and restart.
  3. Create a script with the id `home_voice_token` from [`ha/script-home_voice_token.yaml`](ha/script-home_voice_token.yaml).

### 4. Open it with the power button (optional)

Menu names differ between phones:
- Settings → Apps → Default apps → Digital assistant app → **Home Voice**.
- Settings → Advanced features or Gestures → press and hold the side button → **Digital assistant**.

### Updating and removing

- **Update:** run the installer again. Install a new APK only when a release says the app changed.
- **Remove:** delete `config/www/voice`, uninstall the app, and remove the script and settings from step 3 if you added them. Delete leftover schedules under Settings → Automations.

## Timers and schedules

- Say "set the AC to 24 at 5 tomorrow morning", "what's scheduled?" or "cancel the fan".
- "10 minute timer for the pasta" notifies the phone of the person who set it. That phone needs the Home Assistant app, and must be listed under that person in Settings → People. Name a Music Assistant speaker to hear it there too.
- Each one is a normal one-time automation. Old ones are deleted by the assistant.
- If Home Assistant is off at that time, the schedule is skipped. Do not use this for anything safety-critical.
- Only Home Assistant administrators can create them.

## Privacy and security

- **With Link,** your voice goes through Nabu Casa's service, and the text goes to the agent of the assistant you chose. Nothing is sent to Google unless that assistant uses it.
- **With Gemini Live, Google receives** your voice during a conversation, and a list of your devices with their names, areas and states. Google says that free-tier data may be used to improve its products. Read its terms.
- **Plain http is not encrypted.** Wi-Fi addresses without https send traffic, including your sign-in, in the clear on your network. Tailscale encrypts it. The app passes http through a small relay inside the phone, because Android allows the microphone only on https or on the phone itself.
- **It acts with your account's rights.** The confirmation step is a safeguard in the page, not a security boundary. Consider signing in with an account that can't reach sensitive devices.
- **Voice recognition makes mistakes.** It can mishear you, or react to a TV or to someone else in the room.

## Known limits

- The Link path is tested in a real Home Assistant, but with stand-ins for Link's speech engines, not yet with Link itself.
- Most testing is automated, with a simulated microphone, Gemini and Home Assistant. Real-world use so far is one home and one phone model.
- The app is not in the Play Store, so Android warns you when you install it.
- No repeating schedules.
- Some on-screen text is English only.

## Optional: hide devices from the assistant

The page skips entities whose id matches a pattern in your Home Assistant account (`frontend/set_user_data`, key `home_voice`, field `ignore`, a JavaScript regular expression). Default: `_identify$|_learn$|^script\.home_voice_token$`.

## Development

- `custom_components/home_voice/frontend/index.html` is the whole assistant: no build step, no dependencies. The Python files only serve it and add the sidebar entry.
- `tests/e2e.js` runs it in headless Chrome against simulated services. It needs Chrome (set `CHROME` to its path outside Windows) and a recent Node.js: `node tests/e2e.js custom_components/home_voice/frontend/index.html <output folder> server|account|badvoice`
- `tests/ha/link.js` tests the Link path in a real Home Assistant, with fake speech engines: `HASS=/path/to/hass node tests/ha/link.js <output folder>`. It needs Playwright.
- `android/build.sh` builds the APK without Gradle. To build your own, use your own signing key.

## License

[MIT](LICENSE).

## Disclaimer

This software was created with AI and is provided "as is", without warranty of any kind, express or implied.

- **Verify it yourself.** Review the code, the installer and the permissions before you install, and test with harmless devices first. Don't rely on the claims in this document alone.
- **You are responsible.** By using it you accept full responsibility for its use and for any result, including damage, data loss, security problems, unwanted device actions, injury, and charges from Google or others. To the extent the law allows, the author is not liable.
- **Not for safety.** Do not depend on it for security, medical, fire, heating or other critical functions.
- **Not affiliated** with or endorsed by Home Assistant, Nabu Casa, Google, Music Assistant, Spotify or Anthropic. Their names belong to their owners.
