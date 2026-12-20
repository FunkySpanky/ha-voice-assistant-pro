# Release notes

## 4.0.0 (not released yet)

> **Built by AI.** Verify it yourself before use. You are responsible for using it. See the [disclaimer](https://github.com/FunkySpanky/ha-voice-assistant-pro#disclaimer).

**Update both parts:** the page on Home Assistant and the Android app.

**New**
- **Family invitations.** Settings → Invite family shows a link and a QR code. They hold your home's address, never a password. Each person signs in with their own Home Assistant account.
- **Home rules** (administrators). Choose a dashboard, and everyone who isn't an administrator can use only the devices on the views they can see there. You can allow extra devices, and mark more devices as needing a tap.
- **Switches on the screen** when it's unclear which device you mean.
- **Clearer listening.** "One moment…", then "Listening, speak now" as soon as the microphone is open, then "Got it…". What you say while it is still connecting is kept.
- **New address screen.** It finds Home Assistant on your Wi-Fi. Settings → Change address opens it again.
- Settings show how long the last start took.
- **An app icon:** the glowing orb. On Android 13 and newer it also follows your themed icons.

**Changed**
- **Risky actions need a tap on Confirm.** A spoken "yes" no longer works. More devices count as risky, such as switches and scripts named door or restart, and groups and scenes that hold a risky device.
- **Administrator rights are no longer needed**, except for timers and schedules.
- The assistant now behaves like a butler: it may suggest something, but acts only when asked. It is told to ask you to repeat an unclear command instead of guessing.
- Lights, media players and fans with "garage" or "gate" in their name no longer ask for confirmation. Mark them in Home rules if you want that back.

**Security**
- The app refuses to connect if another app on the phone holds its internal port. Before, that app could have received your sign-in. This affected `http` addresses only.
- Signing out also ends the sign-in in Home Assistant.
- A link from elsewhere can no longer sign you out or open the microphone.

**Good to know**
- Home rules limit this assistant only. They don't change what an account can do elsewhere in Home Assistant.
- Until you choose a dashboard in Home rules, everyone can use every device.
- Invitations need version 4 of the app.

**Files**
- `install.sh`: puts the page on Home Assistant, or updates it (run it in the Terminal app)
- `home-voice.apk`: the Android app 4.0, Android 8 or newer
- `index.html`: the page itself, for installing by hand

Steps: [installation](https://github.com/FunkySpanky/ha-voice-assistant-pro#installation).

## 3.0.1 (2026-12-19)

- The DJ button greets you in your phone's language.
- The project has the MIT license.
- The Android app has not changed since 3.0.0.

## 3.0.0 (2026-12-19)

First published version.
