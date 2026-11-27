# Claude Chat (browser extension)

Claude in your browser's side panel, using your normal claude.ai login (no API key),
plus an **agent mode** that can see and act on the page you're looking at.

## Install (Chrome, Edge, Brave, or any Chromium browser)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Click the toolbar icon. Claude opens in the side panel; sign in once.

## Agent mode

1. Open the web page you want Claude to work on (a normal http/https page) in the active tab.
2. In the panel's bottom bar, type what you want ("add the cheapest one to the cart") and press **Run**.
   The first time, Chrome asks to let the extension access web pages. Allow it.
3. Each step the extension screenshots the tab, pastes it into the claude.ai chat you can see
   in the panel, reads Claude's reply, and performs one action: click, double-click, type,
   key press, scroll, navigate, or wait. A ring shows where it clicked.
4. **Stop** halts it at any time. It also stops after 30 steps.

Safety:
- Claude marks risky actions (submitting, sending, buying, deleting) and you must confirm them.
  Navigating to a different site always asks. Tick "Confirm every action" to approve each step.
- The prompt tells Claude to treat page content as untrusted and never to type passwords or
  payment details, but a model can still be fooled by a malicious page. Watch what it does and
  don't point it at sensitive accounts.

Limits:
- It uses ordinary page events, not real mouse and keyboard input, so some sites ignore them.
  It can't see or click inside cross-origin iframes, native dropdowns, or browser UI.
- Each step is a full chat turn, so it's slow (several seconds per action) and counts against
  your claude.ai usage limits.

## How it works

- The panel frames `https://claude.ai/new`. claude.ai normally refuses to be framed, so
  `background.js` removes the `X-Frame-Options` / `Content-Security-Policy` response headers for
  frames requested by this extension only. Other websites still cannot frame claude.ai.
- `bridge.js` runs inside that frame (only when it's embedded by this extension), finds the chat
  box, attaches the screenshot, sends the message, and reads the reply line that starts with `ACTION:`.
- `sidepanel.js` runs the loop and executes actions on the tab with `chrome.scripting`.

## Caveat

Agent mode drives claude.ai's own web page, which has no public interface. It depends on that page's
structure and could break whenever claude.ai changes. It was tested against a stand-in page, not the
live site, so expect to need fixes in `bridge.js`. Automating the site this way may also fall outside
claude.ai's terms of use, so use it at your own discretion.
