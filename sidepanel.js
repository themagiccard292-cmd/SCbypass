const HOME = "https://claude.ai/new";
const frame = document.getElementById("frame");
const hint = document.getElementById("hint");

const reload = () => { hint.hidden = true; frame.src = HOME; };
const openTab = () => chrome.tabs.create({ url: HOME });

document.getElementById("btn-new").addEventListener("click", reload);
document.getElementById("btn-reload").addEventListener("click", () => { hint.hidden = true; frame.src = frame.src; });
document.getElementById("btn-tab").addEventListener("click", openTab);
document.getElementById("hint-reload").addEventListener("click", reload);
document.getElementById("hint-tab").addEventListener("click", openTab);

// If the page hasn't finished loading after a while, offer the fallbacks.
const timer = setTimeout(() => { hint.hidden = false; }, 15000);
frame.addEventListener("load", () => { clearTimeout(timer); hint.hidden = true; });
