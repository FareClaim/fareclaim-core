# FareClaim Side Panel (Manifest V3)

Manifest V3 Chrome and Edge Side Panel extension for scanning official Australian public transport portals locally and autofilling fare adjustment claims without leaving your browser.

Licensed under `PolyForm-Noncommercial-1.0.0`.

## Zero-Trust Security Architecture

- **Minimal permissions:** `sidePanel`, `storage`, `activeTab` only. No `cookies`, no `webRequest`, no `<all_urls>`.
- **Zero outbound network calls:** Extension pages enforce `connect-src 'none'` in `manifest.json`.
- **RAM-only session queue:** Queued refund claims live exclusively in `chrome.storage.session` and are wiped automatically when the browser closes.
- **No credential or card reading:** DOM extractors skip `<input type="password">` and `autocomplete*="cc-"` elements.
- **Human-in-the-loop submission:** The extension fills official refund fields and highlights them for review. It never clicks Submit.

## Supported Portals

- **Queensland (Translink):** `ticketing.translink.com.au` (contactless), `gocard.translink.com.au` (go card), `translink.com.au` (refund enquiry form)
- **New South Wales (Transport for NSW / Opal):** `transportnsw.info`, `opal.com.au`
- **FareClaim web handoff:** `fareclaim.app`, `www.fareclaim.app`, `v2.fareclaim.app`

## Development & Packaging

```bash
npm install
npm run typecheck
npm test
npm run build        # Production HTTPS-only build -> dist/
npm run build:dev    # Local dev build (adds http://127.0.0.1:4321/*) -> dist/
npm run package      # Builds production dist/ and writes release/fareclaim-side-panel-v2.0.0.zip
```

## Load Unpacked in Chrome or Edge

1. Run `npm run build` (or `npm run build:dev` for local Astro testing).
2. Open `chrome://extensions/` (or `edge://extensions/`).
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select `fareclaim-app/browser-extension/dist`.
5. Open `https://ticketing.translink.com.au/` or `https://gocard.translink.com.au/`, sign in to your travel history, click the FareClaim toolbar icon, and click **Scan this page**.
