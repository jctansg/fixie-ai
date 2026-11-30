# Fixie AI (Ask Fixie)

A friendly AI repair helper for the home — describe a plumbing, electrical, appliance, HVAC or auto problem (or snap a photo) and get step-by-step guidance with safety notes.

**Live:** https://jctansg.github.io/fixie-ai/

## Features
- Six repair domains: plumbing, electrical, IT & tech, appliances, heating & air, auto — each with its own safety guidance
- Attach up to 4 photos per message; images are resized to JPEG client-side before sending
- Camera capture or file picker for photos
- Streaming replies with a stop button and retry
- Endpoint test button and model/temperature settings
- Conversations persist in this browser; dark/light theme
- Installable PWA with offline cache
- 12 languages: English, 中文, हिन्दी, Español, Français, Bahasa Indonesia, Português, Русский, العربية, 日本語, 한국어, Tiếng Việt

## Languages
English, 中文, हिन्दी, Español, Français, Bahasa Indonesia, Português, Русский, العربية, 日本語, 한국어, Tiếng Việt — pick a language in the topbar.

## AI configuration (BYOK)
- OpenAI-compatible chat-completions endpoint; enter base URL, API key and model in AI settings
- Key stays in this browser's localStorage (`fixie-ai.v1`); requests go only to your endpoint
- Photos are downscaled in the browser (canvas → JPEG) before upload to keep payloads small

## Run locally
Any static server from the repo root or this folder:
```bash
python3 -m http.server 8000
# → http://localhost:8000/fixie-ai/index.html
```

## Structure
```
fixie-ai/
├── index.html … vn.html   # one page per language
├── style.css              # all styles
├── app.js                 # application logic (ES module)
├── i18n.js                # dictionaries + t()/applyStaticI18n()
├── sw.js                  # service worker (PWA offline cache)
├── manifest.webmanifest   # PWA manifest
└── icon.svg / og-image.png
```

## License
MIT
