"use strict";
(() => {
  // src/background/message-guards.js
  globalThis.CZMessageGuards = Object.freeze({
    isExtensionPage(sender, path) {
      const senderUrl = sender?.url?.split(/[?#]/, 1)[0];
      return sender?.id === chrome.runtime.id && senderUrl === chrome.runtime.getURL(path);
    }
  });
})();
