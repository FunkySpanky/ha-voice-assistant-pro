# Home Voice

A real-time voice assistant for Home Assistant, in Hebrew and English. You talk, it answers out loud and controls your home. It runs as a web page served by your own Home Assistant, plus a small Android app so the phone's power button can open it.

> [!WARNING]
> **This project was built by AI.** The code, the tests and this documentation were written by an AI assistant (Claude), directed by a person who is not a professional developer. It has had no independent security review.
>
> It can control real devices, including locks, alarms, heating and garage doors. **Read the code and test it yourself before you rely on it.** You alone are responsible for installing and using it, and for anything that results. See the [full disclaimer](#disclaimer).

<p>
  <img src="docs/idle.png" width="240" alt="Idle screen: a glowing orb and the words Tap to talk">
  <img src="docs/speaking.png" width="240" alt="Speaking screen: the orb, captions in Hebrew, and a card showing the light that was turned off">
  <img src="docs/switches.png" width="240" alt="Which one? Switches for the lights that could be meant, with All on and All off">
</p>

## Features

- **Real conversation.** Speech in, speech out, through Google's Gemini Live. No wake word: tap the orb or press the phone's side button. You can interrupt it.
- **Hebrew and English**, also mixed. It answers in the language you used.
- **Controls your home.** Lights, switches, climate, covers, fans, media players, scenes, scripts, buttons, vacuums, locks and alarms. It also answers questions about sensors and states.
- **Asks before risky actions.** Locks, alarms, covers, and switches, buttons, scenes or scripts with names like door, gate, garage, boiler or restart need a tap on Confirm. A spoken "yes" is not enough. You can mark more devices.
- **Shows switches when it's unclear.** "The light" in a room with three lights: tap the one you mean.
- **For the whole family.** Invite people with a link or QR code, and let each person control only what they see on your dashboard.
- **Timers and one-time schedules.** "Turn on the fan in 5 minutes and off at sunrise." They run in Home Assistant, also with the app closed.
- **Music and DJ mode** (with Music Assistant). Ask for a song, or describe a vibe and it picks a set.
- **Whisper mode.** Whisper, and it whispers back at a lower volume.
- **A butler's manner.** It may suggest something useful, but acts only when asked.
- **Personal.** Choose its name and voice, what it calls you, and your own instructions.
- **No long-lived Home Assistant token.** You sign in with your normal Home Assistant account.

See the [release notes](CHANGELOG.md) for what changed in each version.

## What you need

- Home Assistant. Developed on a 2026 release; older ones are untested.
- A [Gemini API key](https://aistudio.google.com/apikey) from Google AI Studio.
- An Android 8 or newer phone for the app. Without it, the page also opens in a browser, over https.
- Optional: Music Assistant for music, and the Home Assistant phone app for timer alerts.

**About the free Gemini tier:** it has a small daily limit, shared by everyone who uses your key. Published numbers differ, so check the limit for your own project in Google AI Studio before inviting people.

## Installation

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

Download `home-voice.apk` from the latest release, open it on the phone, and allow installs from that source. The app lists the Home Assistant it finds on your Wi-Fi. Choose it, or type an address:

| You type | How it connects |
|---|---|
| `xxxx.ui.nabu.casa` | Nabu Casa, works anywhere |
| `192.168.1.10:8123` or `homeassistant.local` | Your home Wi-Fi |
| `100.x.y.z:8123` | Tailscale, works wherever Tailscale is on |
| `https://my.domain:8443` | Any other https address |

Then sign in with your Home Assistant account and allow the microphone. The first time, you also choose the assistant's name and voice. To use another address later: Settings → Change address.

### 3. Add the Gemini key

- **Simple:** paste it into the app when asked. It is saved in your Home Assistant account, and the app can read it.
- **Safer:** keep it on the server, so the app only gets single-use passes that expire after 30 minutes:
  1. Add `gemini_api_key: "your key"` to `secrets.yaml`.
  2. Add [`ha/configuration-snippet.yaml`](ha/configuration-snippet.yaml) to `configuration.yaml`, and restart.
  3. Create a script with the id `home_voice_token` from [`ha/script-home_voice_token.yaml`](ha/script-home_voice_token.yaml).

### 4. Invite your family (optional)

- Each person needs their own Home Assistant account. It doesn't have to be an administrator, except to create timers and schedules.
- Use the safer key setup from step 3, or each person is asked for a Gemini key.
- Settings → **Invite family** shows a link and a QR code. They hold your home's address and nothing secret. The page it opens installs the app and connects it.
- Settings → **Home rules** (administrators only):
  - Choose a dashboard. Everyone who isn't an administrator can then use only the devices on the views they are allowed to see there. Subviews are ignored.
  - **Also allow** adds devices that are not on the dashboard.
  - **Needs a tap** marks more devices as risky.
  - Until you choose a dashboard, everyone can use every device.

<img src="docs/home-rules.png" width="240" alt="Home rules: a dashboard to choose, and for each device the boxes Needs a tap and Also allow">

### 5. Open it with the power button (optional)

Menu names differ between phones:
- Settings → Apps → Default apps → Digital assistant app → **Home Voice**.
- Settings → Advanced features or Gestures → press and hold the side button → **Digital assistant**.

### Updating and removing

- **Update:** run the installer again. Install a new APK only when a release says the app changed.
- **From version 3 to 4:** install both the new page and the new APK. Until the APK is updated, a phone has no Change address button and can't open invitations.
- **Remove:** delete `config/www/voice`, uninstall the app, and remove the script and settings from step 3 if you added them. Delete leftover schedules under Settings → Automations.

## Talking to it

| On the screen | What it means |
|---|---|
| One moment… | Opening the microphone. Wait. |
| Listening, speak now | Speak. It may still be connecting, but nothing you say is lost. |
| Got it… | Working on it. |

- **Confirm card:** the action runs only if you tap Confirm, within a minute.
- **Which one?** Tap a switch, use All on or All off, or say the name. The switches stay until you close them.
- **Slow start?** Settings show how long each step of the last start took.

## Timers and schedules

- Say "set the AC to 24 at 5 tomorrow morning", "what's scheduled?" or "cancel the fan".
- "10 minute timer for the pasta" notifies the phone of the person who set it. That phone needs the Home Assistant app, and must be listed under that person in Settings → People. Name a Music Assistant speaker to hear it there too.
- Each one is a normal one-time automation. Old ones are deleted by the assistant.
- If Home Assistant is off at that time, the schedule is skipped. Do not use this for anything safety-critical.
- Only Home Assistant administrators can create them.

## Privacy and security

- **Google receives** your voice during a conversation, and a list of your devices with their names, areas and states. Google says that free-tier data may be used to improve its products. Read its terms.
- **Plain http is not encrypted.** Wi-Fi addresses without https send traffic, including your sign-in, in the clear on your network. Tailscale encrypts it. The app passes http through a small relay inside the phone, because Android allows the microphone only on https or on the phone itself.
- **It acts with your account's rights.** Confirm cards and Home rules are safeguards in the page, not a security boundary: the same account can still control every device elsewhere in Home Assistant.
- **Risky devices are recognised by type and name.** A script called "Evening" that opens a door is not. Check the list in Home rules and mark what is missing.
- **Invitations hold only your home's address.** Still, send them only to people you trust.
- **Signing out** also ends the sign-in in Home Assistant.
- **Voice recognition makes mistakes.** It can mishear you, or react to a TV or to someone else in the room.

## Known limits

- Most testing is automated, with a simulated microphone, Gemini and Home Assistant. Real-world use so far is one home and one phone model.
- The app is not in the Play Store, so Android warns you when you install it.
- Other voices near you can still confuse it. Hold the phone close.
- No repeating schedules.
- Some on-screen text is English only.

## Optional: hide devices from the assistant

The page skips entities whose id matches a pattern in your Home Assistant account (`frontend/set_user_data`, key `home_voice`, field `ignore`, a JavaScript regular expression). Default: `_identify$|_learn$|^script\.home_voice_token$`.

## Development

- `index.html` is the whole assistant: no build step, no dependencies.
- `tests/e2e.js` runs it in headless Chrome against simulated services. It expects Windows with Chrome and a recent Node.js: `node tests/e2e.js index.html <output folder> server|account|badvoice`
- `android/build.sh` builds the APK without Gradle. To build your own, use your own signing key.

## License

[MIT](LICENSE).

## Disclaimer

This software was created with AI and is provided "as is", without warranty of any kind, express or implied.

- **Verify it yourself.** Review the code, the installer and the permissions before you install, and test with harmless devices first. Don't rely on the claims in this document alone.
- **You are responsible.** By using it you accept full responsibility for its use and for any result, including damage, data loss, security problems, unwanted device actions, injury, and charges from Google or others. To the extent the law allows, the author is not liable.
- **Not for safety.** Do not depend on it for security, medical, fire, heating or other critical functions.
- **Not affiliated** with or endorsed by Home Assistant, Nabu Casa, Google, Music Assistant, Spotify or Anthropic. Their names belong to their owners.
