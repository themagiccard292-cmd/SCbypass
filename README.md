# Claude Chat (browser extension)

A Claude chat panel that lives in your browser's side panel. It talks directly to the
Anthropic API with your own key; there is no server in between and nothing to build.

## Install (Chrome, Edge, Brave, or any Chromium browser)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Click the extension's toolbar icon. The chat opens in the side panel.
4. On first run, paste your API key (from console.anthropic.com) in Settings.

## Features

- Streaming replies with Markdown and copyable code blocks
- Model picker (Sonnet 5.5, Opus 5.5, Fable 5.2, Haiku 5.5) and optional system prompt
- Saved chat history, with a Stop button while a reply is streaming
- Light and dark mode follow the system

## Privacy

Your key and chats are stored in the extension's local storage in your browser only.
The only network destination is `https://api.anthropic.com`.
