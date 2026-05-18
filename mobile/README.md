# mobile — VoiceSynthesizer (Expo / React Native)

iOS + Android client for VoiceSynthesizer. Talks directly to `infer/` over HTTP.

## Setup

```bash
cd mobile
npm install                      # already done if you bootstrapped
```

You need:
- Node 20+ (already required by `infer/web`)
- Xcode + iOS Simulator (for `npm run ios`)
- Android Studio + an emulator (for `npm run android`)
- Or the **Expo Go** app on your physical phone (fastest path)

## Run

Start the inference service first (in another terminal):

```bash
cd ../infer
SYNTH_BACKEND=stub .venv/bin/uvicorn main:app --port 7860
# or SYNTH_BACKEND=xtts once you've installed the ML deps
```

Then start Expo:

```bash
cd mobile
npm start                         # opens Expo dev tools, shows QR code
# or
npm run ios                       # iOS Simulator
npm run android                   # Android emulator
```

## Pointing the app at the inference service

The mobile app needs a URL it can reach over the network.

| Where it runs | URL to set in Settings |
|---|---|
| iOS Simulator | `http://localhost:7860` |
| Android Emulator | `http://10.0.2.2:7860` |
| Physical phone (same Wi-Fi) | `http://<your-mac-lan-ip>:7860` — e.g. `http://192.168.1.42:7860` |

Find your LAN IP: `ipconfig getifaddr en0`.

Open the **⚙ Settings** sheet from the top-right, paste the URL, hit "Save & test". The status dot turns green when the service responds.

## Bangla

XTTS-v2 doesn't support Bangla; the app routes to IndicF5, which needs the *transcript* of your voice sample. Open Settings and paste the text you read aloud while recording. Bangla cards will show a clear error until that field is set.

## Architecture

```
App.tsx                       — single screen, holds sample/text/lang state
src/
  components/
    CaptureRow.tsx           — Record + Upload Audio buttons, runs preprocess
    ComposeRow.tsx           — language picker + text input
    LanguageReel.tsx         — vertical FlatList of language cards (the "reel")
    SettingsSheet.tsx        — bottom sheet for INFER_URL + reference text
  lib/
    api.ts                   — pingInfer / synthesize / preprocessSample
    languages.ts             — language metadata + flag emojis
    recorder.ts              — expo-av wrapper for record/stop
```

## Notes

- Audio recordings are stored in the OS cache and uploaded as `audio/m4a`.
- Generated WAVs are written to `FileSystem.cacheDirectory` and played back via `expo-av`.
- Tap a language card to generate (and auto-play). Tap again to play. Tap a third time to stop.
- The reel resets all cached clips when you change the sample or text — they'd be stale.
