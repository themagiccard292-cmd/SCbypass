// 1) Toolbar icon opens the side panel.
// 2) claude.ai normally refuses to be shown inside a frame (X-Frame-Options and
//    CSP frame-ancestors). We drop those headers, but ONLY for frames requested by
//    this extension itself, so other websites still cannot frame claude.ai.
const RULE_IDS = [1, 2];
const STRIP = [
  { header: "x-frame-options", operation: "remove" },
  { header: "content-security-policy", operation: "remove" },
  { header: "content-security-policy-report-only", operation: "remove" },
];

async function setup() {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error("setPanelBehavior failed:", err));

  const action = { type: "modifyHeaders", responseHeaders: STRIP };
  const base = { urlFilter: "||claude.ai/", resourceTypes: ["sub_frame"] };
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: RULE_IDS,
    addRules: [
      // frames loaded by this extension's pages
      { id: 1, priority: 1, action, condition: { ...base, initiatorDomains: [chrome.runtime.id] } },
      // requests not tied to any tab (e.g. the side panel itself)
      { id: 2, priority: 1, action, condition: { ...base, tabIds: [chrome.tabs.TAB_ID_NONE] } },
    ],
  });
}

chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);
setup(); // service worker may wake without either event
