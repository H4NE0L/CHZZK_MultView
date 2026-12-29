"use strict";
(() => {
  // src/background/background.js
  importScripts("../shared/session-store.js", "viewer-tabs.js", "../shared/recordings-store.js", "cookie-bridge.js", "message-guards.js");
  chrome.runtime.onInstalled.addListener(() => {
    CZCookieBridge.init().catch(console.error);
  });
  chrome.runtime.onStartup.addListener(() => {
    CZCookieBridge.init().catch(console.error);
  });
  importScripts("audible-tabs.js");
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return;
    if (["VIEWER_REGISTER_SESSION", "VIEWER_SAVE_STATE"].includes(message?.type)) {
      CZViewerTabs.session(message, sender).then(sendResponse).catch((error) => sendResponse({ ok: false, error: String(error) }));
      return true;
    }
    if (message?.type === "UNMUTE_VIEWER_TAB") {
      CZAudibleTabs.unmute(sender, message.tabId).then(sendResponse).catch((error) => sendResponse({ ok: false, error: String(error) }));
      return true;
    }
    if (message?.type === "OPEN_MULTIVIEW_FROM_POPUP") {
      if (!CZMessageGuards.isExtensionPage(sender, "src/popup/popup.html")) {
        sendResponse({ ok: false, error: "팝업 페이지에서만 멀티뷰를 열 수 있습니다." });
        return false;
      }
      CZCookieBridge.init().then(() => CZViewerTabs.open(message.initialInputs, { target: message.target === "tab" ? "tab" : "window" })).then(sendResponse).catch((error) => {
        console.error("[치지직 통합관제실] 멀티뷰 열기 실패:", error);
        sendResponse({ ok: false, error: String(error) });
      });
      return true;
    }
    if (message?.type === "COOKIE_BRIDGE_INIT") {
      const allowed = CZMessageGuards.isExtensionPage(sender, "src/viewer/viewer.html") || CZMessageGuards.isExtensionPage(sender, "src/popup/popup.html");
      if (!allowed) {
        sendResponse({ ok: false, error: "허용되지 않은 쿠키 브리지 요청입니다." });
        return false;
      }
      CZCookieBridge.init().then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: String(error) }));
      return true;
    }
  });
  chrome.tabs.onUpdated.addListener((_id, change) => {
    if (change.url) CZViewerTabs.refreshRules().catch(console.error);
  });
  chrome.tabs.onRemoved.addListener(() => CZViewerTabs.refreshRules().catch(console.error));
  chrome.runtime.onStartup.addListener(() => CZViewerTabs.refreshRules().catch(console.error));
  CZViewerTabs.refreshRules().catch(console.error);
  importScripts("recording-results.js");
  importScripts("site-viewer.js");
  importScripts("chat-metadata.js");
  importScripts("power-diagnostics.js");
  importScripts("settings-backup.js");
})();
