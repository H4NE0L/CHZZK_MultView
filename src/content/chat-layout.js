"use strict";
(() => {
  // src/content/chat/badge-presentation.js
  function createBadgePresentation() {
    const rows = '[class*="live_chatting_list_item"],[data-chat-message],[class^="_chatting_message_"],[class*=" _chatting_message_"]';
    const names = '[data-chat-nickname],[class*="live_chatting_username_nickname"],[class^="_nickname_"],[class*=" _nickname_"]';
    let enabled = false;
    const hidden = /* @__PURE__ */ new Map();
    function restore(node) {
      const original = hidden.get(node);
      if (!original) return;
      hidden.delete(node);
      node.removeAttribute("data-cz-native-badge");
      if (original.value) node.style.setProperty("display", original.value, original.priority);
      else node.style.removeProperty("display");
    }
    function hide(node) {
      if (!hidden.has(node)) hidden.set(node, { value: node.style.getPropertyValue("display"), priority: node.style.getPropertyPriority("display") });
      node.setAttribute("data-cz-native-badge", "");
      if (node.style.getPropertyValue("display") !== "none" || node.style.getPropertyPriority("display") !== "important") node.style.setProperty("display", "none", "important");
    }
    function mark(row) {
      const targets = /* @__PURE__ */ new Set();
      const nickname = [...row.querySelectorAll(names)].find((node) => !node.querySelector(names));
      if (!nickname) return;
      const bodies = [...row.querySelectorAll('[data-chat-text],[class*="live_chatting_message_text"]')];
      for (const node of row.querySelectorAll('img,svg,[class*="badge" i],[data-user-role],[data-user-type]')) {
        if (node.contains(nickname) || bodies.some((body) => body.contains(node))) continue;
        const before = !!(node.compareDocumentPosition(nickname) & Node.DOCUMENT_POSITION_FOLLOWING);
        let leading = false;
        if (!before && !nickname.contains(node)) {
          try {
            const range = document.createRange();
            range.setStartAfter(nickname);
            range.setEndBefore(node);
            leading = !range.toString().trim();
          } catch (_) {
          }
        }
        const known = node.matches('[class*="badge" i],[data-user-role],[data-user-type]') || /인증|공식|배지|verified|badge/i.test([node.getAttribute("alt"), node.getAttribute("aria-label"), node.getAttribute("src")].join(" "));
        if (before || nickname.contains(node) || known || leading && node.matches("svg")) targets.add(node);
      }
      for (const node of [...targets]) {
        let wrapper = node.parentElement;
        for (let depth = 0; wrapper && wrapper !== row && depth < 3; depth++, wrapper = wrapper.parentElement) {
          if (wrapper.contains(nickname) || ![...wrapper.childNodes].every((child) => child.nodeType === 3 ? !child.textContent.trim() : child.nodeType === 1 && targets.has(child))) break;
          targets.add(wrapper);
        }
      }
      row.querySelectorAll("[data-cz-native-badge]").forEach((node) => {
        if (!targets.has(node)) restore(node);
      });
      targets.forEach(hide);
    }
    function scan(node) {
      if (node.nodeType !== 1) node = node.parentElement;
      if (!node || node.closest(".cz-native-chat-time")) return;
      const row = node.closest(rows);
      if (row) mark(row);
      else [...node.querySelectorAll(rows)].slice(-200).forEach(mark);
    }
    const observer = new MutationObserver((records) => {
      const nodes = /* @__PURE__ */ new Set();
      for (const record of records) {
        if (record.type === "childList") {
          for (const node of record.addedNodes) nodes.add(node);
          for (const node of record.removedNodes) if (node.nodeType === 1 && !node.isConnected) {
            if (hidden.has(node)) restore(node);
            node.querySelectorAll("[data-cz-native-badge]").forEach(restore);
          }
        } else nodes.add(record.target);
      }
      for (const node of nodes) scan(node);
    });
    function set(value) {
      const next = value === true;
      if (enabled === next) return;
      enabled = next;
      observer.disconnect();
      document.documentElement.setAttribute("data-cz-hide-chat-badges", String(enabled));
      if (enabled) {
        scan(document.documentElement);
        observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "src", "alt", "aria-label", "style"] });
      } else for (const node of [...hidden.keys()]) restore(node);
    }
    function dispose() {
      enabled = false;
      observer.disconnect();
      document.documentElement.removeAttribute("data-cz-hide-chat-badges");
      for (const node of [...hidden.keys()]) restore(node);
    }
    return { set, dispose };
  }

  // src/content/chat/header-style.js
  var headerStyles = `
.cz-chat-only { border:0!important; border-radius:0!important; }
html[data-cz-hide-chat-badges="true"] [data-cz-native-badge] { display:none!important; }
[data-cz-collection-target] { transition:background-color .12s ease,color .12s ease; }
[data-cz-collection-target]:hover:not(:disabled) { background:#34363d!important; color:#fff!important; }
[data-cz-collection-target][aria-pressed="true"] { background:#153a2e!important; color:#00dc9b!important; box-shadow:inset 3px 0 #00dc9b; }
[data-cz-collection-target][aria-pressed="true"]:hover:not(:disabled) { background:#205340!important; }
[data-cz-collection-target]:focus-visible { outline:2px solid #00dc9b; outline-offset:-2px; }
.cz-native-target-dot { display:inline-block!important; width:6px!important; height:6px!important; margin:0 6px 0 0!important; border-radius:50%!important; background:#00dc9b!important; vertical-align:middle!important; pointer-events:none!important; }
.cz-native-chat-time { display:inline!important; margin-right:6px!important; color:#fffafa!important; font-size:80%!important; font-weight:400!important; line-height:inherit!important; white-space:nowrap!important; }
`;

  // src/content/chat-layout.js
  globalThis.CZChatLayout = (() => {
    const badgePresentation = createBadgePresentation();
    function findReplayChatRoot(doc) {
      const markers = Array.from(doc.querySelectorAll("body *")).filter((el) => {
        const text = String(el.textContent || "").replace(/\s+/g, " ").trim();
        if (!text || text.length > 120) return false;
        return /라이브 채팅 다시보기|실시간 채팅 다시보기/i.test(text);
      });
      let best = null;
      for (const marker of markers) {
        let node = marker;
        for (let depth = 0; node && node !== doc.body && depth < 8; depth++, node = node.parentElement) {
          if (!isVisible(node)) continue;
          const rect = node.getBoundingClientRect();
          if (rect.width < 160 || rect.height < 120) continue;
          const text = String(node.textContent || "").replace(/\s+/g, " ").trim();
          let score = 20 - depth * 2;
          if (/라이브 채팅 다시보기|실시간 채팅 다시보기/i.test(text)) score += 12;
          if (node.querySelectorAll("li, [role='listitem']").length >= 3) score += 8;
          if (node.querySelectorAll("button").length >= 1) score += 2;
          if (rect.width > doc.documentElement.clientWidth * 0.95 && rect.height > doc.documentElement.clientHeight * 0.9) score -= 12;
          const area = rect.width * rect.height;
          if (!best || score > best.score || score === best.score && area < best.area) {
            best = { el: node, score, area };
          }
        }
      }
      return best?.el || null;
    }
    function findChatRoot(doc) {
      const selectors = [
        '[class*="live_chat"]',
        '[class*="LiveChat"]',
        '[class*="liveChat"]',
        '[class*="chat_area"]',
        '[class*="chatArea"]',
        '[class*="chat-container"]',
        '[class*="chatContainer"]',
        '[class*="chatting"]',
        '[class*="Chatting"]',
        '[class*="_chat_"]',
        '[class*="chat__"]',
        '[data-testid*="chat"]',
        '[data-test*="chat"]',
        '[id*="chat"]',
        '[id*="Chat"]',
        "aside"
      ];
      const candidates = [];
      for (const selector of selectors) {
        for (const el of doc.querySelectorAll(selector)) {
          if (!isVisible(el)) continue;
          if (el.matches("input,textarea,[contenteditable]") || /(?:input|textbox|composer)/i.test(String(el.className || ""))) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width < 160 || rect.height < 120) continue;
          let score = 0;
          if (rect.left > doc.documentElement.clientWidth * 0.35) score += 5;
          if (rect.height > 300) score += 2;
          if (el.querySelector("textarea, input, [contenteditable='true']")) score += 8;
          if (el.querySelectorAll("button").length >= 1) score += 2;
          if (/chat|채팅/i.test(`${el.className || ""} ${el.id || ""}`)) score += 4;
          if (el.querySelectorAll("li, [role='listitem']").length >= 3) score += 3;
          candidates.push({ el, score, area: rect.width * rect.height });
        }
      }
      candidates.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.area - a.area;
      });
      return candidates[0]?.el || null;
    }
    function isVisible(el) {
      const style = el.ownerDocument.defaultView.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }
    function prepareChatOnlyFrame(doc, chatRoot) {
      if (location.pathname.endsWith("/chat")) {
        let container = chatRoot;
        while (container) {
          container.classList.add("cz-chat-width");
          if (container === doc.documentElement) break;
          container = container.parentElement;
        }
        if (!doc.getElementById("cz-chat-viewport-width")) {
          const style = doc.createElement("style");
          style.id = "cz-chat-viewport-width";
          style.textContent = ".cz-chat-width{min-width:0!important;max-width:100%!important;box-sizing:border-box!important}html.cz-chat-width,body.cz-chat-width,.cz-chat-only{width:100%!important}";
          (doc.head || doc.documentElement).appendChild(style);
        }
        chatRoot.style.setProperty("width", "100%", "important");
        doc.querySelectorAll("video").forEach((video) => video.style.setProperty("display", "none", "important"));
        return;
      }
      const ancestors = /* @__PURE__ */ new Set();
      let node = chatRoot;
      while (node && node !== doc.body) {
        ancestors.add(node);
        node = node.parentElement;
      }
      for (const el of Array.from(doc.body.querySelectorAll("*"))) {
        if (el === chatRoot || chatRoot.contains(el) || ancestors.has(el)) continue;
        if (el.matches('video,nav,[class*="video_player"],[class*="VideoPlayer"],[class*="global_header"]')) el.style.setProperty("display", "none", "important");
      }
      doc.documentElement.style.cssText = "margin:0!important;padding:0!important;width:100%!important;height:100%!important;overflow:hidden!important;background:#111!important;";
      doc.body.style.cssText = "margin:0!important;padding:0!important;width:100%!important;height:100%!important;overflow:hidden!important;background:#111!important;";
      for (const ancestor of ancestors) {
        ancestor.style.setProperty("position", "static", "important");
        ancestor.style.setProperty("width", "100%", "important");
        ancestor.style.setProperty("height", "100%", "important");
        ancestor.style.setProperty("max-width", "100%", "important");
        ancestor.style.setProperty("max-height", "100%", "important");
        ancestor.style.setProperty("min-width", "0", "important");
        ancestor.style.setProperty("min-height", "0", "important");
        ancestor.style.setProperty("overflow", "hidden", "important");
        ancestor.style.setProperty("box-sizing", "border-box", "important");
        ancestor.style.setProperty("transform", "none", "important");
      }
      for (const el of [doc.documentElement, doc.body, chatRoot]) {
        el.style.setProperty("overflow", "hidden", "important");
        el.style.setProperty("box-sizing", "border-box", "important");
        el.style.setProperty("max-width", "100%", "important");
        el.style.setProperty("max-height", "100%", "important");
      }
      chatRoot.style.setProperty("display", "flex", "important");
      chatRoot.style.setProperty("position", "absolute", "important");
      chatRoot.style.setProperty("inset", "0", "important");
      chatRoot.style.setProperty("width", "100%", "important");
      chatRoot.style.setProperty("height", "100%", "important");
      chatRoot.style.setProperty("max-width", "100%", "important");
      chatRoot.style.setProperty("max-height", "100%", "important");
      chatRoot.style.setProperty("min-width", "0", "important");
      chatRoot.style.setProperty("min-height", "0", "important");
      chatRoot.style.setProperty("box-sizing", "border-box", "important");
      chatRoot.style.setProperty("z-index", "1", "important");
      const silence = () => {
        for (const video of doc.querySelectorAll("video")) {
          video.muted = true;
          video.volume = 0;
          video.pause();
        }
      };
      silence();
      const observer = new MutationObserver(silence);
      observer.observe(doc.documentElement, { childList: true, subtree: true });
      setTimeout(() => observer.disconnect(), 15e3);
    }
    function stabilizeInput(doc, root) {
      if (!doc.getElementById("cz-chat-input-size")) {
        const style = doc.createElement("style");
        style.id = "cz-chat-input-size";
        style.textContent = ".cz-chat-input-idle{box-sizing:border-box!important;height:46px!important;min-height:46px!important;max-height:46px!important;padding-top:8px!important;padding-bottom:8px!important;align-items:center!important}.cz-chat-input-idle textarea,.cz-chat-input-idle [contenteditable]{box-sizing:border-box!important;min-height:0!important;max-height:28px!important;line-height:24px!important;margin-top:0!important;margin-bottom:0!important}";
        (doc.head || doc.documentElement).appendChild(style);
      }
      root.querySelectorAll('textarea,[contenteditable],input[type="text"],input:not([type])').forEach((input) => {
        const box = input.closest('[class*="chat_input_box"],[class*="chatting_input_box"],[class*="chatInputBox"],[class*="ChatInputBox"],[class*="chat_input_field"],[class*="chatting_input_field"]');
        if (!box || box === root || !root.contains(box)) return;
        const empty = !String(input.value ?? input.textContent ?? "").trim();
        box.classList.toggle("cz-chat-input-idle", empty && !box.contains(doc.activeElement));
      });
    }
    let onHeader = null;
    function setPresentation(value) {
      badgePresentation.set(value.hideBadges);
    }
    function isNativeHeader(header) {
      const title = [...header.querySelectorAll("h1,h2,h3,strong,span,div")].some((el) => !el.children.length && ["채팅", "라이브 채팅 다시보기", "실시간 채팅 다시보기"].includes(el.textContent.trim()));
      const bare = [...header.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim() === "채팅");
      const replay = /^(라이브|실시간) 채팅 다시보기$/.test(header.textContent.trim()) || [...header.querySelectorAll("h1,h2,h3,strong,span")].some((el) => ["라이브 채팅 다시보기", "실시간 채팅 다시보기"].includes(el.textContent.trim()));
      return (title || bare) && (replay ? header.querySelectorAll("button").length >= 1 : /\d+\s*%/.test(header.textContent) && header.querySelectorAll("button").length >= 2);
    }
    function findHeader(scope) {
      const candidates = [...scope.querySelectorAll('.cz-native-chat-header,[class*="live_chatting_header"],[class*="video_chatting_header"],[data-chat-toolbar]')].filter(isNativeHeader);
      const innermost = candidates.find((node) => !candidates.some((other) => other !== node && node.contains(other)));
      if (innermost) return innermost;
      for (const el of scope.querySelectorAll("h1,h2,h3,strong,span,div")) {
        if (el.children.length || el.textContent.trim() !== "채팅") continue;
        let parent = el.parentElement;
        for (let depth = 0; parent && depth < 3; depth++, parent = parent.parentElement) if (parent.textContent.length < 160 && isNativeHeader(parent)) return parent;
      }
      return null;
    }
    function cleanClonedControls() {
      for (const header of document.querySelectorAll(".cz-native-chat-header")) {
        header.querySelectorAll("#cz-chat-settings,#cz-chat-channel,#cz-chat-power,.cz-native-menu-icon,.cz-channel-name").forEach((el) => el.remove());
        header.querySelectorAll(".cz-native-settings").forEach((el) => {
          el.classList.remove("cz-native-settings");
          if (el.getAttribute("aria-label") === "치지직 채팅 설정") el.removeAttribute("aria-label");
        });
        header.querySelectorAll(".cz-native-action-wrapper").forEach((el) => el.classList.remove("cz-native-action-wrapper"));
        header.classList.remove("cz-native-chat-header");
        const restore = (el) => {
          if (el?.style?.getPropertyValue("display") === "none" && el.style.getPropertyPriority("display") === "important") el.style.removeProperty("display");
        };
        const title = header.querySelector('[class*="header_title"],[class*="header_name"],h1,h2,h3');
        restore(title);
        header.querySelectorAll('[class*="font_size"],[class*="fontSize"],[class*="font-size"],[class*="header_font"],[class*="zoom"],[aria-label*="글씨"],[aria-label*="글자"],[title*="글씨"],[title*="글자"]').forEach(restore);
        for (const el of header.querySelectorAll("*")) {
          if (el.children.length) continue;
          const text = el.textContent.trim();
          if (text === "채팅" || /^[0-9]+ *%$/.test(text) || /^[+−–-]$/.test(text)) {
            restore(el.closest("button") || el);
            if (/^[0-9]+ *%$/.test(text)) {
              restore(el.previousElementSibling);
              restore(el.nextElementSibling);
            }
          }
        }
      }
    }
    function nativeHeader(root) {
      const header = findHeader(root);
      if (header) reportHeader(header);
    }
    function overlayRects() {
      return [...document.querySelectorAll('[role="dialog"],[role="menu"],[aria-modal="true"],[class^="_layer_"],[class*=" _layer_"],[class*="layer_popup"]')].filter((el) => {
        if (el.matches(".cz-chat-only") || el.querySelector(".cz-chat-only")) return false;
        if (!isVisible(el) || !el.children.length && !el.textContent.trim()) return false;
        const style = getComputedStyle(el), rect = el.getBoundingClientRect();
        return el.matches('[role="dialog"],[role="menu"],[aria-modal="true"]') || ["fixed", "absolute"].includes(style.position);
      }).slice(0, 16).map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      });
    }
    function overlayOpen() {
      return overlayRects().length > 0;
    }
    function reportHeader(header) {
      if (!onHeader) return;
      const rects = overlayRects();
      onHeader(Math.round(header.getBoundingClientRect().bottom), rects.length > 0, rects);
    }
    const timestampRows = '[class*="live_chatting_list_item"],[data-chat-message],[class^="_chatting_message_"],[class*=" _chatting_message_"]';
    let timestampRoot = null, timestampObserver = null, timestampsEnabled = false;
    function setTimestamps(on) {
      timestampsEnabled = on === true;
      timestampObserver?.disconnect();
      timestampObserver = null;
      timestampRoot = null;
      if (!timestampsEnabled) document.querySelectorAll(".cz-native-chat-time").forEach((node) => node.remove());
      else if (preparedRoot) stampMessages(preparedRoot);
    }
    function stampMessages(root) {
      if (!timestampsEnabled || timestampRoot === root) return;
      timestampObserver?.disconnect();
      timestampRoot = root;
      const stamp = (row) => {
        const own = row.querySelector(".cz-native-chat-time");
        if (row.querySelector("time:not(.cz-native-chat-time)") || row.querySelector(timestampRows)) {
          own?.remove();
          return;
        }
        const raw = row.getAttribute("data-cz-message-time") || row.getAttribute("data-message-time") || row.getAttribute("data-timestamp") || row.getAttribute("data-created-at");
        const parsed = CZImportantChat.timestamp(raw);
        if (parsed === null) {
          own?.remove();
          return;
        }
        const date = new Date(parsed), iso = date.toISOString();
        if (own?.dateTime === iso) return;
        const time = own || document.createElement("time");
        time.className = "cz-native-chat-time";
        time.dateTime = iso;
        time.textContent = date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
        time.title = "원본 메시지 작성 시각";
        if (!own) row.prepend(time);
      };
      const scan = (node) => {
        if (node.nodeType !== 1 || node.matches(".cz-native-chat-time")) return;
        if (node.matches(timestampRows)) stamp(node);
        node.querySelectorAll(timestampRows).forEach(stamp);
      };
      root.querySelectorAll(timestampRows).forEach(stamp);
      timestampObserver = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === "attributes") {
            if (record.target.matches(timestampRows)) stamp(record.target);
            continue;
          }
          for (const node of record.addedNodes) scan(node);
        }
      });
      timestampObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-cz-message-time", "data-message-time", "data-timestamp", "data-created-at"] });
    }
    let preparedRoot = null, preparedRootStyle = "";
    function prepare() {
      cleanClonedControls();
      const replay = location.pathname.startsWith("/video/");
      let root = preparedRoot?.isConnected ? preparedRoot : replay ? findReplayChatRoot(document) || findChatRoot(document) : findChatRoot(document);
      if (!root) return false;
      const header = findHeader(document);
      if (header && !root.contains(header)) {
        let common = root.parentElement;
        while (common && !common.contains(header)) common = common.parentElement;
        if (common && (location.pathname.endsWith("/chat") || common.getBoundingClientRect().width <= root.getBoundingClientRect().width + 40)) root = common;
      }
      if (root !== preparedRoot) {
        if (preparedRoot?.isConnected) preparedRoot.style.cssText = preparedRootStyle;
        preparedRootStyle = root.style.cssText;
        prepareChatOnlyFrame(document, root);
        preparedRoot = root;
      }
      root.classList.add("cz-chat-only");
      if (!document.getElementById("cz-chat-chrome")) {
        const style = document.createElement("style");
        style.id = "cz-chat-chrome";
        style.textContent = headerStyles;
        (document.head || document.documentElement).appendChild(style);
      }
      nativeHeader(root);
      stampMessages(root);
      if (overlayOpen()) root.querySelectorAll(".cz-chat-input-idle").forEach((el) => el.classList.remove("cz-chat-input-idle"));
      else stabilizeInput(document, root);
      return true;
    }
    function start(options = {}) {
      onHeader = options.onHeader || onHeader;
      const apply = () => {
        document.querySelectorAll("video").forEach((v) => {
          v.muted = true;
          v.volume = 0;
          try {
            v.pause();
          } catch (_) {
          }
        });
        prepare();
      };
      apply();
      let scheduled = false;
      const report = () => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
          scheduled = false;
          const header = findHeader(document);
          if (header) reportHeader(header);
        });
      };
      window.addEventListener("resize", report);
      document.addEventListener("scroll", report, true);
      const overlays = onHeader ? new MutationObserver(report) : null;
      overlays?.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "hidden", "open", "aria-hidden", "aria-expanded"] });
      document.addEventListener("click", report, true);
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") report();
      }, true);
      window.addEventListener("pagehide", () => {
        overlays?.disconnect();
        timestampObserver?.disconnect();
        badgePresentation.dispose();
      }, { once: true });
      document.addEventListener("focusin", apply);
      document.addEventListener("focusout", () => queueMicrotask(apply));
      document.addEventListener("input", apply);
      setInterval(apply, 1e3);
    }
    return { start, setPresentation, setTimestamps };
  })();
})();
