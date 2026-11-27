# Claude Chat (browser extension)

Claude in your browser's side panel. It uses your normal claude.ai login, so there is
no API key and nothing to configure.

## Install (Chrome, Edge, Brave, or any Chromium browser)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Click the extension's toolbar icon. Claude opens in the side panel; sign in once.

## How it works

The panel shows `https://claude.ai/new` in a frame. claude.ai normally refuses to be
framed, so `background.js` removes the `X-Frame-Options` / `Content-Security-Policy`
response headers for frames requested by this extension only. Other websites still
cannot frame claude.ai. The extension asks for access to `claude.ai` and nothing else,
and it doesn't read your chats or credentials.

## Notes

- Toolbar buttons: **New chat**, **Reload**, and **Open in a tab** (fallback if the
  panel ever misbehaves, for example during a Cloudflare check).
- "Continue with Google/Apple" sign-in may open a popup; email sign-in stays in the panel.
- This depends on claude.ai's site behaviour, so a future site change could break it.
