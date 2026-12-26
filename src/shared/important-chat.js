"use strict";
(() => {
  // src/shared/important-chat.ts
  var record = (value) => value && typeof value === "object" ? value : {};
  var importantChat = /* @__PURE__ */ (() => {
    const KEY = "chzzkImportantChatV1", GLOBAL_KEY = "chzzkImportantChatGlobalV1", CHANNEL_KEY = "chzzkImportantChatChannelsV1", BATCH_SIZE = 200;
    const clean = (value) => typeof value === "string" ? value.normalize("NFC").trim() : "";
    const nameKey = (value) => clean(value).toLocaleLowerCase("ko-KR");
    const nameList = (value) => [...new Map((Array.isArray(value) ? value : []).filter((n) => typeof n === "string").map((n) => clean(n).slice(0, 40)).filter(Boolean).map((n) => [nameKey(n), n])).values()].slice(0, 50);
    function settings(input = {}) {
      const value = record(input);
      return {
        nativeHideBadges: value.nativeHideBadges === true,
        hideBadges: value.hideBadges === true,
        enabled: value.enabled !== false,
        streamers: value.streamers !== false,
        managers: value.managers !== false,
        partners: value.partners !== false,
        names: nameList(value.names),
        excludedNames: nameList(value.excludedNames)
      };
    }
    function imageUrl(value) {
      if (typeof value !== "string" || value.length > 2048) return "";
      try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password && !url.port && (url.hostname === "pstatic.net" || url.hostname.endsWith(".pstatic.net")) ? url.href : "";
      } catch (_) {
        return "";
      }
    }
    function segments(value, fallback) {
      if (!Array.isArray(value)) return [{ type: "text", text: fallback }];
      const result = [];
      let remaining = 1e3, images = 0;
      for (const raw of value.slice(0, 64)) {
        const part = record(raw);
        if (!part || remaining <= 0) continue;
        if (part.type === "image") {
          const alt = clean(part.alt).slice(0, 80) || "[이모티콘]", src = imageUrl(part.src);
          if (src && images < 64) {
            result.push({ type: "image", src, alt });
            images++;
            remaining -= alt.length;
            continue;
          }
          result.push({ type: "text", text: alt.slice(0, remaining) });
          remaining -= alt.length;
        } else if (part.type === "text" && typeof part.text === "string") {
          const text = part.text.slice(0, remaining);
          if (text) result.push({ type: "text", text });
          remaining -= text.length;
        }
      }
      return result.length ? result : [{ type: "text", text: fallback }];
    }
    function timestamp(value) {
      if (value == null || value === "") return null;
      const numeric = Number(value), time = Number.isFinite(numeric) ? numeric * (numeric < 1e11 ? 1e3 : 1) : Date.parse(String(value));
      return Number.isFinite(time) && time >= 9466848e5 && time <= Date.now() + 6e4 ? time : null;
    }
    function message(input) {
      const value = record(input);
      if (!value || typeof value.id !== "string" || !value.id || value.id.length > 160 || typeof value.name !== "string" || typeof value.text !== "string") return null;
      const name = clean(value.name).slice(0, 80), parts = segments(value.segments, clean(value.text));
      const text = (clean(value.text) || parts.map((part) => part.type === "image" ? part.alt : part.text).join("")).slice(0, 1e3);
      if (!name || !text) return null;
      const color = (input2) => typeof input2 === "string" && /^(?:#[a-f\d]{3,8}|rgba?\([\d.,%\s]+\))$/i.test(input2) && input2.length <= 80 ? input2 : "";
      const svg = (input2) => {
        const value2 = record(input2);
        if (typeof value2.viewBox !== "string" || !/^[-\d.eE+,\s]+$/.test(value2.viewBox) || value2.viewBox.length > 80 || !Array.isArray(value2.shapes)) return null;
        const shapes = value2.shapes.slice(0, 8).flatMap((raw) => {
          const shape = record(raw);
          if (typeof shape.tag !== "string" || !["path", "circle", "rect", "ellipse", "line", "polygon", "polyline"].includes(shape.tag)) return [];
          const attrs = {};
          for (const [key, input3] of Object.entries(record(shape.attrs))) {
            if (typeof input3 !== "string" || input3.length > 2048) continue;
            if (key === "d" && /^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\s-]+$/.test(input3)) attrs[key] = input3;
            else if (["fill", "stroke"].includes(key) && (color(input3) || ["none", "currentColor"].includes(input3))) attrs[key] = input3;
            else if (["cx", "cy", "r", "x", "y", "width", "height", "rx", "ry", "x1", "x2", "y1", "y2", "points", "stroke-width"].includes(key) && /^[-\d.eE+,\s]+$/.test(input3) && input3.length <= 120) attrs[key] = input3;
          }
          return [{ tag: shape.tag, attrs }];
        });
        return shapes.length ? { viewBox: value2.viewBox, color: color(value2.color), shapes } : null;
      };
      const decorations = (input2) => (Array.isArray(input2) ? input2 : []).slice(0, 8).flatMap((raw) => {
        const badge = record(raw), src = imageUrl(badge.src), alt = clean(badge.alt).slice(0, 80), icon = svg(badge.svg);
        if (badge.src && !src) return [];
        return src || alt || icon ? [{ src, alt, svg: icon }] : [];
      });
      return { order: typeof value.order === "number" && Number.isSafeInteger(value.order) && value.order > 0 ? value.order : null, id: value.id, name, text, updateOnly: value.updateOnly === true, segments: parts, badges: decorations(value.badges), badgesAfter: decorations(value.badgesAfter), nameColor: color(value.nameColor), bodyColor: color(value.bodyColor), role: typeof value.role === "string" && ["streamer", "manager", "partner"].includes(value.role) ? value.role : "", time: typeof value.time === "number" && Number.isFinite(value.time) && Math.abs(value.time) <= 864e13 ? value.time : null };
    }
    function matches(item, filter) {
      return filter.enabled && !(filter.excludedNames || []).some((n) => nameKey(n) === nameKey(item.name)) && (item.role === "streamer" && filter.streamers || item.role === "manager" && filter.managers || item.role === "partner" && filter.partners || filter.names.some((n) => nameKey(n) === nameKey(item.name)));
    }
    function create() {
      let uid = null, items = [], clock = 0, clearOrder = 0;
      const lastExclusions = /* @__PURE__ */ new Map();
      const authors = /* @__PURE__ */ new Map();
      const byId = /* @__PURE__ */ new Map(), minimumOrders = /* @__PURE__ */ new Map(), channels = /* @__PURE__ */ new Set();
      const keyOf = (channel, id) => channel.length + ":" + channel + id;
      function countAuthor(item, delta) {
        const key = nameKey(item.name), current = authors.get(key), count = (current?.count || 0) + delta;
        if (count <= 0) authors.delete(key);
        else authors.set(key, { name: item.name, nameColor: item.nameColor || current?.nameColor || "", count });
      }
      function rebuildAuthors() {
        authors.clear();
        for (const item of items) countAuthor(item, 1);
      }
      function clear(reset = false) {
        if (reset) {
          clearOrder = 0;
          minimumOrders.clear();
          lastExclusions.clear();
        } else {
          clearOrder = Math.max(clock + 1, Date.now() * 1e3);
          for (const channel of minimumOrders.keys()) minimumOrders.set(channel, clearOrder);
        }
        items = [];
        byId.clear();
        authors.clear();
        channels.clear();
        clock = 0;
      }
      function clearChannel(channel) {
        const removed = items.filter((item) => item.channelUid === channel);
        if (!removed.length) {
          minimumOrders.set(channel, Math.max(clock + 1, Date.now() * 1e3));
          return;
        }
        items = items.filter((item) => item.channelUid !== channel);
        for (const item of removed) byId.delete(keyOf(channel, item.id));
        minimumOrders.set(channel, Math.max(clock + 1, Date.now() * 1e3));
        channels.delete(channel);
        rebuildAuthors();
      }
      return {
        reset(next) {
          uid = next;
          clear(true);
        },
        select(next) {
          uid = next;
          if (next && !minimumOrders.has(next)) minimumOrders.set(next, clearOrder);
        },
        get uid() {
          return uid;
        },
        get size() {
          return items.length;
        },
        sizeFor(channel) {
          return items.reduce((count, item) => count + (item.channelUid === channel ? 1 : 0), 0);
        },
        get authors() {
          return Array.from(authors.values(), (value) => ({ ...value }));
        },
        authorsFor(channel) {
          const result = /* @__PURE__ */ new Map();
          for (const item of items) if (item.channelUid === channel) {
            const key = nameKey(item.name), current = result.get(key);
            result.set(key, { name: item.name, nameColor: item.nameColor || current?.nameColor || "", count: (current?.count || 0) + 1 });
          }
          return Array.from(result.values());
        },
        get items() {
          return items;
        },
        itemsFor(channel) {
          return items.filter((item) => item.channelUid === channel);
        },
        get latest() {
          return items[items.length - 1] || null;
        },
        latestFor(channel) {
          for (let i = items.length - 1; i >= 0; i--) if (items[i].channelUid === channel) return items[i];
          return null;
        },
        get hasMultipleChannels() {
          return channels.size > 1;
        },
        clear(channel) {
          if (channel) clearChannel(channel);
          else clear(false);
        },
        applySettings(filter, channel = uid) {
          if (!channel) return;
          const key = JSON.stringify(filter.excludedNames), previous = lastExclusions.get(channel);
          if (key === previous) return;
          lastExclusions.set(channel, key);
          const removed = items.filter((item) => item.channelUid === channel && (filter.excludedNames || []).some((name) => nameKey(name) === nameKey(item.name)));
          if (!removed.length) return;
          const removedIds = new Set(removed.map((item) => keyOf(channel, item.id)));
          items = items.filter((item) => !removedIds.has(keyOf(item.channelUid || "", item.id)));
          for (const item of removed) byId.delete(keyOf(channel, item.id));
          if (!items.some((item) => item.channelUid === channel)) channels.delete(channel);
          rebuildAuthors();
        },
        add(channel, batch, filter, channelName = "") {
          if (!channel || channel !== uid || !filter.enabled || !Array.isArray(batch)) return false;
          const minimumOrder = minimumOrders.get(channel) ?? clearOrder;
          let changed = false;
          for (const raw of batch) {
            const parsed = message(raw);
            if (!parsed || !matches(parsed, filter)) continue;
            const key = keyOf(channel, parsed.id), existing = byId.get(key);
            if (!existing && parsed.updateOnly) continue;
            const order = existing?.order ?? parsed.order ?? clock + 1;
            if (!existing && parsed.order !== null && parsed.order < minimumOrder) continue;
            const item = { ...parsed, order, channelUid: channel, channelName: channelName || channel };
            if (existing) {
              if (JSON.stringify(existing) === JSON.stringify(item)) continue;
              const index = items.indexOf(existing);
              if (index >= 0) items[index] = item;
              if (nameKey(existing.name) !== nameKey(item.name)) {
                countAuthor(existing, -1);
                countAuthor(item, 1);
              } else {
                const summary = authors.get(nameKey(item.name));
                if (summary && item.nameColor) summary.nameColor = item.nameColor;
              }
            } else {
              clock = Math.max(clock, order);
              let low = 0, high = items.length;
              while (low < high) {
                const middle = low + high >>> 1;
                if ((items[middle].order ?? 0) <= order) low = middle + 1;
                else high = middle;
              }
              items.splice(low, 0, item);
              countAuthor(item, 1);
              channels.add(channel);
            }
            byId.set(key, item);
            changed = true;
          }
          return changed;
        }
      };
    }
    return { KEY, GLOBAL_KEY, CHANNEL_KEY, BATCH_SIZE, settings, message, matches, create, imageUrl, timestamp };
  })();
  globalThis.CZImportantChat = importantChat;
})();
