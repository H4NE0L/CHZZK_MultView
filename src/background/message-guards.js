globalThis.CZMessageGuards = Object.freeze({
  isExtensionPage(sender, path) {
    // Extension-page messages may not expose frameId consistently across
    // popup contexts. The exact extension ID and document URL are the
    // authorization boundary; the requested page path must match exactly.
    const senderUrl = sender?.url?.split(/[?#]/, 1)[0];
    return sender?.id === chrome.runtime.id &&
      senderUrl === chrome.runtime.getURL(path);
  }
});
