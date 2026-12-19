#!/bin/sh
# Installs or updates the Home Voice page on Home Assistant.
# Run it in Home Assistant's Terminal app. It only writes config/www/voice/index.html.
set -eu
CONFIG="${CONFIG:-/config}"
[ -d "$CONFIG" ] || CONFIG=/homeassistant
URL="${URL:-https://github.com/FunkySpanky/ha-voice-assistant-pro/releases/latest/download/index.html}"

[ -f "$CONFIG/configuration.yaml" ] || { echo "No Home Assistant config folder found. Run: CONFIG=/path/to/config sh install.sh"; exit 1; }
NEW_WWW=""; [ -d "$CONFIG/www" ] || NEW_WWW=1
mkdir -p "$CONFIG/www/voice"
TMP="$CONFIG/www/voice/index.html.new"
trap 'rm -f "$TMP"' EXIT
curl -fsSL "$URL" -o "$TMP"
grep -q "</html>" "$TMP" || { echo "The download is not complete. Nothing was changed."; exit 1; }
mv "$TMP" "$CONFIG/www/voice/index.html"
echo "Installed: $CONFIG/www/voice/index.html"
[ -z "$NEW_WWW" ] || echo "The www folder is new: restart Home Assistant once, or the page gives a 404."
echo "Next: install home-voice.apk on the phone, or open https://YOUR-HOME-ASSISTANT/local/voice/index.html"
