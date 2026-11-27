// Content script that runs inside the claude.ai frame embedded in OUR side panel.
// It lets the panel use the claude.ai chat like a function: "send this text + screenshot,
// wait for Claude's reply, give me the ACTION line it wrote".
//
// It does nothing in normal claude.ai tabs, and it only accepts messages from this
// extension's own panel page.
(() => {
  const EXT_ORIGIN = chrome.runtime.getURL("").replace(/\/$/, "");
  if (window.parent === window) return;
  if (!(location.ancestorOrigins && location.ancestorOrigins[0] === EXT_ORIGIN)) return;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let cancelled = false;

  async function waitFor(fn, timeout, step = 200) {
    const t0 = Date.now();
    for (;;) {
      const v = fn();
      if (v) return v;
      if (cancelled || Date.now() - t0 > timeout) return null;
      await sleep(step);
    }
  }

  const visible = (el) => !!(el.offsetParent || el.getClientRects().length);

  // ---- finding the bits of the chat UI (kept deliberately loose; claude.ai can change) ----
  function findEditor() {
    const c = [...document.querySelectorAll('[contenteditable="true"], textarea')].filter(visible);
    return c.find((e) => e.matches('.ProseMirror, [role="textbox"]')) || c[c.length - 1] || null;
  }
  function findSend() {
    const btns = [...document.querySelectorAll("button")].filter(visible);
    return (
      btns.find((b) => /^send( message)?$/i.test(b.getAttribute("aria-label") || "")) ||
      btns.find((b) => /send/i.test(b.getAttribute("aria-label") || ""))
    );
  }
  const findStop = () =>
    [...document.querySelectorAll("button")].find((b) => visible(b) && /stop/i.test(b.getAttribute("aria-label") || ""));

  // ---- composing ----
  function setNativeValue(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
  }

  async function insertText(editor, text) {
    editor.focus();
    if (editor.tagName === "TEXTAREA") return setNativeValue(editor, text);
    document.execCommand("selectAll", false);
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    await sleep(200);
    if (!editor.innerText.trim()) document.execCommand("insertText", false, text);
  }

  function dataUrlToFile(dataUrl, name) {
    const [head, b64] = dataUrl.split(",");
    const type = (head.match(/data:([^;]+)/) || [])[1] || "image/jpeg";
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], name, { type });
  }

  // A number that changes when an attachment appears in the composer.
  const attachSignal = () =>
    [
      document.querySelectorAll('img[src^="blob:"]').length,
      document.querySelectorAll('[data-testid*="thumbnail" i], [data-testid*="attachment" i], [data-testid*="file" i]').length,
      (document.body.innerText.match(/screenshot/gi) || []).length,
    ].join("|");

  async function attachImage(dataUrl, editor) {
    const file = dataUrlToFile(dataUrl, "screenshot.jpg");
    const before = attachSignal();
    editor.focus();
    const dt = new DataTransfer();
    dt.items.add(file);
    editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    if (await waitFor(() => attachSignal() !== before, 6000)) return true;

    const input = document.querySelector('input[type="file"]');
    if (input) {
      const d = new DataTransfer();
      d.items.add(file);
      input.files = d.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      if (await waitFor(() => attachSignal() !== before, 8000)) return true;
    }
    return false;
  }

  // ---- reading Claude's reply ----
  // Claude is told to answer with a line that starts with ACTION: and then JSON.
  const ACTION_RE = /^ACTION:\s*(\{.*\})/gm;
  const readActions = () =>
    [...document.body.innerText.replace(/[“”]/g, '"').matchAll(ACTION_RE)].map((m) => m[1]);

  async function waitForReply(before) {
    const t0 = Date.now();
    let lastLen = -1;
    let stableSince = Date.now();
    let sawStream = false;
    while (Date.now() - t0 < 180000) {
      await sleep(400);
      if (cancelled) return { error: "cancelled" };
      const streaming = !!findStop();
      if (streaming) sawStream = true;
      const len = document.body.innerText.length;
      if (len !== lastLen) { lastLen = len; stableSince = Date.now(); }
      const stable = Date.now() - stableSince;
      const actions = readActions();
      if (!streaming && actions.length > before && stable > 1200) {
        const raw = actions[actions.length - 1];
        try { return { action: JSON.parse(raw) }; }
        catch { return { error: "Claude's ACTION line wasn't valid JSON", raw }; }
      }
      if (!streaming && sawStream && stable > 5000) return { error: "no ACTION line in reply" };
      if (!sawStream && stable > 25000 && Date.now() - t0 > 25000) return { error: "Claude never started replying (usage limit reached?)" };
    }
    return { error: "timed out waiting for Claude" };
  }

  // ---- commands from the panel ----
  async function ask({ text, image }) {
    cancelled = false;
    const editor = await waitFor(findEditor, 15000);
    if (!editor) throw new Error("Can't find the chat box. Are you signed in to claude.ai?");
    const before = readActions().length;
    const attached = image ? await attachImage(image, editor) : true;
    await insertText(editor, text);
    const send = await waitFor(() => { const b = findSend(); return b && !b.disabled ? b : null; }, 25000);
    if (!send) throw new Error("The send button never became available (still uploading, or a usage limit?).");
    send.click();
    return { attached, ...(await waitForReply(before)) };
  }

  const handlers = {
    ping: async () => ({ ready: !!findEditor() }),
    ask,
    stop: async () => { cancelled = true; findStop()?.click(); return {}; },
  };

  window.addEventListener("message", async (e) => {
    if (e.source !== window.parent || e.origin !== EXT_ORIGIN) return;
    const m = e.data;
    if (!m || m.source !== "claude-agent" || !handlers[m.cmd]) return;
    let reply;
    try { reply = { ok: true, result: await handlers[m.cmd](m) }; }
    catch (err) { reply = { ok: false, error: String((err && err.message) || err) }; }
    window.parent.postMessage({ source: "claude-agent-bridge", id: m.id, ...reply }, EXT_ORIGIN);
  });
})();
