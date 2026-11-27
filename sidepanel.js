const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";
const MAX_TOKENS = 8192;
const MODEL_NAMES = {
  "claude-sonnet-5-5": "Sonnet 5.5",
  "claude-opus-5-5": "Opus 5.5",
  "claude-fable-5-2": "Fable 5.2",
  "claude-haiku-5-5": "Haiku 5.5",
};

const $ = (id) => document.getElementById(id);
const els = {
  messages: $("messages"), input: $("input"), send: $("btn-send"), banner: $("banner"),
  modelLabel: $("model-label"), history: $("view-history"), historyList: $("history-list"),
  settings: $("view-settings"), form: $("settings-form"), key: $("set-key"),
  model: $("set-model"), system: $("set-system"), status: $("settings-status"),
};

const state = {
  apiKey: "", model: "claude-sonnet-5-5", system: "",
  chats: [], currentId: null,
  controller: null, // non-null while a reply is streaming
};

// ---------- storage ----------
async function load() {
  const data = await chrome.storage.local.get(["settings", "chats", "currentId"]);
  Object.assign(state, {
    apiKey: data.settings?.apiKey || "",
    model: data.settings?.model || state.model,
    system: data.settings?.system || "",
    chats: data.chats || [],
    currentId: data.currentId || null,
  });
  if (!currentChat()) state.currentId = null;
}
const saveSettings = () =>
  chrome.storage.local.set({ settings: { apiKey: state.apiKey, model: state.model, system: state.system } });
const saveChats = () => chrome.storage.local.set({ chats: state.chats, currentId: state.currentId });

const currentChat = () => state.chats.find((c) => c.id === state.currentId) || null;

// ---------- rendering ----------
function renderModelLabel() {
  els.modelLabel.textContent = MODEL_NAMES[state.model] || state.model;
}

function renderMessages() {
  els.messages.textContent = "";
  const chat = currentChat();
  if (!chat || !chat.messages.length) {
    els.messages.innerHTML =
      '<div class="empty"><div class="mark">✻</div><h3>How can I help?</h3><p>Ask anything. Your chats stay in this browser.</p></div>';
    return;
  }
  chat.messages.forEach((m) => els.messages.appendChild(messageNode(m)));
  scrollToBottom(true);
}

function messageNode(m) {
  const wrap = document.createElement("div");
  wrap.className = "msg " + m.role;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  if (m.role === "user") bubble.textContent = m.content;
  else bubble.innerHTML = window.renderMarkdown(m.content);
  wrap.appendChild(bubble);
  if (m.role === "assistant") {
    const tools = document.createElement("div");
    tools.className = "msg-tools";
    tools.innerHTML = '<button type="button" data-copy-msg>Copy</button>';
    wrap.appendChild(tools);
  }
  return wrap;
}

function scrollToBottom(force) {
  const el = els.messages;
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  if (force || near) el.scrollTop = el.scrollHeight;
}

function showBanner(msg) {
  els.banner.textContent = msg;
  els.banner.hidden = !msg;
}

function setStreaming(on) {
  els.send.classList.toggle("stop", on);
  els.send.title = on ? "Stop" : "Send";
  els.send.setAttribute("aria-label", on ? "Stop" : "Send");
  els.send.innerHTML = on
    ? '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/></svg>';
}

// ---------- chat actions ----------
function newChat() {
  if (state.controller) state.controller.abort();
  state.currentId = null;
  saveChats();
  showBanner("");
  renderMessages();
  els.input.focus();
}

async function send() {
  if (state.controller) { state.controller.abort(); return; } // button doubles as Stop
  const text = els.input.value.trim();
  if (!text) return;
  if (!state.apiKey) { showBanner("Add your Anthropic API key in Settings first."); openOverlay(els.settings); return; }

  showBanner("");
  let chat = currentChat();
  if (!chat) {
    chat = { id: crypto.randomUUID(), title: text.slice(0, 60), updated: Date.now(), messages: [] };
    state.chats.unshift(chat);
    state.currentId = chat.id;
  }
  chat.messages.push({ role: "user", content: text });
  const assistant = { role: "assistant", content: "" };
  els.input.value = "";
  autosize();
  renderMessages();

  const node = messageNode(assistant);
  const bubble = node.querySelector(".bubble");
  bubble.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
  node.querySelector(".msg-tools").hidden = true;
  els.messages.appendChild(node);
  scrollToBottom(true);

  state.controller = new AbortController();
  setStreaming(true);
  let frame = 0;
  const paint = () => { frame = 0; bubble.innerHTML = window.renderMarkdown(assistant.content); scrollToBottom(); };

  try {
    await streamReply(chat.messages.slice(0, -1).concat({ role: "user", content: text }), state.controller.signal, (delta) => {
      assistant.content += delta;
      if (!frame) frame = requestAnimationFrame(paint);
    });
  } catch (err) {
    if (err.name !== "AbortError") {
      showBanner(friendlyError(err));
      if (!assistant.content) {
        // Nothing came back: undo the turn and hand the text back to the box.
        chat.messages.pop();
        els.input.value = text;
        autosize();
        if (!chat.messages.length) {
          state.chats = state.chats.filter((c) => c.id !== chat.id);
          state.currentId = null;
        }
      }
    }
  } finally {
    cancelAnimationFrame(frame);
    state.controller = null;
    setStreaming(false);
  }

  if (assistant.content) {
    chat.messages.push(assistant);
    chat.updated = Date.now();
  }
  await saveChats();
  renderMessages();
}

async function streamReply(messages, signal, onDelta) {
  const body = {
    model: state.model,
    max_tokens: MAX_TOKENS,
    stream: true,
    messages: messages.map(({ role, content }) => ({ role, content })),
  };
  if (state.system.trim()) body.system = state.system.trim();

  const res = await fetch(API_URL, {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      "x-api-key": state.apiKey,
      "anthropic-version": API_VERSION,
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let detail = "";
    try { detail = (await res.json())?.error?.message || ""; } catch { /* non-JSON body */ }
    const e = new Error(detail || res.statusText);
    e.status = res.status;
    throw e;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const evt = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const line = evt.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      let data;
      try { data = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (data.type === "content_block_delta" && data.delta?.type === "text_delta") onDelta(data.delta.text);
      else if (data.type === "error") throw new Error(data.error?.message || "Stream error");
    }
  }
}

function friendlyError(err) {
  if (err.status === 401) return "Invalid API key. Check it in Settings.";
  if (err.status === 429) return "Rate limited or out of credits. " + err.message;
  if (err.status === 529 || err.status >= 500) return "Anthropic is overloaded or down right now. Try again in a moment.";
  if (err instanceof TypeError) return "Network error. Check your connection.";
  return err.message || "Something went wrong.";
}

// ---------- overlays ----------
function openOverlay(el) {
  els.history.hidden = els.settings.hidden = true;
  el.hidden = false;
  if (el === els.history) renderHistory();
  if (el === els.settings) {
    els.key.value = state.apiKey;
    els.model.value = state.model;
    els.system.value = state.system;
    els.status.textContent = "";
  }
}
const closeOverlays = () => { els.history.hidden = true; els.settings.hidden = true; els.input.focus(); };

function renderHistory() {
  const list = els.historyList;
  list.textContent = "";
  if (!state.chats.length) {
    list.innerHTML = '<p class="history-empty">No saved chats yet.</p>';
    return;
  }
  for (const c of state.chats) {
    const row = document.createElement("div");
    row.className = "history-item" + (c.id === state.currentId ? " active" : "");
    const open = document.createElement("button");
    open.className = "open";
    open.dataset.open = c.id;
    const t = document.createElement("span");
    t.className = "t";
    t.textContent = c.title;
    const d = document.createElement("span");
    d.className = "d";
    d.textContent = new Date(c.updated).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    open.append(t, d);
    const del = document.createElement("button");
    del.className = "icon-btn";
    del.dataset.del = c.id;
    del.title = "Delete";
    del.setAttribute("aria-label", "Delete chat");
    del.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>';
    row.append(open, del);
    list.appendChild(row);
  }
}

// ---------- events ----------
function autosize() {
  els.input.style.height = "auto";
  els.input.style.height = Math.min(els.input.scrollHeight, 180) + "px";
}

async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    const old = btn.textContent;
    btn.textContent = "Copied";
    setTimeout(() => (btn.textContent = old), 1200);
  } catch { /* clipboard unavailable */ }
}

els.messages.addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  if (btn.hasAttribute("data-copy")) copyText(btn.closest(".codeblock").querySelector("code").textContent, btn);
  if (btn.hasAttribute("data-copy-msg")) {
    const idx = [...els.messages.children].indexOf(btn.closest(".msg"));
    const m = currentChat()?.messages[idx];
    if (m) copyText(m.content, btn);
  }
});

els.historyList.addEventListener("click", async (e) => {
  const open = e.target.closest("[data-open]");
  const del = e.target.closest("[data-del]");
  if (open) {
    if (state.controller) state.controller.abort();
    state.currentId = open.dataset.open;
    await saveChats();
    showBanner("");
    renderMessages();
    closeOverlays();
  } else if (del) {
    state.chats = state.chats.filter((c) => c.id !== del.dataset.del);
    if (state.currentId === del.dataset.del) state.currentId = null;
    await saveChats();
    renderHistory();
    renderMessages();
  }
});

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  state.apiKey = els.key.value.trim();
  state.model = els.model.value;
  state.system = els.system.value;
  await saveSettings();
  renderModelLabel();
  els.status.textContent = "Saved.";
  if (state.apiKey) setTimeout(closeOverlays, 500);
});

$("btn-clear-all").addEventListener("click", async () => {
  if (!confirm("Delete all saved chats? This can't be undone.")) return;
  if (state.controller) state.controller.abort();
  state.chats = [];
  state.currentId = null;
  await saveChats();
  renderMessages();
  els.status.textContent = "All chats deleted.";
});

$("btn-new").addEventListener("click", () => { closeOverlays(); newChat(); });
$("btn-history").addEventListener("click", () => openOverlay(els.history));
$("btn-settings").addEventListener("click", () => openOverlay(els.settings));
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeOverlays));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeOverlays(); });

els.send.addEventListener("click", send);
els.input.addEventListener("input", autosize);
els.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
});

// ---------- boot ----------
(async function init() {
  await load();
  renderModelLabel();
  renderMessages();
  if (!state.apiKey) openOverlay(els.settings);
  else els.input.focus();
})();
