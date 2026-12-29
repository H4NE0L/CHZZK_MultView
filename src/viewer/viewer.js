"use strict";
(() => {
  // src/viewer/audio.js
  var audio = { create(context) {
    const { tileMap, syncVolumeUI, saveStateSoon, saveState } = context;
    function clamp01(value) {
      const n = Number(value);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
    }
    function mainUid() {
      if (context.state.selectedUid && context.state.channels.some((c) => c.uid === context.state.selectedUid)) return context.state.selectedUid;
      return context.state.channels[0]?.uid || null;
    }
    function effectiveVolume(channel) {
      return clamp01(channel.volume ?? 1) * clamp01(context.state.masterVolume ?? 1);
    }
    function isForcedMuted(channel) {
      return clamp01(context.state.masterVolume ?? 1) <= 0 || context.state.mainOnly === true && channel.uid !== mainUid();
    }
    function effectiveMuted(channel) {
      return channel.muted === true || clamp01(channel.volume ?? 1) <= 0 || isForcedMuted(channel);
    }
    function sendTileVolume(uid) {
      const channel = context.state.channels.find((c) => c.uid === uid);
      const iframe = tileMap.get(uid)?.querySelector("iframe");
      if (!channel || !iframe) return;
      try {
        CZMessages.postToPlayer(iframe, {
          source: "chzzk-multiview",
          type: "SET_VOLUME",
          volume: effectiveVolume(channel),
          muted: effectiveMuted(channel)
        });
      } catch (_) {
      }
    }
    function sendAllTileVolumes() {
      for (const uid of tileMap.keys()) sendTileVolume(uid);
    }
    function reconcile() {
      sendAllTileVolumes();
      if (context.state.channels.some((channel) => tileMap.has(channel.uid) && !effectiveMuted(channel))) context.ensureAudible?.();
    }
    function setTileVolume(uid, volume) {
      const channel = context.state.channels.find((c) => c.uid === uid);
      if (!channel) return;
      channel.volume = clamp01(volume);
      channel.muted = channel.volume <= 0;
      if (!effectiveMuted(channel)) context.ensureAudible?.();
      sendTileVolume(uid);
      syncVolumeUI();
      saveStateSoon();
    }
    function toggleTileMute(uid) {
      const channel = context.state.channels.find((c) => c.uid === uid);
      if (!channel) return;
      const silent = channel.muted === true || clamp01(channel.volume ?? 1) <= 0;
      if (silent) {
        channel.muted = false;
        if (clamp01(channel.volume ?? 1) <= 0) channel.volume = 0.5;
      } else {
        channel.muted = true;
      }
      if (!effectiveMuted(channel)) context.ensureAudible?.();
      sendTileVolume(uid);
      syncVolumeUI();
      saveStateSoon();
    }
    function setMasterVolume(value) {
      context.state.masterVolume = clamp01(value);
      if (context.state.channels.some((channel) => !effectiveMuted(channel))) context.ensureAudible?.();
      sendAllTileVolumes();
      syncVolumeUI();
      saveStateSoon();
    }
    function toggleMasterMute() {
      const current = clamp01(context.state.masterVolume ?? 1);
      if (current <= 0) {
        context.state.masterVolume = clamp01(context.state._previousMasterVolume ?? 1);
        if (context.state.masterVolume <= 0) context.state.masterVolume = 1;
      } else {
        context.state._previousMasterVolume = current;
        context.state.masterVolume = 0;
      }
      if (context.state.channels.some((channel) => !effectiveMuted(channel))) context.ensureAudible?.();
      sendAllTileVolumes();
      syncVolumeUI();
      saveStateSoon();
    }
    function makeMainAudible() {
      const main = context.state.channels.find((c) => c.uid === mainUid());
      if (!main) return;
      main.muted = false;
      if (clamp01(main.volume ?? 1) <= 0) main.volume = 0.5;
      if (!effectiveMuted(main)) context.ensureAudible?.();
    }
    function setMainOnly(on) {
      context.state.mainOnly = !!on;
      if (context.state.mainOnly) makeMainAudible();
      if (context.state.channels.some((channel) => !effectiveMuted(channel))) context.ensureAudible?.();
      sendAllTileVolumes();
      syncVolumeUI();
      saveState();
    }
    function receiveVideoState(message) {
      const channel = context.state.channels.find((c) => c.uid === message.uid);
      if (!channel || message.reason !== "player") return;
      if (isForcedMuted(channel)) {
        sendTileVolume(channel.uid);
        return;
      }
      const master = clamp01(context.state.masterVolume ?? 1);
      if (master > 0 && typeof message.volume === "number" && Number.isFinite(message.volume) && (message.operation !== "mute" || !message.muted && channel.volume <= 0)) channel.volume = clamp01(message.volume / master);
      if (typeof message.muted === "boolean") channel.muted = message.muted || channel.volume <= 0;
      if (Math.abs(message.volume - effectiveVolume(channel)) > 1e-5 || message.muted !== effectiveMuted(channel)) sendTileVolume(channel.uid);
      if (!effectiveMuted(channel)) context.ensureAudible?.();
      syncVolumeUI();
      saveStateSoon();
    }
    return { reconcile, clamp01, mainUid, effectiveVolume, isForcedMuted, effectiveMuted, sendTileVolume, sendAllTileVolumes, setTileVolume, toggleTileMute, setMasterVolume, toggleMasterMute, makeMainAudible, setMainOnly, receiveVideoState };
  } };

  // src/viewer/chat.js
  var chat = { create(context) {
    function releaseChat() {
      const frame = context.chatFrame;
      context.chatFrame = null;
      if (frame) {
        frame.onload = null;
        frame.dataset.playerReady = "false";
        frame.src = "about:blank";
        frame.remove();
      }
      context.chatPanel.querySelector(".chat-frame-wrap").replaceChildren();
      context.onUpdated?.();
    }
    function updateChat() {
      const requestedUid = context.state.chatUid || context.state.selectedUid;
      let selected = context.state.channels.find((c) => c.uid === requestedUid);
      if (!selected && context.state.selectedUid) {
        selected = context.state.channels.find((c) => c.uid === context.state.selectedUid);
        context.state.chatUid = selected?.uid || null;
      }
      const uid = selected?.uid || null;
      const targetSelect = context.chatPanel.querySelector("#chatTargetSelect");
      if (targetSelect) {
        const options = context.state.channels.map((channel2) => ({ uid: channel2.uid, label: channel2.name || channel2.title || channel2.uid }));
        targetSelect.replaceChildren(...options.map((option) => {
          const node = document.createElement("option");
          node.value = option.uid;
          node.textContent = option.label;
          return node;
        }));
        targetSelect.value = uid || "";
        targetSelect.disabled = options.length === 0;
      }
      if (context.state.chatOpen === false || !selected) {
        releaseChat();
        if (context.state.chatOpen === false) return;
        context.chatPanel.querySelector(".chat-frame-wrap").innerHTML = `
        <div id="chatEmpty" class="chat-empty">
          메인 방송을 선택하면<br>실제 CHZZK 채팅을 불러옵니다.
        </div>`;
        context.chatFrame = null;
        return;
      }
      const wrap = context.chatPanel.querySelector(".chat-frame-wrap");
      if (!context.chatFrame) {
        context.chatFrame = document.createElement("iframe");
        context.chatFrame.className = "chat-frame";
        context.chatFrame.allow = "autoplay";
        context.chatFrame.referrerPolicy = "strict-origin-when-cross-origin";
        wrap.innerHTML = "";
        wrap.appendChild(context.chatFrame);
        const frame = context.chatFrame;
        frame.onload = () => {
          if (context.chatFrame !== frame || !frame.isConnected || context.state.chatOpen === false) return;
          try {
            CZMessages.postToPlayer(frame, {
              source: "chzzk-multiview",
              type: "SET_CHAT_MODE",
              visible: true
            });
          } catch (_) {
          }
        };
      }
      const channel = selected;
      const timestampQuery = context.state.chatTimestamps === true ? "&cz_timestamps=1" : "";
      const target = channel?.type === "video" ? `${channel.url}${channel.url.includes("?") ? "&" : "?"}multiview=chat${timestampQuery}` : `https://chzzk.naver.com/live/${encodeURIComponent(channel?.sourceId || uid)}/chat?multiview=1${timestampQuery}`;
      if (context.chatFrame.dataset.uid !== uid) {
        console.info("[CZ-CHAT] 채팅 프레임 연결", { uid });
        context.chatFrame.dataset.uid = uid;
        context.chatFrame.dataset.playerReady = "false";
        context.chatFrame.src = target;
      }
      context.onUpdated?.();
    }
    return { updateChat };
  } };

  // src/viewer/live-tracker.js
  function createLiveTracker({ scope, tileMap, isRecording = () => false, notify = () => {
  } }) {
    const entries = /* @__PURE__ */ new Map();
    let sweeping = false;
    const alive = (entry) => !scope.isDisposed && entry.tile.isConnected && tileMap.get(entry.channel.uid) === entry.tile;
    async function check(entry, manual = false) {
      if (entry.busy || !alive(entry)) return;
      entry.busy = true;
      entry.button.disabled = true;
      try {
        const info = await CZChzzkApi.fetchLiveInfo(entry.channel.sourceId || entry.channel.uid, { throwOnError: true });
        if (!alive(entry)) return;
        if (info.online) {
          if (entry.online === false || manual) {
            if (isRecording(entry.channel.uid)) {
              entry.button.title = "녹화 종료 후 새로고침할 수 있습니다.";
              return;
            }
            const frame = entry.tile.querySelector("iframe");
            if (frame) {
              frame.dataset.playerReady = "false";
              frame.src = entry.channel.url;
            }
          }
          entry.button.hidden = true;
          entry.online = true;
        } else {
          entry.online = false;
          entry.button.hidden = false;
          entry.button.innerHTML = '<svg class="tile-refresh-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5.5 8a7 7 0 0 1 12-2L20 9M4 15l2.5 3a7 7 0 0 0 12-2"/></svg><span>새로고침</span>';
          entry.button.title = "30초마다 확인합니다. 클릭하면 즉시 재확인합니다.";
        }
      } catch (error) {
        if (alive(entry)) {
          entry.button.title = "방송 상태 확인 실패 · 클릭하여 다시 시도";
          if (manual) notify("방송 상태 확인 실패: " + error.message);
        }
      } finally {
        entry.busy = false;
        if (alive(entry)) entry.button.disabled = false;
      }
    }
    async function sweep() {
      if (sweeping || scope.isDisposed) return;
      sweeping = true;
      try {
        const queue = [...entries.values()];
        await Promise.all(Array.from({ length: Math.min(2, queue.length) }, async () => {
          while (queue.length && !scope.isDisposed) {
            const entry = queue.shift();
            if (!alive(entry)) {
              if (entries.get(entry.channel.uid) === entry) entries.delete(entry.channel.uid);
              continue;
            }
            await check(entry);
          }
        }));
      } finally {
        sweeping = false;
      }
    }
    scope.interval(sweep, 3e4);
    scope.add(() => entries.clear());
    return { watch(channel, tile) {
      if (channel.type === "video" || scope.isDisposed) return;
      const button = document.createElement("button");
      button.className = "tile-offline-refresh";
      button.type = "button";
      button.hidden = true;
      button.setAttribute("aria-label", "방송 상태 새로고침");
      tile.append(button);
      const entry = { channel, tile, button, online: null, busy: false };
      entries.set(channel.uid, entry);
      button.onclick = (event) => {
        event.stopPropagation();
        check(entry, true);
      };
      check(entry);
    } };
  }

  // src/viewer/players.js
  var players = { create(context) {
    const liveTracker = context.scope ? createLiveTracker({ scope: context.scope, tileMap: context.tileMap, isRecording: (uid) => context.mediaTools.isRecording?.(uid), notify: context.showNotice }) : null;
    const { tileMap, escapeHtml, displayChannelName, removeChannel, showNotice, applyLayout, updateChat, refreshChannelManager, saveState, applyTileLock, syncVolumeUI, clearSyncState, sendTileVolume, makeMainAudible } = context;
    function isChannelVisibleInLayout(uid) {
      const index = context.state.channels.findIndex((c) => c.uid === uid);
      if (index < 0) return false;
      const displayMax = context.state.layout === "main-sub" ? 4 : 9;
      return index < displayMax;
    }
    function clearDragState() {
      context.dragUid = null;
      context.dragTargetUid = null;
      for (const tile of tileMap.values()) {
        tile.classList.remove("dragging", "drop-target");
      }
    }
    function createTile(channel) {
      if (tileMap.has(channel.uid)) return;
      const tile = document.createElement("article");
      tile.className = "video-tile";
      tile.dataset.uid = channel.uid;
      tile.innerHTML = `
      <div class="tile-head" draggable="true">
        <span class="drag-handle" title="드래그해서 위치 변경">⠿</span>
        <span class="tile-streamer-name">${escapeHtml(displayChannelName(channel))}</span>
        <button class="main-btn" type="button" title="이 방송을 메인 방송으로 변경">메인으로 변경</button>
        <span class="tile-head-spacer"></span>
        <button class="tile-screenshot" type="button" title="스크린샷 · 단축키 S" aria-keyshortcuts="S" aria-label="스크린샷 (S)"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 3v14a1 1 0 0 0 1 1h14M3 6h14a1 1 0 0 1 1 1v14" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button class="tile-record" type="button" title="녹화 시작/종료 · 단축키 R" aria-keyshortcuts="R" aria-label="녹화 시작/종료 (R)"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor"/><circle cx="10" cy="10" r="5" fill="currentColor"/></svg></button>
        <button class="tile-address" title="방송 주소 복사">주소 복사</button>
        <button class="tile-btn remove-btn" title="삭제">✕</button>
      </div>
      <div class="tile-content">
        <iframe
          src="${escapeHtml(channel.url || `https://chzzk.naver.com/live/${encodeURIComponent(channel.uid)}`)}"
          allow="autoplay; fullscreen"
          loading="eager"
          scrolling="no"
          frameborder="0"
          referrerpolicy="strict-origin-when-cross-origin">
        </iframe>
      </div>
    `;
      const removeBtn = tile.querySelector(".remove-btn");
      const header = tile.querySelector(".tile-head");
      removeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeChannel(channel.uid);
      });
      tile.querySelector(".main-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        if (channel.uid === context.state.selectedUid) return;
        selectChannel(channel.uid);
      });
      tile.addEventListener("mouseenter", () => {
        tile.classList.add("tile-pointer-over");
        const iframe = tile.querySelector("iframe");
        try {
          CZMessages.postToPlayer(iframe, { source: "chzzk-multiview", type: "SET_NAV_VISIBLE", visible: true });
        } catch (_) {
        }
      });
      tile.addEventListener("mouseleave", () => {
        tile.classList.remove("tile-pointer-over");
        const iframe = tile.querySelector("iframe");
        try {
          CZMessages.postToPlayer(iframe, { source: "chzzk-multiview", type: "SET_NAV_VISIBLE", visible: false });
        } catch (_) {
        }
      });
      header.addEventListener("dragstart", (e) => {
        clearDragState();
        context.dragUid = channel.uid;
        tile.classList.add("dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", channel.uid);
        }
      });
      header.addEventListener("dragend", () => {
        clearDragState();
      });
      tile.querySelector(".tile-screenshot").onclick = () => context.mediaTools.screenshot(channel.uid);
      tile.querySelector(".tile-record").onclick = () => context.mediaTools.toggleRecording(channel.uid);
      const addressBtn = tile.querySelector(".tile-address");
      addressBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const url = channel.url || `https://chzzk.naver.com/live/${encodeURIComponent(channel.uid)}`;
        try {
          try {
            await navigator.clipboard.writeText(url);
          } catch (_) {
            const input = document.createElement("textarea");
            input.value = url;
            input.style.cssText = "position:fixed;left:-9999px;top:0";
            const previousFocus = document.activeElement;
            document.body.appendChild(input);
            try {
              input.select();
              if (!document.execCommand("copy")) throw new Error("주소 복사 실패");
            } finally {
              input.remove();
              previousFocus?.focus({ preventScroll: true });
            }
          }
          addressBtn.textContent = "주소 복사됨";
          showNotice("방송 주소 복사됨");
          setTimeout(() => {
            if (addressBtn.isConnected) addressBtn.textContent = "주소 복사";
          }, 900);
        } catch (_) {
          showNotice("방송 주소를 복사하지 못했습니다.");
        }
      });
      const tileFrame = tile.querySelector("iframe");
      tileFrame?.addEventListener("load", () => {
        clearSyncState(channel.uid);
        try {
          CZMessages.postToPlayer(tileFrame, {
            source: "chzzk-multiview",
            type: "PLAYER_OPTIONS",
            autoWide: context.state.autoWide !== false
          });
          CZMessages.postToPlayer(tileFrame, {
            source: "chzzk-multiview",
            type: "ENTER_THEATER"
          });
          CZMessages.postToPlayer(tileFrame, {
            source: "chzzk-multiview",
            type: "SET_CHAT_VISIBLE",
            visible: false
          });
        } catch (_) {
        }
        sendTileVolume(channel.uid);
      });
      tile.addEventListener("dragover", (e) => {
        if (!context.dragUid || context.dragUid === channel.uid) return;
        e.preventDefault();
        if (e.dataTransfer) {
          e.dataTransfer.dropEffect = "move";
        }
        if (context.dragTargetUid === channel.uid) return;
        if (context.dragTargetUid) {
          tileMap.get(context.dragTargetUid)?.classList.remove("drop-target");
        }
        context.dragTargetUid = channel.uid;
        tile.classList.add("drop-target");
      });
      tile.addEventListener("drop", (e) => {
        e.preventDefault();
        const fromUid = context.dragUid || e.dataTransfer?.getData("text/plain");
        const toUid = channel.uid;
        if (fromUid && fromUid !== toUid) {
          swapChannels(fromUid, toUid);
        }
        clearDragState();
      });
      tileMap.set(channel.uid, tile);
      context.mediaTools.attachTile(channel.uid, tile);
      context.videoGrid.appendChild(tile);
      liveTracker?.watch(channel, tile);
      updateTileMainUI(channel.uid);
      sendTileVolume(channel.uid);
      applyTileLock(tile, context.state.screenLocked === true);
    }
    function moveSelectedToFront() {
      const index = context.state.channels.findIndex((c) => c.uid === context.state.selectedUid);
      if (index > 0) {
        context.state.channels = [context.state.channels[index], ...context.state.channels.slice(0, index), ...context.state.channels.slice(index + 1)];
      }
    }
    function swapChannels(fromUid, toUid) {
      const fromIndex = context.state.channels.findIndex((c) => c.uid === fromUid);
      const toIndex = context.state.channels.findIndex((c) => c.uid === toUid);
      if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
      const proposed = context.state.channels.slice();
      [proposed[fromIndex], proposed[toIndex]] = [proposed[toIndex], proposed[fromIndex]];
      if (!context.mediaTools.canDisplay(proposed, context.state.layout)) return;
      [context.state.channels[fromIndex], context.state.channels[toIndex]] = [context.state.channels[toIndex], context.state.channels[fromIndex]];
      applyLayout();
      syncSelection();
      saveState();
    }
    function selectChannel(uid) {
      if (!context.state.channels.some((c) => c.uid === uid)) return;
      const proposed = context.state.layout === "main-sub" ? [...context.state.channels.filter((channel) => channel.uid === uid), ...context.state.channels.filter((channel) => channel.uid !== uid)] : context.state.channels;
      if (!context.mediaTools.canDisplay(proposed, context.state.layout)) return;
      context.state.selectedUid = uid;
      if (context.state.layout === "main-sub") moveSelectedToFront();
      if (context.state.mainOnly) makeMainAudible();
      syncSelection();
      applyLayout();
      updateChat();
      refreshChannelManager();
      saveState();
    }
    function updateTileMainUI(uid) {
      const tile = tileMap.get(uid);
      if (!tile) return;
      const selected = uid === context.state.selectedUid;
      tile.classList.toggle("selected", selected);
      tile.classList.toggle("tile-hover-controls", selected);
      const mainBtn = tile.querySelector(".main-btn");
      if (mainBtn) {
        mainBtn.textContent = selected ? "현재 메인" : "메인으로 변경";
        mainBtn.disabled = selected;
        mainBtn.classList.toggle("is-main", selected);
      }
    }
    function syncSelection({ audio: audio2 = true, chrome: chrome2 = true } = {}) {
      for (const channel of context.state.channels) {
        const tile = tileMap.get(channel.uid);
        if (!tile) continue;
        updateTileMainUI(channel.uid);
        if (audio2) sendTileVolume(channel.uid);
        if (!chrome2) continue;
        const iframe = tile.querySelector("iframe");
        try {
          CZMessages.postToPlayer(iframe, {
            source: "chzzk-multiview",
            type: "SET_NAV_VISIBLE",
            visible: false
          });
          CZMessages.postToPlayer(iframe, {
            source: "chzzk-multiview",
            type: "SET_CHAT_VISIBLE",
            visible: false
          });
        } catch (_) {
        }
      }
      syncVolumeUI();
    }
    return { isChannelVisibleInLayout, createTile, moveSelectedToFront, swapChannels, selectChannel, updateTileMainUI, syncSelection };
  } };

  // src/viewer/sync.js
  var sync = { create(context) {
    const { tileMap, showNotice, escapeHtml, displayChannelName } = context;
    const syncOffsets = /* @__PURE__ */ new Map();
    const syncDelays = /* @__PURE__ */ new Map();
    const syncPending = /* @__PURE__ */ new Map();
    const SYNC_STATE_STALE_MS = 5e3;
    let syncRequestSeq = 0;
    let syncSig = "";
    let syncFrame = 0;
    function formatSyncSeconds(ms) {
      if (!ms) return "0초";
      const seconds = Number((Math.abs(ms) / 1e3).toFixed(2));
      return `${ms < 0 ? "-" : "+"}${seconds}초`;
    }
    function syncState(channel) {
      if (channel.type === "video") return { supported: false, note: "다시보기는 싱크 조정을 지원하지 않습니다." };
      if (!tileMap.has(channel.uid)) return { supported: false, note: "화면에 표시 중인 방송이 아닙니다." };
      return { supported: true, note: "" };
    }
    function requestSync(uid, deltaSeconds, reset = false, latest = false) {
      const iframe = tileMap.get(uid)?.querySelector("iframe");
      if (!iframe?.contentWindow) return;
      const requestId = ++syncRequestSeq;
      syncPending.set(requestId, { uid, reset, latest });
      setTimeout(() => {
        if (syncPending.delete(requestId)) showNotice("싱크 조정 응답이 없습니다. 방송이 아직 로딩 중일 수 있습니다.");
      }, 2500);
      try {
        CZMessages.postToPlayer(iframe, {
          source: "chzzk-multiview",
          type: "SYNC_SEEK",
          requestId,
          delta: deltaSeconds,
          latest
        });
      } catch (_) {
        syncPending.delete(requestId);
      }
    }
    function externalSeek(uid, applied) {
      if (!Number.isFinite(applied)) return;
      syncOffsets.set(uid, (syncOffsets.get(uid) || 0) + applied * 1e3);
      scheduleSyncRender();
    }
    function adjustSync(uid, deltaSeconds) {
      if (deltaSeconds === "latest") {
        const channel = context.state.channels.find((c) => c.uid === uid);
        if (channel && syncState(channel).supported) requestSync(uid, 0, false, true);
        return;
      }
      if (!Number.isFinite(deltaSeconds) || deltaSeconds === 0) return;
      requestSync(uid, deltaSeconds, false);
    }
    function resetSync(uid) {
      const offset = syncOffsets.get(uid) || 0;
      if (!offset) return;
      requestSync(uid, -offset / 1e3, true);
    }
    function resetAllSync() {
      for (const [uid, offset] of [...syncOffsets]) {
        if (offset) resetSync(uid);
      }
    }
    function clearSyncState(uid) {
      syncOffsets.delete(uid);
      syncDelays.delete(uid);
      for (const [id, pending2] of syncPending) if (pending2.uid === uid) syncPending.delete(id);
      scheduleSyncRender();
    }
    function handleSyncResult(data) {
      const pending2 = syncPending.get(data.requestId);
      if (!pending2 || pending2.uid !== data.uid) return;
      syncPending.delete(data.requestId);
      if (data.ok !== true) {
        showNotice(data.reason === "not-seekable" ? "이 방송은 아직 싱크를 조정할 수 없습니다. 재생이 시작된 뒤 다시 시도하세요." : "싱크를 조정하지 못했습니다.");
        return;
      }
      const applied = Math.round((Number(data.applied) || 0) * 1e3);
      let next = (syncOffsets.get(data.uid) || 0) + applied;
      if (Math.abs(next) < 10) next = 0;
      if (next === 0) syncOffsets.delete(data.uid);
      else syncOffsets.set(data.uid, next);
      if (typeof data.delay === "number" && Number.isFinite(data.delay)) {
        syncDelays.set(data.uid, { delay: data.delay, canSeek: true, t: Date.now() });
      }
      if (data.clamped && !pending2.latest) {
        const forward = Number(data.requested) > 0;
        showNotice(applied === 0 ? forward ? "더 이상 앞으로 당길 수 없습니다. (라이브에 가장 가깝습니다)" : "더 이상 뒤로 돌릴 수 없습니다." : "한계에 도달하여 일부만 적용되었습니다.");
      }
      scheduleSyncRender();
    }
    function handleSyncState(data) {
      const num = typeof data.delay === "number" && Number.isFinite(data.delay) ? data.delay : null;
      syncDelays.set(data.uid, { delay: num, canSeek: data.canSeek === true, t: Date.now() });
      if (context.ui?.querySelector("#syncManager")?.open) scheduleSyncRender();
    }
    function scheduleSyncRender() {
      if (syncFrame || !context.ui) return;
      syncFrame = requestAnimationFrame(() => {
        syncFrame = 0;
        renderSyncUI();
      });
    }
    function renderSyncUI() {
      if (!context.ui) return;
      const adjusted = context.state.channels.filter((c) => syncOffsets.get(c.uid));
      const badge = context.ui.querySelector("#syncBadge");
      if (badge) {
        badge.hidden = adjusted.length === 0;
        badge.textContent = String(adjusted.length);
        badge.title = `싱크 조정된 방송 ${adjusted.length}개`;
      }
      const resetAll = context.ui.querySelector("#syncResetAll");
      if (resetAll) resetAll.disabled = adjusted.length === 0;
      const summary = context.ui.querySelector("#syncSummaryList");
      if (summary) {
        summary.innerHTML = adjusted.length ? adjusted.map((c) => `<span class="sync-chip"><b>${escapeHtml(displayChannelName(c))}</b>${formatSyncSeconds(syncOffsets.get(c.uid))}</span>`).join("") : '<span class="sync-summary-empty">싱크를 조정한 방송이 없습니다.</span>';
      }
      const panel = context.ui.querySelector("#syncManager");
      const list = context.ui.querySelector("#syncList");
      if (!panel?.open || !list) return;
      const sig = context.state.channels.map((c) => `${c.uid}\0${displayChannelName(c)}\0${c.uid === context.state.selectedUid ? 1 : 0}\0${syncState(c).supported ? 1 : 0}`).join("\n");
      if (sig !== syncSig) {
        syncSig = sig;
        list.innerHTML = context.state.channels.length ? context.state.channels.map((c) => {
          const info = syncState(c);
          const dis = info.supported ? "" : " disabled";
          return `
        <div class="sync-row${c.uid === context.state.selectedUid ? " is-main" : ""}" data-uid="${escapeHtml(c.uid)}">
          <div class="sync-row-top">
            <span class="sync-name">${escapeHtml(displayChannelName(c))}${c.uid === context.state.selectedUid ? ' <em class="channel-list-main">메인</em>' : ""}</span>
            <span class="sync-values"><span>싱크 <i data-k="offset">0초</i></span><span>지연 <i data-k="delay">-</i></span></span>
          </div>
          ${info.supported ? "" : `<div class="sync-note">${info.note}</div>`}
          <div class="sync-btns">
            <button type="button" data-step="-0.5" title="0.5초 뒤로 당기기"${dis}>-0.5</button>
            <button type="button" data-step="-0.1" title="0.1초 뒤로 당기기"${dis}>-0.1</button>
            <button type="button" data-step="0.1" title="0.1초 앞으로 밀기"${dis}>+0.1</button>
            <button type="button" data-step="0.5" title="0.5초 앞으로 밀기"${dis}>+0.5</button>
            <button type="button" data-latest title="재생 가능한 최신 지점으로 이동"${dis}>최신으로</button>
            <button type="button" data-reset title="이 방송의 싱크 조정을 초기화"${dis}>초기화</button>
          </div>
        </div>`;
        }).join("") : '<div class="volume-empty">방송을 추가하면 싱크를 조정할 수 있습니다.</div>';
      }
      list.querySelectorAll(".sync-row").forEach((row) => {
        const uid = row.dataset.uid;
        const offset = syncOffsets.get(uid) || 0;
        const stat = syncDelays.get(uid);
        const fresh = stat && Date.now() - stat.t <= SYNC_STATE_STALE_MS && Number.isFinite(stat.delay);
        const offsetEl = row.querySelector('[data-k="offset"]');
        const delayEl = row.querySelector('[data-k="delay"]');
        const offsetText = formatSyncSeconds(offset);
        const delayText = fresh ? `${stat.delay.toFixed(1)}초` : "-";
        if (offsetEl.textContent !== offsetText) offsetEl.textContent = offsetText;
        offsetEl.classList.toggle("is-adjusted", offset !== 0);
        if (delayEl.textContent !== delayText) delayEl.textContent = delayText;
        const resetBtn = row.querySelector("[data-reset]");
        if (resetBtn && !row.querySelector(".sync-note")) resetBtn.disabled = offset === 0;
      });
    }
    function clearAllSyncState() {
      syncOffsets.clear();
      syncDelays.clear();
      syncPending.clear();
      scheduleSyncRender();
    }
    return { externalSeek, adjustSync, resetSync, resetAllSync, clearSyncState, clearAllSyncState, handleSyncResult, handleSyncState, scheduleSyncRender, renderSyncUI };
  } };

  // src/shared/media/filename.ts
  var DEFAULT_SCREENSHOT_NAME = "{channel}_{title}_{YYYY}{MM}{DD}{HH}{mm}{ss}";
  var DEFAULT_RECORDING_NAME = "[{YY}.{MM}.{DD}]{channel}_{title}";
  var NAME_TOKENS = ["channel", "title", "uid", "date", "time", "YYYY", "YY", "MM", "DD", "HH", "mm", "ss"];
  function templateError(value) {
    if (typeof value !== "string" || !value.trim()) return "파일명 형식을 입력하세요.";
    if (value.length > 200) return "파일명 형식은 200자 이하로 입력하세요.";
    if (/[{}]/.test(value.replace(/\{([^{}]+)\}/g, (token, key) => NAME_TOKENS.includes(key) ? "" : token))) return "지원하는 치환 항목만 사용하세요.";
    if (/\.(png|mp4|webm)\s*$/i.test(value)) return "확장자는 자동으로 붙습니다. 형식에서 확장자를 빼주세요.";
    return "";
  }
  function normalizeTemplate(value, kind) {
    return templateError(value) ? kind === "recording" ? DEFAULT_RECORDING_NAME : DEFAULT_SCREENSHOT_NAME : value.trim();
  }
  function formatMediaName(template, kind, data) {
    const date = data.date || /* @__PURE__ */ new Date(), pad = (n) => String(n).padStart(2, "0");
    const values = { channel: Array.from(String(data.channel || data.uid || "방송")).slice(0, 70).join(""), title: Array.from(String(data.title || "방송")).slice(0, 70).join(""), uid: String(data.uid || ""), YYYY: String(date.getFullYear()), YY: pad(date.getFullYear() % 100), MM: pad(date.getMonth() + 1), DD: pad(date.getDate()), HH: pad(date.getHours()), mm: pad(date.getMinutes()), ss: pad(date.getSeconds()) };
    values.date = `${values.YYYY}-${values.MM}-${values.DD}`;
    values.time = `${values.HH}-${values.mm}-${values.ss}`;
    const expanded = normalizeTemplate(template, kind).replace(/\{([^{}]+)\}/g, (_, key) => values[key] || "");
    let name = "";
    for (const char of expanded.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, "_")) {
      if (name.length + char.length > 180) break;
      name += char;
    }
    name = name.replace(/[. ]+$/g, "").trim();
    if (!name || /^\.+$/.test(name)) name = "CHZZK";
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = "_" + name;
    return name;
  }

  // src/viewer/screenshot-crop.js
  var screenshotCrop = { attach(img, host, onChange = () => {
  }, initial = {}) {
    const box = document.createElement("div");
    box.className = "screenshot-crop";
    box.setAttribute("aria-label", "저장할 이미지 영역");
    for (const corner of ["nw", "n", "ne", "w", "e", "sw", "s", "se"]) {
      const handle = document.createElement("span");
      handle.className = "crop-handle " + corner;
      handle.dataset.corner = corner;
      box.appendChild(handle);
    }
    const size = document.createElement("span");
    size.className = "crop-size";
    box.appendChild(size);
    const grid = document.createElement("div");
    grid.className = "crop-grid";
    box.appendChild(grid);
    host.appendChild(box);
    let selection = { x: 0, y: 0, width: 1, height: 1, ...initial.selection }, drag = null, enabled = initial.enabled === true;
    box.hidden = !enabled;
    function render() {
      box.style.left = selection.x * 100 + "%";
      box.style.top = selection.y * 100 + "%";
      box.style.width = selection.width * 100 + "%";
      box.style.height = selection.height * 100 + "%";
      size.textContent = `${Math.round(selection.width * img.naturalWidth)} × ${Math.round(selection.height * img.naturalHeight)}`;
      onChange(selection);
    }
    const point = (event) => {
      const r = host.getBoundingClientRect();
      return { x: Math.max(0, Math.min(1, (event.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (event.clientY - r.top) / r.height)) };
    };
    host.onpointerdown = (event) => {
      if (!enabled || event.button !== 0) return;
      event.preventDefault();
      const p = point(event);
      drag = { start: p, original: { ...selection }, corner: event.target.dataset.corner, move: (event.target === box || event.target === size) && !(selection.width === 1 && selection.height === 1) };
      if (!drag.corner && !drag.move) {
        selection = { x: p.x, y: p.y, width: 0, height: 0 };
      }
      host.setPointerCapture(event.pointerId);
      render();
    };
    host.onpointermove = (event) => {
      if (!drag) return;
      const p = point(event), o = drag.original;
      if (drag.move) {
        selection = { ...o, x: Math.max(0, Math.min(1 - o.width, o.x + p.x - drag.start.x)), y: Math.max(0, Math.min(1 - o.height, o.y + p.y - drag.start.y)) };
      } else {
        if (drag.corner) {
          let left = o.x, right = o.x + o.width, top = o.y, bottom = o.y + o.height;
          if (drag.corner.includes("w")) left = p.x;
          if (drag.corner.includes("e")) right = p.x;
          if (drag.corner.includes("n")) top = p.y;
          if (drag.corner.includes("s")) bottom = p.y;
          selection = { x: Math.min(left, right), y: Math.min(top, bottom), width: Math.abs(right - left), height: Math.abs(bottom - top) };
        } else {
          const anchor = drag.start;
          selection = { x: Math.min(anchor.x, p.x), y: Math.min(anchor.y, p.y), width: Math.abs(p.x - anchor.x), height: Math.abs(p.y - anchor.y) };
        }
      }
      render();
    };
    const end = () => {
      drag = null;
      if (selection.width * img.naturalWidth < 1 || selection.height * img.naturalHeight < 1) {
        selection = { x: 0, y: 0, width: 1, height: 1 };
        render();
      }
    };
    host.onpointerup = end;
    host.onpointercancel = end;
    img.onload = render;
    render();
    return { getState() {
      return { selection: { ...selection }, enabled };
    }, isEnabled() {
      return enabled;
    }, reset() {
      selection = { x: 0, y: 0, width: 1, height: 1 };
      render();
    }, setEnabled(value) {
      enabled = value;
      box.hidden = !enabled;
      onChange(selection);
    }, async blob() {
      await img.decode();
      const area = enabled ? selection : { x: 0, y: 0, width: 1, height: 1 };
      const x = Math.min(img.naturalWidth - 1, Math.round(area.x * img.naturalWidth)), y = Math.min(img.naturalHeight - 1, Math.round(area.y * img.naturalHeight));
      const width = Math.max(1, Math.min(img.naturalWidth - x, Math.round(area.width * img.naturalWidth))), height = Math.max(1, Math.min(img.naturalHeight - y, Math.round(area.height * img.naturalHeight)));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      try {
        canvas.getContext("2d").drawImage(img, x, y, width, height, 0, 0, width, height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw Error("이미지를 저장할 수 없습니다.");
        return blob;
      } finally {
        canvas.width = canvas.height = 0;
      }
    } };
  } };

  // src/shared/runtime/scope.ts
  var ResourceScope = class {
    constructor(report = console.error) {
      this.report = report;
    }
    report;
    cleanups = /* @__PURE__ */ new Set();
    disposed = false;
    get isDisposed() {
      return this.disposed;
    }
    get size() {
      return this.cleanups.size;
    }
    add(cleanup) {
      let active = true;
      const release = () => {
        if (!active) return;
        active = false;
        this.cleanups.delete(release);
        try {
          cleanup();
        } catch (error) {
          this.report(error);
        }
      };
      if (this.disposed) release();
      else this.cleanups.add(release);
      return release;
    }
    listen(target, type, listener, options) {
      target.addEventListener(type, listener, options);
      return this.add(() => target.removeEventListener(type, listener, options));
    }
    observe(observer) {
      return this.add(() => observer.disconnect());
    }
    timeout(callback, milliseconds) {
      let release = () => {
      };
      const id = globalThis.setTimeout(() => {
        release();
        callback();
      }, milliseconds);
      release = this.add(() => globalThis.clearTimeout(id));
      return release;
    }
    interval(callback, milliseconds) {
      const id = globalThis.setInterval(callback, milliseconds);
      return this.add(() => globalThis.clearInterval(id));
    }
    frame(callback) {
      let release = () => {
      };
      const id = globalThis.requestAnimationFrame((time) => {
        release();
        callback(time);
      });
      release = this.add(() => globalThis.cancelAnimationFrame(id));
      return release;
    }
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      for (const release of [...this.cleanups].reverse()) release();
    }
  };

  // src/shared/media/limits.ts
  var MAX_SCREENSHOTS = 12;
  var MAX_PENDING_SCREENSHOTS = 2;
  var MAX_SCREENSHOT_BYTES = 128 * 1024 * 1024;
  var MAX_RECORDING_BYTES = 256 * 1024 * 1024;
  var MAX_TRANSFER_BYTES = MAX_RECORDING_BYTES + 16 * 1024 * 1024;
  var DOWNLOAD_URL_MS = 1e4;

  // src/shared/media/object-urls.ts
  var ObjectURLs = class {
    scope = new ResourceScope();
    urls = /* @__PURE__ */ new Map();
    get size() {
      return this.urls.size;
    }
    create(blob, lifetime) {
      if (this.scope.isDisposed) throw Error("이미 종료된 미디어 화면입니다.");
      const url = URL.createObjectURL(blob);
      let cancel = () => {
      };
      const release = this.scope.add(() => {
        cancel();
        URL.revokeObjectURL(url);
        this.urls.delete(url);
      });
      this.urls.set(url, release);
      if (lifetime !== void 0) cancel = this.scope.timeout(release, lifetime);
      return { url, release };
    }
    dispose() {
      this.scope.dispose();
    }
  };

  // src/viewer/screenshot-gallery.js
  var screenshotGallery = { create({ host, download, onClose }) {
    const scope = new ResourceScope();
    const urls = new ObjectURLs();
    scope.add(() => urls.dispose());
    const saving = /* @__PURE__ */ new WeakSet();
    const items = [];
    let index = -1, crop = null, url = null, drag = null, closed = false;
    const panel = document.createElement("section");
    panel.className = "media-dialog screenshot-dialog screenshot-gallery";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "스크린샷 목록");
    panel.innerHTML = '<header><strong>스크린샷 미리보기</strong><button class="gallery-close" type="button" aria-label="닫기">✕</button></header><div class="media-body"></div><footer class="media-footer"><div class="gallery-tools"><button class="gallery-crop-toggle" type="button" aria-pressed="false">자르기</button><button class="gallery-reset" type="button">영역 초기화</button><span class="screenshot-size"></span></div><div class="gallery-navigation"><button class="gallery-prev" type="button" aria-label="이전 이미지">‹</button><span class="gallery-index"></span><button class="gallery-next" type="button" aria-label="다음 이미지">›</button></div><div class="gallery-actions"><button class="media-copy" type="button">이미지 복사</button><button class="media-save" type="button">이미지 저장</button></div></footer><p class="gallery-status" role="status"></p>';
    host.appendChild(panel);
    const $ = (selector) => panel.querySelector(selector), body = $(".media-body"), status = $(".gallery-status");
    function update() {
      const item = items[index];
      if (!item) return;
      $(".media-save").disabled = saving.has(item);
      $(".gallery-index").textContent = `${index + 1} / ${items.length}`;
      $(".gallery-prev").disabled = index === 0;
      $(".gallery-next").disabled = index === items.length - 1;
      const enabled = crop?.isEnabled() === true;
      $(".gallery-crop-toggle").setAttribute("aria-pressed", String(enabled));
      $(".gallery-reset").disabled = !enabled;
      $(".media-copy").textContent = enabled ? "선택 영역 복사" : "이미지 복사";
      $(".media-save").textContent = enabled ? "선택 영역 저장" : "이미지 저장";
      const img = body.querySelector("img");
      $(".screenshot-size").textContent = img?.naturalWidth ? `${img.naturalWidth} × ${img.naturalHeight}px` : "";
      clamp();
    }
    function release() {
      body.querySelector("img")?.removeAttribute("src");
      url?.release();
      url = null;
    }
    function show(next) {
      if (next < 0 || next >= items.length || closed) return;
      if (index >= 0 && crop) items[index].cropState = crop.getState();
      release();
      index = next;
      crop = null;
      body.replaceChildren();
      status.textContent = "";
      const img = document.createElement("img");
      img.draggable = false;
      img.alt = `스크린샷 ${index + 1}`;
      const area = document.createElement("div");
      area.className = "screenshot-crop-host";
      area.appendChild(img);
      body.appendChild(area);
      crop = screenshotCrop.attach(img, area, update, items[index].cropState);
      url = urls.create(items[index].blob);
      img.src = url.url;
      update();
    }
    function close() {
      if (closed) return;
      closed = true;
      release();
      items.length = 0;
      crop = null;
      drag = null;
      panel.remove();
      scope.dispose();
      onClose();
    }
    function clamp() {
      const img = body.querySelector("img"), area = body.firstElementChild;
      if (img?.naturalWidth && area) {
        const style = getComputedStyle(body), paddingX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight), paddingY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
        const chromeHeight = $("header").offsetHeight + $("footer").offsetHeight + status.getBoundingClientRect().height;
        const statusStyle = getComputedStyle(status), statusMargin = parseFloat(statusStyle.marginTop) + parseFloat(statusStyle.marginBottom);
        const availableHeight = Math.max(1, parseFloat(getComputedStyle(panel).maxHeight) - chromeHeight - statusMargin - paddingY - 2);
        area.style.width = Math.max(1, Math.min(body.clientWidth - paddingX, availableHeight * img.naturalWidth / img.naturalHeight)) + "px";
      }
      const r = panel.getBoundingClientRect();
      panel.style.right = "auto";
      panel.style.left = `${Math.max(0, Math.min(r.left, innerWidth - r.width))}px`;
      panel.style.top = `${Math.max(0, Math.min(r.top, innerHeight - Math.min(r.height, innerHeight)))}px`;
    }
    const sizeObserver = new ResizeObserver(clamp);
    sizeObserver.observe(panel);
    scope.observe(sizeObserver);
    const header = $("header");
    header.onpointerdown = (event) => {
      if (event.button !== 0 || event.target.closest("button,input,label")) return;
      event.preventDefault();
      const r = panel.getBoundingClientRect();
      drag = { x: event.clientX, y: event.clientY, left: r.left, top: r.top };
      header.setPointerCapture(event.pointerId);
    };
    header.onpointermove = (event) => {
      if (!drag) return;
      panel.style.right = "auto";
      panel.style.left = drag.left + event.clientX - drag.x + "px";
      panel.style.top = drag.top + event.clientY - drag.y + "px";
      clamp();
    };
    header.onpointerup = header.onpointercancel = () => {
      drag = null;
    };
    scope.listen(window, "resize", clamp);
    scope.listen(window, "pagehide", (event) => {
      if (!event.persisted) close();
    });
    $(".gallery-close").onclick = close;
    $(".gallery-prev").onclick = () => show(index - 1);
    $(".gallery-next").onclick = () => show(index + 1);
    $(".gallery-crop-toggle").onclick = () => {
      crop.setEnabled(!crop.isEnabled());
      update();
    };
    $(".gallery-reset").onclick = () => crop.reset();
    $(".media-save").onclick = async () => {
      const item = items[index], controller = crop;
      if (!item || !controller || saving.has(item)) return;
      saving.add(item);
      update();
      try {
        const blob = await controller.blob();
        if (closed) return;
        await download(blob, item.name + ".png");
        if (closed) return;
        const current = items[index], position = items.indexOf(item);
        if (position < 0) return;
        if (current === item) {
          release();
          crop = null;
        }
        items.splice(position, 1);
        if (!items.length) {
          close();
          return;
        }
        if (current === item) {
          index = -1;
          show(Math.min(position, items.length - 1));
        } else {
          index = items.indexOf(current);
          update();
        }
        status.textContent = "이미지를 저장했습니다.";
      } catch (error) {
        if (!closed) status.textContent = error.message;
      } finally {
        saving.delete(item);
        if (!closed) update();
      }
    };
    $(".media-copy").onclick = async () => {
      try {
        const blob = await crop.blob();
        if (closed) return;
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        if (!closed) status.textContent = "이미지를 복사했습니다.";
      } catch (error) {
        if (!closed) status.textContent = "이미지 복사 실패: " + error.message;
      }
    };
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
      }
      if (["ArrowLeft", "ArrowRight"].includes(event.key) && !event.target.matches("input,select,textarea")) {
        event.preventDefault();
        event.stopPropagation();
        show(index + (event.key === "ArrowLeft" ? -1 : 1));
      }
    });
    return { get size() {
      return items.length;
    }, get bytes() {
      return items.reduce((bytes, item) => bytes + item.blob.size, 0);
    }, hasUnsaved: () => items.some((item) => !item.saved), add(item) {
      if (closed) throw Error("스크린샷 창이 닫혔습니다.");
      if (items.length >= MAX_SCREENSHOTS || items.reduce((bytes, item2) => bytes + item2.blob.size, 0) + item.blob.size > MAX_SCREENSHOT_BYTES) throw Error("스크린샷 보관 한도(12장·128MB)에 도달했습니다. 기존 이미지를 저장한 뒤 다시 촬영해주세요.");
      items.push(item);
      show(items.length - 1);
    }, close, containsEvent: (event) => event.composedPath().includes(panel) };
  } };

  // src/viewer/media-tools.js
  var mediaTools = { create(context) {
    const scope = new ResourceScope(), urls = new ObjectURLs(), transferAbort = new AbortController();
    scope.add(() => urls.dispose());
    scope.add(() => transferAbort.abort());
    const recordings = /* @__PURE__ */ new Map(), pending2 = /* @__PURE__ */ new Map(), positions = /* @__PURE__ */ new Map(), results = [];
    let openingResult = false, activeResult = null;
    let recordingProfile = "balanced", profileLoaded = false;
    let profileControl = null;
    function bindSettings() {
      profileControl = context.ui?.querySelector("#recordingProfile");
      if (!profileControl) return;
      profileControl.value = recordingProfile;
      profileControl.disabled = !profileLoaded;
      profileControl.onchange = () => {
        recordingProfile = profileControl.value === "original" ? "original" : "balanced";
        chrome.storage.local.set({ chzzkRecordingProfileV1: recordingProfile }).catch((error) => context.showNotice(error.message));
      };
    }
    chrome.storage.local.get("chzzkRecordingProfileV1").then((value) => {
      if (scope.isDisposed) return;
      recordingProfile = value.chzzkRecordingProfileV1 === "original" ? "original" : "balanced";
      profileLoaded = true;
      if (profileControl) {
        profileControl.value = recordingProfile;
        profileControl.disabled = false;
      }
    }).catch(() => {
      if (scope.isDisposed) return;
      profileLoaded = true;
      if (profileControl) profileControl.disabled = false;
    });
    let sequence = 0;
    const formats = [["video/webm;codecs=vp8,opus", "WebM"], ["video/webm;codecs=vp9,opus", "WebM"], ["video/mp4;codecs=avc1,mp4a.40.2", "MP4"], ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "MP4"]].filter(([mime]) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime));
    const uniqueFormats = formats.filter((f, i) => formats.findIndex((x) => x[1] === f[1]) === i);
    function frame(uid) {
      return context.tileMap.get(uid)?.querySelector("iframe");
    }
    function request(uid, type, extra = {}) {
      if (scope.isDisposed) throw Error("미디어 화면이 종료됐습니다.");
      const requestId = ++sequence;
      if (!CZMessages.postToPlayer(frame(uid), { source: "chzzk-multiview", type, requestId, ...extra })) throw Error("방송이 준비된 뒤 다시 시도하세요.");
      return requestId;
    }
    let gallery = null;
    function download(blob, name) {
      const lease = urls.create(blob, DOWNLOAD_URL_MS), a = document.createElement("a");
      a.href = lease.url;
      a.download = name;
      a.click();
    }
    async function fileName(uid, date = /* @__PURE__ */ new Date(), kind = "screenshot", controller = new AbortController()) {
      const channel = context.state.channels.find((c) => c.uid === uid);
      const template = normalizeTemplate(context.state[kind === "recording" ? "recordingNameFormat" : "screenshotNameFormat"], kind);
      let title = channel?.title || "방송";
      if (!template.includes("{title}")) return formatMediaName(template, kind, { channel: channel?.name, uid, title, date });
      const release = scope.add(() => controller.abort()), cancelTimeout = scope.timeout(() => controller.abort(), 15e3);
      try {
        const id = channel?.sourceId || uid;
        const path = channel?.type === "video" ? `service/v1/videos/${encodeURIComponent(id)}` : `service/v3.3/channels/${encodeURIComponent(id)}/live-detail`;
        const response = await fetch(`https://api.chzzk.naver.com/${path}`, { credentials: "include", signal: controller.signal });
        if (response.ok) {
          const data = await response.json();
          if (data.code === 200) title = data.content?.liveTitle || data.content?.videoTitle || title;
        }
      } catch (_) {
      } finally {
        cancelTimeout();
        release();
      }
      return formatMediaName(template, kind, { channel: channel?.name, uid, title, date });
    }
    async function screenshot(uid) {
      if (scope.isDisposed) return;
      if ([...pending2.values()].filter((entry) => entry.kind === "screenshot").length >= MAX_PENDING_SCREENSHOTS) {
        context.showNotice("스크린샷 처리 중입니다. 잠시 후 다시 촬영해주세요.");
        return;
      }
      const shots = [...pending2.values(), ...results.map((result) => result.entry), ...activeResult ? [activeResult.entry] : []].filter((entry) => entry.kind === "screenshot").length + (gallery?.size || 0);
      if (shots >= MAX_SCREENSHOTS) {
        context.showNotice("스크린샷은 최대 12장까지 보관합니다. 저장 후 다시 촬영해주세요.");
        return;
      }
      try {
        const id = request(uid, "MEDIA_SCREENSHOT"), controller = new AbortController(), entry = { uid, name: fileName(uid, void 0, void 0, controller), kind: "screenshot", controller };
        entry.cancel = scope.timeout(() => {
          if (pending2.delete(id)) context.showNotice("스크린샷 응답이 없습니다.");
        }, 2e4);
        pending2.set(id, entry);
      } catch (e) {
        context.showNotice(e.message);
      }
    }
    function recordingUids() {
      return /* @__PURE__ */ new Set([...recordings.keys(), ...[...pending2.values()].filter((entry) => entry.kind === "recording").map((entry) => entry.uid)]);
    }
    function toggleRecording(uid) {
      if (scope.isDisposed) return;
      try {
        if (recordings.has(uid)) {
          request(uid, "MEDIA_STOP");
          return;
        }
        if (recordingUids().has(uid)) {
          context.showNotice("녹화 결과를 처리 중입니다. 잠시 기다려주세요.");
          return;
        }
        const mime = uniqueFormats.find(([, label]) => label === "MP4")?.[0] || uniqueFormats[0]?.[0];
        if (!mime) throw Error("이 환경에서는 녹화를 지원하지 않습니다.");
        const id = request(uid, "MEDIA_RECORD", { mime, profile: recordingProfile }), controller = new AbortController();
        pending2.set(id, { uid, name: fileName(uid, /* @__PURE__ */ new Date(), "recording", controller), kind: "recording", controller });
        recordings.set(uid, { startedAt: Date.now() });
        updateRecord(uid);
      } catch (e) {
        context.showNotice(e.message);
      }
    }
    function updateRecord(uid) {
      const button = context.tileMap.get(uid)?.querySelector(".tile-record"), record = recordings.get(uid);
      if (!button) return;
      button.classList.toggle("recording", !!record);
      button.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor"/><circle cx="10" cy="10" r="5" fill="currentColor"/></svg>' + (record ? `<span>${Math.floor((Date.now() - record.startedAt) / 1e3)}초</span>` : "");
      button.title = (record ? "녹화 중지" : "녹화 시작") + " · 단축키 R";
    }
    async function showNext() {
      if (scope.isDisposed || openingResult || !results.length) return;
      openingResult = true;
      const next = results.shift();
      activeResult = next;
      try {
        next.entry.name = await next.entry.name;
        if (!scope.isDisposed) await preview(next.data, next.entry);
      } catch (error) {
        if (!scope.isDisposed) context.showNotice(error.message);
      } finally {
        next.data = null;
        activeResult = null;
        openingResult = false;
        if (results.length) queueMicrotask(showNext);
      }
    }
    async function preview(data, entry) {
      if (!(data.blob instanceof Blob) || !data.blob.size) {
        context.showNotice("저장할 영상/이미지가 없습니다.");
        return;
      }
      const name = await entry.name;
      if (scope.isDisposed) return;
      if (data.kind === "recording") {
        const id = crypto.randomUUID();
        await (globalThis.CZ_SITE_VIEWER ? CZSiteRecordings : CZRecordings).put({ id, name, blob: data.blob, duration: data.duration, warning: data.warning, createdAt: Date.now() }, { signal: transferAbort.signal });
        if (scope.isDisposed) {
          await (globalThis.CZ_SITE_VIEWER ? CZSiteRecordings : CZRecordings).remove?.(id).catch(() => {
          });
          return;
        }
        const url = chrome.runtime.getURL(`src/viewer/recording.html?id=${encodeURIComponent(id)}`);
        try {
          if (globalThis.CZ_SITE_VIEWER) {
            const result = await chrome.runtime.sendMessage({ type: "SITE_OPEN_RECORDING", id });
            if (!result?.ok) throw Error(result?.error || "결과 창 열기 실패");
          } else await chrome.windows.create({ url, type: "popup", width: 900, height: 780 });
        } catch (error) {
          context.showNotice("결과 창을 열지 못했습니다. 녹화 결과는 보관되어 있습니다.");
          throw error;
        }
        return;
      }
      if (scope.isDisposed) return;
      if (!gallery) gallery = screenshotGallery.create({ host: context.ui, download, onClose: () => {
        gallery = null;
      } });
      gallery.add({ blob: data.blob, name });
    }
    function attachTile(uid, tile) {
      const bar = document.createElement("div");
      bar.className = "media-transport";
      bar.innerHTML = '<input type="range" class="media-range" step="0.1" aria-label="방송 재생 위치" disabled><output class="media-seek-delta" hidden></output><span class="media-position" hidden>재생 위치 조회 중</span>';
      tile.appendChild(bar);
      const range = bar.querySelector("input"), hint = bar.querySelector(".media-seek-delta");
      let baseline = 0;
      const showDelta = () => {
        const delta = Number(range.value) - baseline;
        hint.textContent = `${delta >= 0 ? "+" : "−"}${Math.abs(delta).toFixed(1)}초`;
        hint.hidden = false;
        hint.style.left = `${Math.max(0, Math.min(100, (Number(range.value) - Number(range.min)) / (Number(range.max) - Number(range.min)) * 100))}%`;
      };
      const endDrag = () => {
        range.dataset.dragging = "false";
        hint.hidden = true;
      };
      range.onpointerdown = () => {
        baseline = positions.get(uid)?.time ?? Number(range.value);
        range.dataset.dragging = "true";
      };
      range.oninput = () => {
        if (range.dataset.dragging !== "true") baseline = positions.get(uid)?.time ?? Number(range.value);
        showDelta();
      };
      range.onchange = () => {
        endDrag();
        try {
          request(uid, "MEDIA_SEEK", { time: Number(range.value) });
        } catch (e) {
          context.showNotice(e.message);
        }
      };
      range.onpointerup = endDrag;
      range.onpointercancel = endDrag;
      range.onblur = endDrag;
    }
    function receive(data) {
      if (scope.isDisposed) return;
      if (data.type === "MEDIA_KEY") {
        if (data.action === "screenshot") screenshot(data.uid);
        else if (data.action === "record") toggleRecording(data.uid);
        else if (context.shortcutsEnabled !== false) {
          if (data.action === "shortcut") context.onShortcut?.(data.key);
          else if ([-3, 3].includes(data.delta)) context.adjustSync(data.uid, data.delta);
        }
        return;
      }
      if (data.type === "MEDIA_STATE") {
        if (data.recording) recordings.set(data.uid, { startedAt: data.startedAt });
        else recordings.delete(data.uid);
        updateRecord(data.uid);
        return;
      }
      if (data.type === "MEDIA_TIME") {
        if (data.canSeek === false) {
          const bar2 = context.tileMap.get(data.uid)?.querySelector(".media-transport");
          if (bar2) {
            bar2.querySelector("input").disabled = true;
            bar2.querySelector(".media-position").textContent = "탐색 가능한 구간 없음";
          }
          return;
        }
        if (![data.start, data.end, data.time].every(Number.isFinite) || data.end <= data.start) return;
        positions.set(data.uid, data);
        const bar = context.tileMap.get(data.uid)?.querySelector(".media-transport");
        if (!bar) return;
        const range = bar.querySelector("input");
        range.disabled = false;
        range.min = data.start;
        range.max = data.end;
        if (range.dataset.dragging !== "true") range.value = data.time;
        bar.querySelector(".media-position").textContent = `${Math.floor(data.time - data.start)} / ${Math.floor(data.end - data.start)}초`;
        return;
      }
      if (data.type === "MEDIA_RESULT") {
        if (data.kind === "seek") {
          if (data.ok) context.externalSeek(data.uid, data.applied);
          else context.showNotice("재생 위치를 이동할 수 없습니다.");
          return;
        }
        const entry = pending2.get(data.requestId);
        if (!entry || entry.uid !== data.uid) return;
        pending2.delete(data.requestId);
        entry.cancel?.();
        if (data.error) {
          entry.controller?.abort();
          if (entry.kind === "recording") {
            recordings.delete(data.uid);
            updateRecord(data.uid);
          }
          context.showNotice(data.error);
          return;
        }
        if (data.kind !== entry.kind || !(data.blob instanceof Blob) || !data.blob.size) {
          entry.controller?.abort();
          if (entry.kind === "recording") {
            recordings.delete(data.uid);
            updateRecord(data.uid);
          }
          context.showNotice("저장할 영상/이미지가 없습니다.");
          return;
        }
        if (entry.kind === "screenshot") {
          const queued = (gallery?.bytes || 0) + results.filter((result) => result.entry.kind === "screenshot").reduce((bytes, result) => bytes + (result.data.blob?.size || 0), 0) + (activeResult?.entry.kind === "screenshot" ? activeResult.data?.blob?.size || 0 : 0);
          if (queued + (data.blob?.size || 0) > MAX_SCREENSHOT_BYTES) {
            entry.controller?.abort();
            context.showNotice("스크린샷 보관 한도 128MB에 도달했습니다. 기존 이미지를 저장한 뒤 다시 촬영해주세요.");
            return;
          }
        }
        results.push({ data, entry });
        showNext();
      }
    }
    scope.listen(window, "keydown", (event) => {
      const key = CZMessages.mediaShortcut(event);
      if (!key || CZMessages.isShortcutInput(event, key)) return;
      if (gallery?.containsEvent(event) && key.startsWith("Arrow")) return;
      if (!["s", "r"].includes(key) && context.shortcutsEnabled === false) return;
      if (["s", "r", "ArrowLeft", "ArrowRight"].includes(key) && !context.state.selectedUid) return;
      event.preventDefault();
      if (key === "s") screenshot(context.state.selectedUid);
      else if (key === "r") toggleRecording(context.state.selectedUid);
      else if (["ArrowLeft", "ArrowRight"].includes(key)) context.adjustSync(context.state.selectedUid, key === "ArrowLeft" ? -3 : 3);
      else context.onShortcut?.(key);
    }, { capture: true });
    scope.listen(window, "beforeunload", (event) => {
      if (recordings.size || pending2.size || results.length || activeResult || gallery?.hasUnsaved()) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
    scope.interval(() => recordings.forEach((_, uid) => updateRecord(uid)), 1e3);
    function detach(uid) {
      positions.delete(uid);
      recordings.delete(uid);
      for (const [id, entry] of pending2) if (entry.uid === uid) {
        entry.cancel?.();
        entry.controller?.abort();
        pending2.delete(id);
      }
    }
    function dispose() {
      if (scope.isDisposed) return;
      scope.dispose();
      gallery?.close();
      gallery = null;
      pending2.clear();
      recordings.clear();
      positions.clear();
      results.length = 0;
      if (profileControl) profileControl.onchange = null;
      profileControl = null;
    }
    scope.listen(window, "pagehide", (event) => {
      if (!event.persisted) dispose();
    });
    return { dispose, detach, canDisplay(channels, layout) {
      const visible = new Set(channels.slice(0, layout === "main-sub" ? 4 : 9).map((channel) => channel.uid));
      if ([...recordingUids()].some((uid) => !visible.has(uid))) {
        context.showNotice("녹화 중인 방송이 화면에서 제거되지 않도록 녹화를 종료한 뒤 배치를 변경해주세요.");
        return false;
      }
      return true;
    }, bindSettings, screenshot, toggleRecording, attachTile, receive, hasRecordings: () => recordingUids().size > 0, isRecording: (uid) => recordingUids().has(uid) };
  } };

  // src/viewer/player-lifecycle.js
  var registry = globalThis.__CZPlayerLifecycleV1 ||= { sequence: 0, pending: /* @__PURE__ */ new WeakMap(), history: [] };
  var { pending, history: history2 } = registry;
  var number = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
  function summarize(details) {
    if (!details || typeof details !== "object") return null;
    const before = details.before, actual = before?.actual, desired = before?.desired;
    return { releaseMode: details.releaseMode === "frame-detach" ? "frame-detach" : null, before: before ? { revision: typeof before.revision === "string" ? before.revision.slice(0, 64) : null, earlyCapture: before.earlyCapture === true, desired: desired ? { volume: number(desired.volume), muted: desired.muted === true } : null, actual: actual ? { volume: number(actual.volume), muted: actual.muted === true, paused: actual.paused === true, ended: actual.ended === true, readyState: number(actual.readyState), errorCode: number(actual.errorCode) } : null, counts: Object.fromEntries(["commands", "corrections", "reports", "nativeChanges"].map((key) => [key, number(before.counts?.[key])])) } : null, audio: details.audio ? { observed: number(details.audio.observed), states: Array.isArray(details.audio.states) ? details.audio.states.slice(0, 16).map((context) => ({ id: number(context?.id), state: typeof context?.state === "string" ? context.state.slice(0, 24) : null, currentTime: number(context?.currentTime) })) : [] } : null, error: typeof details.error === "string" ? details.error.slice(0, 300) : null };
  }
  var recentPlayerTeardowns = () => history2.map((entry) => ({ ...entry }));
  function releasePlayer(frame, scope, uid) {
    if (!frame) return Promise.resolve();
    if (pending.has(frame)) return pending.get(frame);
    const requestId = ++registry.sequence, started = Date.now();
    let finish;
    const promise = new Promise((resolve) => {
      let completed = false, cancelTimer = () => {
      }, cancelListener = () => {
      }, cancelScope = () => {
      };
      finish = (status, details = null) => {
        if (completed) return;
        completed = true;
        cancelTimer();
        cancelListener();
        cancelScope();
        frame.dataset.playerReady = "false";
        frame.remove();
        pending.delete(frame);
        history2.push({ uid, status, elapsedMs: Date.now() - started, details });
        if (history2.length > 8) history2.shift();
        resolve();
      };
      cancelListener = scope.listen(window, "message", (event) => {
        const data = event.data;
        if (event.origin !== "https://chzzk.naver.com" || event.source !== frame.contentWindow || data?.source !== "chzzk-multiview" || data.type !== "PLAYER_DISPOSED" || data.requestId !== requestId || data.uid !== uid) return;
        finish("acknowledged", summarize(data.details));
      });
      cancelTimer = scope.timeout(() => finish("timeout"), 750);
      cancelScope = scope.add(() => finish("viewer-disposed"));
      if (completed) return;
      try {
        if (!CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "PLAYER_DISPOSE", requestId })) finish("not-ready");
      } catch (_) {
        finish("unavailable");
      }
    });
    pending.set(frame, promise);
    promise.then(() => pending.delete(frame));
    return promise;
  }

  // src/viewer/power-diagnostics.js
  var powerDiagnostics = { create(context) {
    let dialog = null, sequence = 0, requestId = null;
    const results = /* @__PURE__ */ new Map();
    let timeout = null, tabAudio = null;
    function render() {
      if (!dialog) return;
      const rows = dialog.querySelector(".power-diagnostic-rows");
      rows.replaceChildren();
      for (const [uid, value] of results) {
        const row = document.createElement("p"), name = context.state.channels.find((channel) => channel.uid === uid)?.name || uid;
        row.textContent = name + " — " + (value.pending ? "조회 중" : value.error ? "확인 실패" : value.video && !value.video.paused && value.video.readyState >= 2 ? "재생 중 · 점검 수집됨" : "재생 상태 확인 필요");
        rows.append(row);
      }
    }
    function open() {
      if (!dialog) {
        dialog = document.createElement("dialog");
        dialog.className = "ic-dialog power-diagnostics";
        dialog.innerHTML = '<header><strong>통나무 파워 점검</strong><button class="power-diagnostic-close" type="button" aria-label="통나무 파워 점검 닫기">✕</button></header><p class="power-diagnostic-help">설정의 통나무 수집 보조는 원본 보너스 버튼의 수령을 시도합니다. 실제 적립 성공을 보장하지 않습니다. 여기서는 각 타일의 상태와 최근 요청 경로를 읽기 전용으로 확인합니다.</p><div class="power-diagnostic-rows"></div><p class="power-diagnostic-status" role="status"></p><button class="power-diagnostic-copy" type="button">점검 정보 복사</button>';
        context.ui.append(dialog);
        dialog.addEventListener("close", () => {
          clearTimeout(timeout);
          requestId = null;
          results.clear();
          dialog.querySelector(".power-diagnostic-rows").replaceChildren();
        });
        dialog.querySelector(".power-diagnostic-close").onclick = () => dialog.close();
        dialog.querySelector(".power-diagnostic-copy").onclick = async () => {
          try {
            await navigator.clipboard.writeText(JSON.stringify({ version: chrome.runtime.getManifest?.().version || "확인 불가", playerTeardowns: recentPlayerTeardowns(), browser: { userAgent: navigator.userAgent, vendor: navigator.vendor }, tabAudio, viewerAudio: { masterVolume: context.state.masterVolume, mainOnly: context.state.mainOnly, selectedUid: context.state.selectedUid, channels: context.state.channels.map((channel) => ({ uid: channel.uid, volume: channel.volume, muted: channel.muted })) }, channels: [...results].map(([uid, value]) => ({ uid, ...value })) }, null, 2));
            dialog.querySelector(".power-diagnostic-status").textContent = "쿠키·헤더·쿼리값 없이 점검 정보를 복사했습니다.";
          } catch (_) {
            dialog.querySelector(".power-diagnostic-status").textContent = "점검 정보 복사에 실패했습니다.";
          }
        };
      }
      tabAudio = null;
      Promise.resolve(chrome.tabs?.getCurrent?.()).then((tab) => {
        tabAudio = tab ? { muted: tab.mutedInfo?.muted === true, reason: tab.mutedInfo?.reason || null, audible: typeof tab.audible === "boolean" ? tab.audible : null } : null;
      }).catch(() => {
      });
      if (!dialog.open) dialog.showModal();
      clearTimeout(timeout);
      results.clear();
      requestId = ++sequence;
      for (const channel of context.state.channels) {
        if (channel.type === "video") continue;
        const frame = context.tileMap.get(channel.uid)?.querySelector("iframe");
        if (!frame) continue;
        results.set(channel.uid, { pending: true });
        if (!CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "POWER_DIAGNOSTICS", requestId })) results.set(channel.uid, { error: "프레임이 준비되지 않았습니다." });
      }
      render();
      timeout = setTimeout(() => {
        for (const [uid, value] of results) if (value.pending) results.set(uid, { error: "응답 시간 초과" });
        render();
      }, 8e3);
    }
    window.addEventListener("pagehide", () => clearTimeout(timeout), { once: true });
    return { open, receive(data) {
      if (data.requestId !== requestId || !results.has(data.uid)) return;
      results.set(data.uid, data.error ? { error: data.error } : data.diagnostics || { error: "점검 응답 없음" });
      render();
    } };
  } };

  // src/viewer/chat-colors.ts
  function readableChatColor(input, fallback = "#c7ddff") {
    let rgb = null, alpha = 1;
    if (/^#[a-f\d]{3,8}$/i.test(input)) {
      const hex = input.slice(1);
      if (hex.length === 4) alpha = parseInt(hex[3] + hex[3], 16) / 255;
      else if (hex.length === 8) alpha = parseInt(hex.slice(6), 16) / 255;
      if (hex.length === 3 || hex.length === 4) rgb = [...hex.slice(0, 3)].map((value) => parseInt(value + value, 16));
      else if (hex.length === 6 || hex.length === 8) rgb = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16));
    } else if (/^rgba?\(/i.test(input)) {
      const values = input.match(/[\d.]+%?/g);
      if (values && values.length >= 3) rgb = values.slice(0, 3).map((value) => value.endsWith("%") ? parseFloat(value) * 2.55 : Number(value));
      if (values?.[3]) alpha = values[3].endsWith("%") ? parseFloat(values[3]) / 100 : Number(values[3]);
      if (alpha <= 0) return fallback;
    }
    if (!rgb || rgb.some((value) => !Number.isFinite(value)) || !Number.isFinite(alpha)) return fallback;
    alpha = Math.max(0, Math.min(1, alpha));
    rgb = rgb.map((value, index) => Math.max(0, Math.min(255, value)) * alpha + [27, 29, 32][index] * (1 - alpha));
    const luminance = (values) => values.map((value) => {
      const n = value / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
    const background = luminance([27, 29, 32]), contrast = (values) => (Math.max(luminance(values), background) + 0.05) / (Math.min(luminance(values), background) + 0.05);
    if (contrast(rgb) >= 4.5) return alpha === 1 ? input : `rgb(${rgb.map(Math.round).join(", ")})`;
    let low = 0, high = 1;
    for (let i = 0; i < 12; i++) {
      const fraction = (low + high) / 2, candidate = rgb.map((value) => value + (255 - value) * fraction);
      if (contrast(candidate) >= 4.5) high = fraction;
      else low = fraction;
    }
    return `rgb(${rgb.map((value) => Math.ceil(value + (255 - value) * high)).join(", ")})`;
  }

  // src/viewer/chat-renderer.ts
  function create(list) {
    const PAGE = 300;
    let latest = [], hiddenBadges = false, multipleChannels = false, follow = true, end = 0, anchor = null;
    const keyOf = (item) => {
      const channel = String(item.channelUid || "");
      return channel.length + ":" + channel + item.id;
    };
    const pager = document.createElement("div");
    pager.className = "ic-pagination";
    const older = document.createElement("button"), newer = document.createElement("button"), newest = document.createElement("button"), status = document.createElement("span");
    older.textContent = "이전";
    newer.textContent = "다음";
    newest.textContent = "최신";
    for (const button of [older, newer, newest]) button.type = "button";
    pager.append(older, status, newer, newest);
    older.onclick = () => {
      follow = false;
      end = Math.max(1, end - PAGE);
      anchor = null;
      render(latest, hiddenBadges, multipleChannels);
      list.scrollTop = 0;
    };
    newer.onclick = () => {
      end = Math.min(latest.length, end + PAGE);
      follow = end === latest.length;
      anchor = null;
      render(latest, hiddenBadges, multipleChannels);
      list.scrollTop = 0;
    };
    newest.onclick = () => {
      follow = true;
      anchor = null;
      render(latest, hiddenBadges, multipleChannels);
      list.scrollTop = list.scrollHeight;
    };
    const rendered = /* @__PURE__ */ new Map();
    function image(src, alt, className) {
      const img = document.createElement("img");
      img.src = src;
      img.alt = alt;
      img.title = alt;
      img.className = className;
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.draggable = false;
      img.onerror = () => {
        const label = document.createElement("span");
        label.textContent = alt;
        img.replaceWith(label);
      };
      return img;
    }
    function render(items, hideBadges = false, hasMultipleChannels = multipleChannels) {
      latest = items;
      hiddenBadges = hideBadges;
      multipleChannels = hasMultipleChannels;
      const scrollTop = list.scrollTop, atBottom = list.scrollHeight - scrollTop - list.clientHeight < 16;
      if (!items.length) {
        follow = true;
        end = 0;
        anchor = null;
      }
      if (follow) end = items.length;
      else if (anchor) {
        const index = items.findIndex((item) => keyOf(item) === anchor);
        if (index >= 0) end = index + 1;
      }
      end = Math.min(items.length, Math.max(0, end));
      const start = Math.max(0, end - PAGE), page = items.slice(start, end);
      anchor = page.length ? keyOf(page[page.length - 1]) : null;
      if (items.length > PAGE) {
        if (!pager.isConnected) list.prepend(pager);
        older.disabled = start === 0;
        newer.disabled = end === items.length;
        status.textContent = `${start + 1}–${end} / ${items.length}`;
      } else pager.remove();
      const offset = pager.isConnected ? 1 : 0;
      const ids = new Set(page.map(keyOf));
      for (const [id, entry] of rendered) if (!ids.has(id)) {
        entry.node.remove();
        rendered.delete(id);
      }
      list.querySelector(".ic-empty")?.remove();
      page.forEach((item, index) => {
        const key = keyOf(item), signature = JSON.stringify([item, hideBadges, multipleChannels]);
        let entry = rendered.get(key);
        if (!entry || entry.signature !== signature) {
          const row = document.createElement("div");
          row.className = "ic-message";
          row.dataset.role = item.role;
          const time = document.createElement("time");
          if (item.time !== null && Number.isFinite(item.time)) {
            time.dateTime = new Date(item.time).toISOString();
            time.textContent = new Date(item.time).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
          } else {
            time.hidden = true;
            time.title = "원본 작성 시각 확인 불가";
          }
          const author = document.createElement("strong");
          author.className = "ic-author";
          author.textContent = item.name;
          if (item.nameColor) author.style.color = readableChatColor(item.nameColor);
          const text = document.createElement("span");
          text.className = "ic-message-text";
          if (item.bodyColor) text.style.color = readableChatColor(item.bodyColor, "#e4e9ef");
          for (const part of item.segments) text.appendChild(part.type === "image" ? image(part.src, part.alt, "ic-emote") : document.createTextNode(part.text));
          const badge = (value) => {
            if (value.src) return image(value.src, value.alt, "ic-badge");
            if (value.svg) {
              const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
              icon.classList.add("ic-badge");
              icon.setAttribute("viewBox", value.svg.viewBox);
              icon.setAttribute("role", "img");
              icon.setAttribute("aria-label", value.alt);
              icon.style.color = value.svg.color;
              for (const shape of value.svg.shapes) {
                const child = document.createElementNS("http://www.w3.org/2000/svg", shape.tag);
                for (const [key2, input] of Object.entries(shape.attrs)) child.setAttribute(key2, input);
                icon.appendChild(child);
              }
              return icon;
            }
            const label = document.createElement("span");
            label.className = "ic-badge-label";
            label.textContent = value.alt;
            return label;
          };
          const source = document.createElement("span");
          source.className = "ic-channel";
          source.textContent = item.channelName || item.channelUid || "";
          source.title = "수집한 방송";
          source.style.cssText = "display:inline-block;margin-right:6px;color:#8995a3;font-size:10px;font-weight:500;white-space:nowrap";
          if (multipleChannels) row.appendChild(source);
          row.append(time, ...hideBadges ? [] : item.badges.map(badge), author, ...hideBadges ? [] : item.badgesAfter.map(badge), document.createTextNode(" "), text);
          entry?.node.replaceWith(row);
          entry = { node: row, signature };
          rendered.set(key, entry);
        }
        if (list.children[index + offset] !== entry.node) list.insertBefore(entry.node, list.children[index + offset] || null);
      });
      list.scrollTop = atBottom ? list.scrollHeight : scrollTop;
    }
    function clear() {
      latest = [];
      follow = true;
      end = 0;
      anchor = null;
      pager.remove();
      for (const entry of rendered.values()) entry.node.remove();
      rendered.clear();
    }
    return { render, clear };
  }

  // src/viewer/important-chat.js
  var importantChatPanel = { create({ chatPanel, enabledControl, getFrame, getState, notify }) {
    const scope = new ResourceScope(), model = CZImportantChat.create(), configured = /* @__PURE__ */ new WeakMap(), presented = /* @__PURE__ */ new WeakMap();
    const owners = /* @__PURE__ */ new Map(), statsByChannel = /* @__PURE__ */ new Map(), receivedByChannel = /* @__PURE__ */ new Map(), unreadByChannel = /* @__PURE__ */ new Map(), latestByChannel = /* @__PURE__ */ new Map();
    let globalSettings = { enabled: true, streamers: true, managers: true, partners: true }, channelSettings = {}, filter = CZImportantChat.settings(), ready = false, globalSince = Date.now();
    const channelSince = /* @__PURE__ */ new Map();
    const sinceFor = (uid) => Math.max(globalSince, channelSince.get(uid) || 0);
    const HEIGHT_KEY = "chzzkImportantChatHeightV1", GLOBAL_KEY = CZImportantChat.GLOBAL_KEY, CHANNEL_KEY = CZImportantChat.CHANNEL_KEY;
    let desiredHeight = 200, drag = null, expanded = false;
    const panel = document.createElement("section");
    panel.className = "important-chat-panel";
    panel.setAttribute("aria-label", "주요 채팅");
    panel.dataset.collapsed = "true";
    panel.innerHTML = `<header class="ic-heading"><span class="ic-summary" role="button" tabindex="0" aria-label="주요 채팅 모아보기 펼치기" aria-controls="cz-collected-chat-body" aria-keyshortcuts="Enter Space" aria-expanded="false"></span></header><div id="cz-collected-chat-body" class="ic-body"><div class="ic-list" tabindex="0" role="region" aria-label="수집된 채팅 목록"></div></div><div class="ic-resizer" role="separator" aria-label="주요 채팅 영역 높이" aria-orientation="horizontal" aria-keyshortcuts="ArrowUp ArrowDown Home End" tabindex="0"></div><dialog class="ic-dialog" aria-labelledby="icSettingsTitle"><header><strong id="icSettingsTitle">채팅 설정</strong><button class="ic-settings-close" type="button" aria-label="채팅 설정 닫기">✕</button></header><div class="ic-settings"><div class="ic-settings-tabs" role="tablist" aria-label="채팅 설정 대상"><button type="button" class="ic-tab" id="icNativeTab" role="tab" data-tab="native" aria-controls="icNativeSettings" aria-selected="false">기본 채팅</button><button type="button" class="ic-tab" id="icCollectedTab" role="tab" data-tab="collected" aria-controls="icCollectedSettings" aria-selected="true">모아보기</button></div><section id="icNativeSettings" class="ic-native-settings" role="tabpanel" aria-labelledby="icNativeTab" hidden><p>배지 표시는 현재 채널에만 적용합니다. 타임스탬프는 기본 채팅과 모아보기에 함께 적용합니다.</p><div class="ic-native-options"></div><div class="settings-feature"><label class="settings-option"><span>채팅 타임스탬프 <span class="settings-experimental">(실험)</span></span><span class="settings-switch"><input id="chatTimestampsEnabled" type="checkbox" role="switch" aria-label="채팅 타임스탬프" aria-describedby="chatTimestampsDescription"><span class="settings-switch-track" aria-hidden="true"></span></span></label><p id="chatTimestampsDescription">기본 OFF입니다. 켜면 확인 가능한 원본 작성 시각만 표시합니다.</p></div></section><section id="icCollectedSettings" class="ic-collected-settings" role="tabpanel" aria-labelledby="icCollectedTab">
  <section class="ic-settings-group ic-global-settings" aria-labelledby="icGlobalSettingsHeading">
    <h3 id="icGlobalSettingsHeading" class="ic-settings-heading">전역 자동 수집</h3>
    <p id="icGlobalSettingsHelp" class="ic-global-help">아래 역할 수집 규칙은 모든 채널에 공통 적용됩니다. 전체 채팅 수집 ON/OFF는 멀티뷰 설정 → 채팅에서 관리합니다.</p>
    <div class="ic-options"></div>
    <p class="ic-role-help">원본 프로필의 역할 정보와 배지·표식을 우선 확인하고, 채팅 본문의 주황·파랑·초록색을 보조 기준으로 사용합니다. 닉네임 색은 사용하지 않습니다.</p>
  </section>
  <section class="ic-settings-group ic-channel-settings" aria-labelledby="icChannelSettingsHeading">
    <p class="ic-channel-scope"><span class="ic-scope-title">현재 설정 대상</span><strong class="ic-channel-name">방송을 선택하세요</strong><span id="icChannelScopeStatus" class="ic-scope-status" role="status" aria-live="polite">대상 방송 없음</span></p>
    <h3 id="icChannelSettingsHeading" class="ic-settings-heading">채널별 설정</h3>
    <div class="ic-channel-enabled"></div>
    <strong class="ic-settings-subheading">표시 옵션</strong><div class="ic-collected-display-options"></div>
    <strong class="ic-settings-subheading">수동 수집 대상</strong>
    <form class="ic-form"><input class="ic-name" maxlength="40" placeholder="추가할 닉네임" aria-label="주요 채팅 사용자 닉네임"><button type="submit">추가</button></form><div class="ic-names"></div>
    <strong class="ic-settings-subheading">수집 제외 대상</strong>
    <form class="ic-exclude-form"><input class="ic-exclude-name" maxlength="40" placeholder="제외할 닉네임" aria-label="수집에서 제외할 닉네임"><button type="submit">제외</button></form><div class="ic-excluded-names ic-names"></div>
    <p class="ic-exclude-help">제외 목록은 해당 채널에서 자동 포함·수동 추가보다 우선합니다.</p>
  </section>
  <footer class="ic-settings-footer"><p class="ic-settings-feedback" role="status" aria-live="polite"></p><button class="ic-clear" type="button">현재 채널 기록 초기화</button><details class="ic-debug"><summary>수집 점검</summary><p class="ic-diagnostics"></p><button class="ic-copy-diagnostics" type="button">점검 정보 복사</button></details></footer>
</section></div></dialog>`;
    chatPanel.insertBefore(panel, chatPanel.querySelector(".chat-frame-wrap"));
    const dialog = panel.querySelector(".ic-dialog"), $ = (selector) => panel.querySelector(selector) || dialog.querySelector(selector), handle = $(".ic-resizer");
    chatPanel.appendChild(dialog);
    const renderer = create($(".ic-list"));
    const activeUid = () => getState().chatOpen === false ? null : getState().chatUid || getState().selectedUid || null;
    const localFor = (uid) => uid && channelSettings[uid] ? CZImportantChat.settings(channelSettings[uid]) : CZImportantChat.settings();
    function effective(uid = activeUid()) {
      const local = localFor(uid);
      return CZImportantChat.settings({
        ...local,
        ...globalSettings,
        enabled: globalSettings.enabled && local.enabled,
        hideBadges: local.hideBadges,
        nativeHideBadges: local.nativeHideBadges,
        names: local.names,
        excludedNames: local.excludedNames
      });
    }
    function setFilter() {
      filter = effective();
      return filter;
    }
    function saveGlobal(patch) {
      globalSettings = { ...globalSettings, ...patch };
      globalSince = Date.now();
      setFilter();
      model.applySettings(filter, model.uid);
      controls();
      configure();
      render();
      chrome.storage.local.set({ [GLOBAL_KEY]: globalSettings }).then(() => setFeedback("전역 설정 저장 완료")).catch((error) => {
        setFeedback("전역 설정 저장 실패", "error");
        notify("전역 채팅 설정 저장 실패: " + error.message);
      });
    }
    function saveChannel(patch) {
      const uid = activeUid();
      if (!uid) {
        notify("먼저 채팅 대상 방송을 선택해주세요.");
        return;
      }
      channelSettings[uid] = { ...localFor(uid), ...patch };
      if (["enabled", "names", "excludedNames"].some((key) => Object.prototype.hasOwnProperty.call(patch, key))) channelSince.set(uid, Date.now());
      setFilter();
      model.applySettings(filter, uid);
      controls();
      configure();
      render();
      chrome.storage.local.set({ [CHANNEL_KEY]: channelSettings }).then(() => setFeedback("현재 채널 설정 저장 완료")).catch((error) => {
        setFeedback("채널별 채팅 설정 저장 실패", "error");
        notify("채널별 채팅 설정 저장 실패: " + error.message);
      });
    }
    function setFeedback(message, kind = "success") {
      const status = $(".ic-settings-feedback");
      if (!status) return;
      status.textContent = message;
      status.dataset.state = kind;
    }
    function makeSwitch(key, title, target) {
      const label = document.createElement("label");
      label.className = "ic-option";
      label.dataset.role = key;
      const text = document.createElement("span");
      text.textContent = title;
      const toggle = document.createElement("span");
      toggle.className = "settings-switch";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "ic-" + key;
      input.setAttribute("role", "switch");
      input.setAttribute("aria-label", title);
      const track = document.createElement("span");
      track.className = "settings-switch-track";
      track.setAttribute("aria-hidden", "true");
      toggle.append(input, track);
      label.append(text, toggle);
      $(target).appendChild(label);
      return input;
    }
    const channelEnabledControl = makeSwitch("channelEnabled", "이 채널 모아보기 사용", ".ic-channel-enabled");
    channelEnabledControl.setAttribute("aria-describedby", "icChannelScopeStatus");
    for (const [key, title, target] of [
      ["nativeHideBadges", "배지 표시", ".ic-native-options"],
      ["hideBadges", "배지 표시", ".ic-collected-display-options"],
      ["streamers", "스트리머 자동 수집", ".ic-options"],
      ["managers", "매니저 자동 수집", ".ic-options"],
      ["partners", "파트너 자동 수집", ".ic-options"]
    ]) makeSwitch(key, title, target);
    $(".ic-summary").title = "접혀 있어도 주요 채팅은 계속 수집됩니다";
    $(".ic-summary").onkeydown = (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        $(".ic-summary").click();
      }
    };
    $(".ic-summary").onclick = () => {
      expanded = !expanded;
      if (expanded) {
        const uid = model.uid;
        if (uid) unreadByChannel.set(uid, 0);
      }
      panel.dataset.collapsed = String(!expanded);
      $(".ic-summary").setAttribute("aria-expanded", String(expanded));
      render();
      resize();
      if (expanded) $(".ic-list").scrollTop = $(".ic-list").scrollHeight;
    };
    function selectTab(tab) {
      for (const button of dialog.querySelectorAll(".ic-tab")) {
        const selected = button.dataset.tab === tab;
        button.setAttribute("aria-selected", String(selected));
        button.tabIndex = selected ? 0 : -1;
      }
      $("#icNativeSettings").hidden = tab !== "native";
      $("#icCollectedSettings").hidden = tab !== "collected";
    }
    for (const button of dialog.querySelectorAll(".ic-tab")) {
      button.onclick = () => selectTab(button.dataset.tab);
      button.onkeydown = (event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const tab = event.key === "Home" ? "native" : event.key === "End" ? "collected" : button.dataset.tab === "native" ? "collected" : "native";
        selectTab(tab);
        dialog.querySelector('[data-tab="' + tab + '"]').focus();
      };
    }
    function openSettings(tab = "collected") {
      selectTab(tab);
      controls();
      if (!dialog.open) dialog.showModal();
      diagnostics();
    }
    $(".ic-debug").ontoggle = () => diagnostics();
    $(".ic-settings-close").onclick = () => dialog.close();
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    function bounds() {
      const max = Math.max(64, chatPanel.clientHeight - 160);
      return { min: Math.min(100, max), max };
    }
    function resize() {
      if (scope.isDisposed || !chatPanel.clientHeight) return;
      const { min, max } = bounds(), height = Math.round(Math.max(min, Math.min(max, desiredHeight)));
      panel.style.setProperty("--ic-height", height + "px");
      present();
      handle.setAttribute("aria-valuemin", String(min));
      handle.setAttribute("aria-valuemax", String(max));
      handle.setAttribute("aria-valuenow", String(height));
      handle.setAttribute("aria-valuetext", "주요 채팅 영역 높이 " + height + "픽셀");
    }
    function storeHeight() {
      chrome.storage.local.set({ [HEIGHT_KEY]: desiredHeight }).catch((error) => notify("주요 채팅 높이 저장 실패: " + error.message));
    }
    handle.onpointerdown = (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      drag = { y: event.clientY, height: panel.getBoundingClientRect().height };
      chatPanel.classList.add("ic-resizing");
      handle.setPointerCapture(event.pointerId);
    };
    handle.onpointermove = (event) => {
      if (!drag) return;
      const { min, max } = bounds();
      desiredHeight = Math.round(Math.max(min, Math.min(max, drag.height + (event.clientY - drag.y))));
      resize();
    };
    function endResize() {
      if (!drag) return;
      drag = null;
      chatPanel.classList.remove("ic-resizing");
      storeHeight();
    }
    handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = endResize;
    handle.onkeydown = (event) => {
      if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const { min, max } = bounds(), step = event.shiftKey ? 50 : 10;
      desiredHeight = Math.max(min, Math.min(max, event.key === "Home" ? min : event.key === "End" ? max : Number(handle.getAttribute("aria-valuenow")) + (event.key === "ArrowDown" ? step : -step)));
      resize();
      storeHeight();
    };
    const sizeObserver = new ResizeObserver(resize);
    sizeObserver.observe(chatPanel);
    scope.observe(sizeObserver);
    resize();
    scope.listen(window, "pagehide", (event) => {
      if (!event.persisted) dispose();
    });
    function present() {
      if (scope.isDisposed) return;
      const frame = getFrame();
      if (!frame) return;
      const uid = activeUid(), local = localFor(uid);
      const channel = getState().channels.find((c) => c.uid === uid), name = channel?.name || channel?.uid || "", signature = JSON.stringify([name, local.nativeHideBadges]);
      if (presented.get(frame) === signature) return;
      if (CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "CHAT_PRESENTATION", name, height: 0, hideBadges: local.nativeHideBadges })) presented.set(frame, signature);
    }
    function diagnostics() {
      if (!dialog.open || !$(".ic-debug").open) return;
      const uid = model.uid, stats = statsByChannel.get(uid), owner = owners.get(uid), received = receivedByChannel.get(uid) || 0, number2 = (key) => Number.isFinite(stats?.[key]) ? Math.max(0, Math.floor(stats[key])) : 0;
      $(".ic-diagnostics").textContent = (filter.enabled ? "수집 켜짐" : "수집 꺼짐") + " · 스트리머 확인: " + (owner?.name || (owner?.pending ? "조회 중" : "확인 안 됨")) + "\n" + (!stats ? "수집 프레임 응답 대기" : "읽은 항목 " + number2("scanned") + " · 해석 " + number2("parsed") + " · 대상 " + number2("matched") + " · 전송 " + number2("sent")) + " · 수신 " + received + " · 표시 " + model.sizeFor(uid || "");
    }
    function resolveOwner() {
      const uid = activeUid();
      if (!ready || !uid || owners.has(uid) || !filter.enabled) return;
      const channel = getState().channels.find((c) => c.uid === uid);
      if (!channel) return;
      const knownName = typeof channel.name === "string" && channel.name !== uid ? channel.name : "";
      owners.set(uid, { pending: true, name: knownName });
      const request = channel.type === "video" ? CZChzzkApi.fetchVideoChannelName(channel.sourceId || uid.replace(/^video:/, "")) : CZChzzkApi.fetchChannelName(channel.sourceId || uid);
      Promise.resolve(request).then((name) => {
        if (scope.isDisposed) return;
        owners.set(uid, { pending: false, name: typeof name === "string" && name.trim() ? name : knownName });
        if (activeUid() === uid) {
          configure();
          diagnostics();
        }
      }).catch(() => {
        if (scope.isDisposed) return;
        owners.set(uid, { pending: false, name: knownName });
        configure();
        diagnostics();
      });
    }
    function configure() {
      if (scope.isDisposed) return;
      present();
      resolveOwner();
      const frame = getFrame(), uid = activeUid();
      if (!ready || !uid || !frame || frame.dataset.playerReady !== "true") return;
      const current = effective(uid), { hideBadges, nativeHideBadges, ...collection } = current;
      const since = sinceFor(uid), signature = JSON.stringify([frame.dataset.uid, collection, owners.get(uid)?.name || "", since]);
      if (configured.get(frame) === signature) return;
      if (CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "IMPORTANT_CHAT_CONFIG", settings: collection, since, streamerName: owners.get(uid)?.name || "" })) configured.set(frame, signature);
    }
    function render() {
      if (scope.isDisposed) return;
      const uid = model.uid, items = uid ? model.itemsFor(uid) : [], unread = unreadByChannel.get(uid) || 0, latest = latestByChannel.get(uid) || "";
      panel.hidden = ready && (!filter.enabled || !uid);
      present();
      panel.dataset.collectedCount = String(items.length);
      const summary = $(".ic-summary"), ticker = document.createElement("span");
      ticker.className = "ic-summary-ticker";
      const message = latest ? "최근 수집: " + latest + " · 미확인 채팅 " + unread + "개" : "수집된 채팅 없음";
      ticker.textContent = message;
      summary.replaceChildren(ticker);
      summary.title = message;
      summary.setAttribute("aria-label", (expanded ? "주요 채팅 접기. " : "주요 채팅 펼치기. ") + message);
      summary.dataset.unread = String(unread > 0);
      if (expanded && !panel.hidden) renderer.render(items, filter.hideBadges, false);
      diagnostics();
    }
    function controls() {
      [...panel.querySelectorAll("input,button"), ...dialog.querySelectorAll("input,button,select")].forEach((el) => el.disabled = !ready);
      const uid = activeUid(), local = localFor(uid);
      enabledControl.checked = globalSettings.enabled;
      enabledControl.disabled = !ready;
      channelEnabledControl.checked = local.enabled;
      channelEnabledControl.disabled = !ready || !uid;
      for (const key of ["streamers", "managers", "partners"]) $(".ic-" + key).checked = globalSettings[key];
      for (const key of ["hideBadges", "nativeHideBadges"]) $(".ic-" + key).checked = !local[key];
      const channel = getState().channels.find((item) => item.uid === uid);
      $(".ic-channel-name").textContent = channel?.name || channel?.title || uid || "방송을 선택하세요";
      $(".ic-channel-name").title = uid || "";
      const scopeStatus = $(".ic-scope-status");
      const scopeState = !uid ? "no-target" : !globalSettings.enabled ? "global-off" : !local.enabled ? "channel-off" : "enabled";
      scopeStatus.dataset.state = scopeState;
      scopeStatus.textContent = scopeState === "no-target" ? "대상 방송 없음" : scopeState === "global-off" ? "전역 수집 OFF" : scopeState === "channel-off" ? "이 채널 수집 OFF" : "수집 설정 ON";
      $(".ic-form").querySelector("button").disabled = !ready || !uid;
      $(".ic-name").disabled = !ready || !uid;
      $(".ic-exclude-form").querySelector("button").disabled = !ready || !uid;
      $(".ic-exclude-name").disabled = !ready || !uid;
      $(".ic-clear").disabled = !ready || !uid;
      $(".ic-names").replaceChildren();
      local.names.forEach((name, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = name + " ×";
        button.title = "현재 채널의 수동 수집 대상에서 삭제";
        button.onclick = () => saveChannel({ names: localFor(activeUid()).names.filter((_, i) => i !== index) });
        $(".ic-names").appendChild(button);
      });
      $(".ic-excluded-names").replaceChildren();
      local.excludedNames.forEach((name, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = name + " ×";
        button.title = "현재 채널의 수집 제외 해제";
        button.onclick = () => saveChannel({ excludedNames: localFor(activeUid()).excludedNames.filter((_, i) => i !== index) });
        $(".ic-excluded-names").appendChild(button);
      });
    }
    enabledControl.onchange = (event) => saveGlobal({ enabled: event.target.checked });
    for (const key of ["streamers", "managers", "partners"]) $(".ic-" + key).onchange = (event) => saveGlobal({ [key]: event.target.checked });
    for (const key of ["hideBadges", "nativeHideBadges"]) $(".ic-" + key).onchange = (event) => saveChannel({ [key]: !event.target.checked });
    channelEnabledControl.onchange = (event) => saveChannel({ enabled: event.target.checked });
    $(".ic-exclude-form").onsubmit = (event) => {
      event.preventDefault();
      const input = $(".ic-exclude-name"), local = localFor(activeUid());
      if (!input.value.trim()) return;
      if (local.excludedNames.length >= 50) {
        notify("제외 사용자는 최대 50명까지 지정할 수 있습니다.");
        return;
      }
      saveChannel({ excludedNames: [...local.excludedNames, input.value] });
      input.value = "";
    };
    $(".ic-form").onsubmit = (event) => {
      event.preventDefault();
      const input = $(".ic-name"), local = localFor(activeUid());
      if (!input.value.trim()) return;
      if (local.names.length >= 50) {
        notify("사용자는 최대 50명까지 지정할 수 있습니다.");
        return;
      }
      saveChannel({ names: [...local.names, input.value] });
      input.value = "";
    };
    $(".ic-copy-diagnostics").onclick = async () => {
      const uid = model.uid, stats = statsByChannel.get(uid), received = receivedByChannel.get(uid) || 0;
      const structure = {};
      for (const key of ["row", "nickname", "text", "timestampSource", "timestampFields"]) structure[key] = typeof stats?.structure?.[key] === "string" ? stats.structure[key].slice(0, 180) : "";
      structure.authorDecorations = Array.isArray(stats?.structure?.authorDecorations) ? stats.structure.authorDecorations.slice(0, 8).map((value) => Object.fromEntries(["tag", "class", "alt", "asset"].map((key) => [key, typeof value?.[key] === "string" ? value[key].slice(0, 120) : ""]))) : [];
      const counts = {};
      for (const key of ["scanned", "parsed", "matched", "sent", "restored"]) counts[key] = Number.isFinite(stats?.[key]) ? Math.max(0, Math.floor(stats[key])) : 0;
      const dom = { sourceRoleReader: String(stats?.dom?.sourceRoleReader || "").slice(0, 40), sourceTimeReader: String(stats?.dom?.sourceTimeReader || "").slice(0, 40), rowCandidates: Number(stats?.dom?.rowCandidates) || 0, nicknameCandidates: Number(stats?.dom?.nicknameCandidates) || 0, classes: Array.isArray(stats?.dom?.classes) ? stats.dom.classes.filter((value) => typeof value === "string").map((value) => value.slice(0, 160)).slice(-40) : [] };
      const roleSample = Array.isArray(stats?.roleSample) ? stats.roleSample.slice(0, 8).map((value) => ({ tag: String(value?.tag || "").slice(0, 20), labels: Array.isArray(value?.labels) ? value.labels.filter((item) => typeof item === "string").slice(0, 4).map((item) => item.slice(0, 80)) : [], markers: Array.isArray(value?.markers) ? value.markers.filter((item) => typeof item === "string").slice(0, 3).map((item) => item.slice(0, 120)) : [] })) : [];
      const current = effective(uid), report = { dom, roleSample, sourceActive: stats?.sourceActive === true, socketTimeSource: stats?.dom?.socketTimeSource || null, historyEntries: Number(stats?.historyEntries) || 0, collectorRevision: typeof stats?.revision === "string" ? stats.revision.slice(0, 40) : "응답 없음", version: chrome.runtime.getManifest?.().version || "확인 불가", global: globalSettings, channelEnabled: localFor(uid).enabled, ownerKnown: !!owners.get(uid)?.name, frameReady: getFrame()?.dataset.playerReady === "true", counts, received, displayed: model.sizeFor(uid || ""), structure };
      try {
        await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
        notify("채팅 내용 없이 점검 정보를 복사했습니다.");
      } catch (_) {
        notify("점검 정보 복사 실패: 아래 수치를 직접 복사해주세요.");
      }
    };
    $(".ic-clear").onclick = () => {
      const uid = activeUid();
      if (!uid) return;
      model.clear(uid);
      unreadByChannel.set(uid, 0);
      latestByChannel.delete(uid);
      render();
      setFeedback("현재 채널의 모아보기 기록을 초기화했습니다.");
    };
    async function loadSettings() {
      const values = await chrome.storage.local.get([CZImportantChat.KEY, GLOBAL_KEY, CHANNEL_KEY, HEIGHT_KEY]);
      if (scope.isDisposed) return;
      const height = Number(values[HEIGHT_KEY]);
      if (Number.isFinite(height) && height >= 64 && height <= 1600) desiredHeight = height;
      resize();
      const legacy = CZImportantChat.settings(values[CZImportantChat.KEY]), uid = getState().chatUid || getState().selectedUid || null;
      if (values[GLOBAL_KEY] && typeof values[GLOBAL_KEY] === "object") globalSettings = { enabled: values[GLOBAL_KEY].enabled !== false, streamers: values[GLOBAL_KEY].streamers !== false, managers: values[GLOBAL_KEY].managers !== false, partners: values[GLOBAL_KEY].partners !== false };
      else globalSettings = { enabled: legacy.enabled, streamers: legacy.streamers, managers: legacy.managers, partners: legacy.partners };
      channelSettings = values[CHANNEL_KEY] && typeof values[CHANNEL_KEY] === "object" ? values[CHANNEL_KEY] : {};
      if (!values[CHANNEL_KEY] && uid) {
        channelSettings[uid] = { enabled: true, hideBadges: legacy.hideBadges, nativeHideBadges: legacy.nativeHideBadges, names: legacy.names, excludedNames: legacy.excludedNames };
        await chrome.storage.local.set({ [CHANNEL_KEY]: channelSettings });
      }
      if (!values[GLOBAL_KEY]) await chrome.storage.local.set({ [GLOBAL_KEY]: globalSettings });
      setFilter();
      ready = true;
      controls();
      configure();
      render();
    }
    loadSettings().catch((error) => {
      if (scope.isDisposed) return;
      ready = true;
      setFilter();
      controls();
      configure();
      render();
      notify("채팅 설정 불러오기 실패: " + error.message);
    });
    const onStorageChanged = (changes, area) => {
      if (scope.isDisposed || area !== "local") return;
      if (changes[HEIGHT_KEY]) {
        const height = Number(changes[HEIGHT_KEY].newValue);
        if (Number.isFinite(height) && height >= 64 && height <= 1600) {
          desiredHeight = height;
          resize();
        }
      }
      let changed = false;
      if (changes[GLOBAL_KEY]) {
        const value = changes[GLOBAL_KEY].newValue || {};
        globalSettings = { enabled: value.enabled !== false, streamers: value.streamers !== false, managers: value.managers !== false, partners: value.partners !== false };
        changed = true;
      }
      if (changes[CHANNEL_KEY]) {
        channelSettings = changes[CHANNEL_KEY].newValue && typeof changes[CHANNEL_KEY].newValue === "object" ? changes[CHANNEL_KEY].newValue : {};
        changed = true;
      }
      if (changed) {
        setFilter();
        model.applySettings(filter, model.uid);
        controls();
        configure();
        render();
      }
    };
    chrome.storage.onChanged.addListener(onStorageChanged);
    scope.add(() => chrome.storage.onChanged.removeListener?.(onStorageChanged));
    function dispose() {
      if (scope.isDisposed) return;
      scope.dispose();
      chatPanel.classList.remove("ic-resizing");
      drag = null;
      enabledControl.onchange = null;
      if (dialog.open) dialog.close();
      model.clear();
      renderer.clear();
      owners.clear();
      panel.remove();
      dialog.remove();
    }
    controls();
    render();
    return {
      dispose,
      openSettings,
      toggleTarget(data) {
        if (!ready || typeof data.name !== "string" || !data.name.trim() || data.name.length > 40 || typeof data.add !== "boolean") return;
        const uid = activeUid();
        if (!uid || data.uid !== uid || model.uid !== uid) return;
        const local = localFor(uid), name = data.name.normalize("NFC").trim(), same = (value) => value.toLocaleLowerCase("ko-KR") === name.toLocaleLowerCase("ko-KR");
        if (data.add) {
          if (local.names.length >= 50 && !local.names.some(same)) {
            notify("사용자는 최대 50명까지 지정할 수 있습니다.");
            return;
          }
          saveChannel({ names: [...local.names.filter((value) => !same(value)), name], excludedNames: local.excludedNames.filter((value) => !same(value)) });
          notify("현재 채널의 자동 수집 대상에 추가했습니다. 추가 이후의 새 채팅부터 수집합니다.");
        } else {
          saveChannel({ names: local.names.filter((value) => !same(value)) });
          notify("현재 채널의 수동 수집 대상에서 삭제했습니다. 역할 자동 수집 설정은 유지됩니다.");
        }
      },
      sync(force = false) {
        if (getState().chatOpen === false && dialog.open) dialog.close();
        if (force && getFrame()) {
          configured.delete(getFrame());
          presented.delete(getFrame());
        }
        const uid = activeUid();
        if (model.uid !== uid) {
          model.select(uid);
          renderer.clear();
          setFilter();
          model.applySettings(filter, uid);
          controls();
        }
        configure();
        render();
      },
      status(value, uid) {
        if (!uid || uid !== model.uid) return;
        statsByChannel.set(uid, value && typeof value === "object" ? value : null);
        diagnostics();
      },
      receive(data) {
        const uid = model.uid;
        if (!ready || !uid || data.uid !== uid) return;
        if (Array.isArray(data.messages)) receivedByChannel.set(uid, (receivedByChannel.get(uid) || 0) + data.messages.length);
        const current = effective(uid), channel = getState().channels.find((item) => item.uid === uid);
        const before = model.sizeFor(uid), changed = model.add(data.uid, data.messages, current, channel?.name || channel?.title || data.uid);
        if (changed) {
          const latest = model.latestFor(uid), added = model.sizeFor(uid) - before;
          if (latest) latestByChannel.set(uid, latest.name);
          if (!expanded) unreadByChannel.set(uid, (unreadByChannel.get(uid) || 0) + Math.max(0, added));
          render();
        } else diagnostics();
      },
      panel
    };
  } };

  // src/viewer/layout.ts
  function create2(context) {
    const { tileMap, scope, createTile, sendTileVolume, applyTileLock, refreshChannelManager, refreshVolumeManager } = context;
    let pendingFrame = null;
    function updateLayoutToggle() {
      const { ui, state } = context;
      if (!ui) return;
      ui.querySelectorAll(".layout-toggle-btn").forEach((button) => {
        const active = button.dataset.layout === state.layout;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
      });
    }
    function applyLayout({ audio: audio2 = true } = {}) {
      const { videoGrid, state } = context;
      if (!videoGrid) return;
      videoGrid.classList.remove("layout-grid", "layout-2x2", "layout-3x3", "layout-main-sub");
      if (String(state.layout) === "2x2" || String(state.layout) === "3x3") state.layout = "grid";
      if (!["grid", "main-sub"].includes(state.layout)) state.layout = "grid";
      videoGrid.classList.add(`layout-${state.layout}`);
      const displayMax = state.layout === "main-sub" ? 4 : 9;
      const visibleChannels = state.channels.slice(0, displayMax);
      const visibleUids = new Set(visibleChannels.map((c) => c.uid));
      if (visibleChannels.length && !visibleUids.has(state.selectedUid || "")) {
        state.selectedUid = visibleChannels[0].uid;
      }
      for (const [uid, tile] of Array.from(tileMap.entries())) {
        if (visibleUids.has(uid)) continue;
        const iframe = tile.querySelector("iframe");
        tile.style.display = "none";
        const released = releasePlayer(iframe, scope, uid);
        const hiddenChannel = state.channels.find((c) => c.uid === uid);
        if (hiddenChannel) hiddenChannel.muted = true;
        context.onRemove?.(uid);
        released.then(() => tile.remove());
        tileMap.delete(uid);
      }
      for (const channel of visibleChannels) {
        createTile(channel);
      }
      visibleChannels.forEach((channel, index) => {
        const tile = tileMap.get(channel.uid);
        if (!tile) return;
        tile.style.display = "flex";
        tile.style.order = String(index);
        tile.style.gridColumn = "";
        tile.style.gridRow = "";
        tile.classList.toggle("main-tile", state.layout === "main-sub" && index === 0);
        tile.classList.remove("extra-main-sub");
        if (state.layout === "main-sub") {
          const mainOnLeft = state.chatSide === "left";
          if (index === 0) {
            tile.style.gridColumn = mainOnLeft ? "1" : "2";
            tile.style.gridRow = "1 / 4";
          } else {
            tile.style.gridColumn = mainOnLeft ? "2" : "1";
            tile.style.gridRow = String(index);
          }
        }
        if (audio2) sendTileVolume(channel.uid);
        applyTileLock(tile, state.screenLocked === true);
      });
      if (state.layout === "main-sub") {
        videoGrid.style.setProperty("--sub-count", String(Math.min(3, Math.max(1, visibleChannels.length - 1))));
      } else {
        videoGrid.style.removeProperty("--sub-count");
      }
      updateLayoutToggle();
      resizeFixedAspectGrid();
      refreshChannelManager();
      refreshVolumeManager();
    }
    function resizeFixedAspectGrid() {
      const { videoGrid } = context;
      if (!videoGrid) return;
      if (pendingFrame || scope.isDisposed) return;
      pendingFrame = scope.frame(() => {
        pendingFrame = null;
        const { state } = context;
        const layout = state.layout;
        if (!["grid", "main-sub"].includes(layout)) return;
        const rect = videoGrid.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const gap = 8;
        if (layout === "main-sub") {
          const subH = Math.max(1, (rect.height - gap * 2) / 3);
          const subW = subH * 16 / 9;
          const mainW = Math.max(1, rect.width - gap - subW);
          if (state.chatSide === "left") {
            videoGrid.style.gridTemplateColumns = `${mainW}px ${subW}px`;
          } else {
            videoGrid.style.gridTemplateColumns = `${subW}px ${mainW}px`;
          }
          videoGrid.style.gridTemplateRows = `repeat(3, ${subH}px)`;
          videoGrid.style.justifyContent = "center";
          videoGrid.style.alignContent = "center";
          videoGrid.style.overflow = "hidden";
          return;
        }
        const count = Math.min(state.channels.length, 9);
        const verticalSpace = rect.width < 820 || rect.width < rect.height * 1.25;
        let cols = 1;
        let rows = 1;
        if (count >= 7) {
          cols = 3;
          rows = 3;
        } else if (count >= 5) {
          cols = verticalSpace ? 2 : 3;
          rows = verticalSpace ? 3 : 2;
        } else if (count >= 3) {
          cols = 2;
          rows = 2;
        } else if (count === 2) {
          cols = verticalSpace ? 1 : 2;
          rows = verticalSpace ? 2 : 1;
        }
        const cellW = Math.max(1, (rect.width - gap * (cols - 1)) / cols);
        const cellH = Math.max(1, (rect.height - gap * (rows - 1)) / rows);
        const tileW = Math.min(cellW, cellH * 16 / 9);
        const tileH = tileW * 9 / 16;
        videoGrid.style.gridTemplateColumns = `repeat(${cols}, ${tileW}px)`;
        videoGrid.style.gridTemplateRows = `repeat(${rows}, ${tileH}px)`;
        videoGrid.style.justifyContent = "center";
        videoGrid.style.alignContent = "center";
        videoGrid.style.overflow = "hidden";
      });
    }
    return { updateLayoutToggle, applyLayout, resizeFixedAspectGrid };
  }

  // src/viewer/controllers/site-scroll.js
  function lockPageScroll(doc) {
    const names = ["overflow", "overflow-x", "overflow-y", "scrollbar-gutter", "scrollbar-width", "overscroll-behavior", "overscroll-behavior-x", "overscroll-behavior-y"];
    const required = [["overflow", "hidden"], ["overflow-x", "hidden"], ["overflow-y", "hidden"], ["scrollbar-gutter", "auto"], ["scrollbar-width", "none"], ["overscroll-behavior", "none"], ["overscroll-behavior-x", "none"], ["overscroll-behavior-y", "none"]];
    const saved = /* @__PURE__ */ new Map();
    let disposed = false;
    const marker = "data-cz-site-scroll-lock", html2 = doc.documentElement, previous = html2.getAttribute(marker);
    html2.setAttribute(marker, "");
    const sheet = doc.createElement("style");
    sheet.textContent = `html[${marker}],html[${marker}] body { scrollbar-width:none!important; } html[${marker}]::-webkit-scrollbar,html[${marker}] body::-webkit-scrollbar { display:none!important; width:0!important; height:0!important; }`;
    (doc.head || html2).append(sheet);
    function enforce() {
      if (disposed) return;
      for (const element of [doc.documentElement, doc.body].filter(Boolean)) {
        if (!saved.has(element)) {
          saved.set(element, names.map((name) => [name, element.style.getPropertyValue(name), element.style.getPropertyPriority(name)]));
          observer.observe(element, { attributes: true, attributeFilter: ["style", "class"], childList: element === doc.documentElement });
        }
        for (const [name, value] of required) if (element.style.getPropertyValue(name) !== value || element.style.getPropertyPriority(name) !== "important") element.style.setProperty(name, value, "important");
      }
    }
    const observer = new MutationObserver(enforce);
    enforce();
    return () => {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      sheet.remove();
      if (previous === null) html2.removeAttribute(marker);
      else html2.setAttribute(marker, previous);
      for (const [element, values] of saved) {
        for (const name of names) element.style.removeProperty(name);
        for (const [name, value, priority] of values) if (value) element.style.setProperty(name, value, priority);
      }
    };
  }

  // src/viewer/template.ts
  var html = `
      <header class="mv-toolbar">
        <div class="toolbar-left">
          <details id="followingManager" class="favorite-manager"><summary>팔로잉</summary><div class="favorite-manager-panel"><div id="followingList"></div></div></details>
          <details id="favoriteManager" class="favorite-manager">
            <summary title="즐겨찾기 · 단축키 F" aria-keyshortcuts="F">즐겨찾기</summary>
            <div class="favorite-manager-panel">
              <div class="favorite-manager-tools">
                <button id="favoriteManageGroups" type="button">그룹 관리</button>
                <button id="favoriteRefresh" type="button" title="온라인 상태 새로고침">↻</button>
              </div>
              <div id="favoriteList" class="favorite-list"></div>
            </div>
          </details>
          <div class="add-area">
            <input id="uidInput" placeholder="방송 URL 또는 UID">
            <button id="addBtn" class="accent">방송 추가</button>
          </div>
          <details id="channelManager" class="channel-manager">
            <summary>방송 목록</summary>
            <div class="channel-manager-panel">
              <div class="channel-manager-head"><strong>현재 방송</strong><button id="clearBtn" class="manager-clear">전체 삭제</button></div>
              <div id="channelList" class="channel-list"></div>
            </div>
          </details>
        </div>

        <div class="toolbar-center" aria-hidden="true"></div>

        <div class="toolbar-right">
          <button id="refreshTilesBtn" class="accent" type="button"
            title="타일 새로고침" aria-label="타일 새로고침">↻
          </button>

          <details id="syncManager" class="volume-manager sync-manager">
            <summary>싱크<span id="syncBadge" class="sync-badge" hidden></span></summary>
            <div class="volume-manager-panel sync-panel">
              <div class="sync-summary">
                <div class="sync-summary-head">
                  <strong>싱크 조정 현황</strong>
                  <button id="syncLatestAll" type="button" class="manager-clear">전체 최신으로</button>
                  <button id="syncResetAll" type="button" class="manager-clear" disabled>전체 초기화</button>
                </div>
                <div id="syncSummaryList" class="sync-summary-list"></div>
              </div>
              <p class="volume-help">- 버튼은 방송을 뒤로 당기고(되감기, 지연 증가), + 버튼은 앞으로 밀어 라이브에 더 가깝게 합니다. 조정값은 저장되지 않으며 방송이 다시 로드되면 0으로 돌아갑니다.</p>
              <div id="syncList" class="sync-list"></div>
            </div>
          </details>
          <details id="volumeManager" class="volume-manager">
            <summary title="볼륨 조절 · 단축키 V" aria-keyshortcuts="V">볼륨</summary>
            <div class="volume-manager-panel">
              <div class="volume-row volume-master-row">
                <div class="master-volume-top">
                  <label for="masterVolume">전체 볼륨 <output id="masterVolumeValue">100%</output></label>
                </div>
                <div class="volume-slider-line"><button type="button" id="masterMuteBtn" class="tile-mute-btn" title="전체 음소거"></button><input id="masterVolume" type="range" min="0" max="100" value="100" step="1"></div>
                <p class="volume-help">확장프로그램 전체 음량입니다. 아래 방송별 볼륨에 곱해져 적용되며, 방송별 설정값은 바뀌지 않습니다.</p>
              </div>
              <label class="main-only-check" for="mainOnlyCheck">
                <input id="mainOnlyCheck" type="checkbox">
                <span class="main-only-text">
                  <strong>메인만 듣기</strong>
                  <small>체크하면 메인 방송의 소리만 재생하고 나머지 방송은 음소거합니다. 해제하면 각 방송이 기존 설정대로 돌아옵니다.</small>
                </span>
              </label>
              <div id="tileVolumeList" class="tile-volume-list"></div>
            </div>
          </details>
                    
          <div id="layoutToggle" class="layout-toggle" role="group" aria-label="레이아웃">
            <button type="button" class="layout-toggle-btn" data-layout="grid" title="그리드 배치 · 단축키 G" aria-keyshortcuts="G">그리드</button>
            <button type="button" class="layout-toggle-btn" data-layout="main-sub" title="레이드 배치 · 단축키 G" aria-keyshortcuts="G">레이드</button>
          </div>

          <div id="chatToggleGroup" class="layout-toggle" role="group" aria-label="채팅 표시">
            <button
              id="chatToggleBtn"
              class="layout-toggle-btn"
              type="button"
              title="채팅 켜기/끄기 · 단축키 C"
              aria-label="채팅"
              aria-keyshortcuts="C"
              aria-pressed="true">채팅
            </button>
          </div>

          <details id="settingsManager" class="viewer-settings">
            <summary title="설정">⚙</summary>
            <div class="settings-panel"><strong>설정</strong>
              <div class="settings-feature"><button id="settingsBackupBtn" type="button">설정 내보내기 / 불러오기</button><p>즐겨찾기와 멀티뷰 설정을 JSON 파일로 보관하거나 복원합니다.</p></div>
              <div class="settings-category-tabs" role="tablist" aria-label="설정 분야">
                <button type="button" role="tab" id="settingsConvenienceTab" data-settings-tab="convenience" aria-controls="settingsConveniencePanel" aria-selected="true">편의기능</button>
                <button type="button" role="tab" id="settingsMultiviewTab" data-settings-tab="multiview" aria-controls="settingsMultiviewPanel" aria-selected="false" tabindex="-1">멀티뷰</button>
                <button type="button" role="tab" id="settingsPlayerTab" data-settings-tab="player" aria-controls="settingsPlayerPanel" aria-selected="false" tabindex="-1">플레이어</button>
                <button type="button" role="tab" id="settingsChatTab" data-settings-tab="chat" aria-controls="settingsChatPanel" aria-selected="false" tabindex="-1">채팅</button>
              </div>
              <section id="settingsConveniencePanel" role="tabpanel" aria-labelledby="settingsConvenienceTab" data-settings-panel="convenience">              <div class="settings-feature">
                <label class="settings-option"><span>통나무 수집 보조 <span class="settings-experimental">(실험)</span></span><span class="settings-switch"><input id="powerRewardsEnabled" type="checkbox" role="switch" aria-label="통나무 수집 보조" aria-describedby="powerRewardsDescription"><span class="settings-switch-track" aria-hidden="true"></span></span></label>
                <p id="powerRewardsDescription">각 라이브 타일에 실제로 존재하는 통나무 보너스 받기 버튼을 자동 클릭합니다. 화면 모드는 변경하지 않습니다. 실제 적립·수령은 치지직 조건과 버튼 제공 여부에 따릅니다. 기본 OFF입니다.</p>
              </div>
              <div class="settings-debug-panel"><button id="powerDiagnosticsBtn" type="button">통나무 파워 점검</button></div>

              </section>
              <section id="settingsMultiviewPanel" role="tabpanel" aria-labelledby="settingsMultiviewTab" data-settings-panel="multiview" hidden>                <div class="settings-feature">
                <label class="settings-option"><span>멀티뷰 단축키 사용</span><span class="settings-switch"><input id="shortcutsEnabled" type="checkbox" role="switch" aria-label="멀티뷰 단축키 사용" aria-describedby="shortcutsDescription"><span class="settings-switch-track" aria-hidden="true"></span></span></label>
                <p id="shortcutsDescription">즐겨찾기·화면 잠금·상단바·소리·배치·채팅 및 방향키 단축키를 켜거나 끕니다. 스크린샷 S와 녹화 R은 항상 사용할 수 있습니다.</p>
              </div></section>
              <section id="settingsPlayerPanel" role="tabpanel" aria-labelledby="settingsPlayerTab" data-settings-panel="player" hidden><div class="settings-feature"><label class="settings-option"><span>되감기 바 표시</span><span class="settings-switch"><input id="rewindBarEnabled" type="checkbox" role="switch" aria-label="되감기 바 표시"><span class="settings-switch-track" aria-hidden="true"></span></span></label><p>멀티뷰의 방송 재생 위치 조절 바를 표시합니다. 방향키와 싱크 조절은 유지됩니다.</p></div><div class="settings-feature"><label class="settings-option"><span>자동 넓은 화면</span><span class="settings-switch"><input id="autoWideEnabled" type="checkbox" role="switch" aria-label="자동 넓은 화면"><span class="settings-switch-track" aria-hidden="true"></span></span></label><p>라이브·다시보기 진입 시 넓은 화면을 자동 적용합니다. 끄면 현재 화면 모드를 강제로 바꾸지 않습니다.</p></div>
                <div class="settings-feature">
                <label class="settings-option" for="recordingProfile"><span>녹화 품질</span><select id="recordingProfile"><option value="balanced">저부하 · 최대 720p / 30fps</option><option value="original">원본 해상도 / 프레임</option></select></label>
                <p>저부하 모드는 녹화 인코딩 부담을 줄입니다. 설정은 다음 녹화부터 적용됩니다.</p>
              </div>
<div class="settings-feature media-filename-settings">
                <label for="screenshotNameFormat">스크린샷 파일명 형식</label><input id="screenshotNameFormat" type="text" maxlength="200" spellcheck="false" aria-describedby="mediaNameFormatHelp screenshotNamePreview"><output id="screenshotNamePreview"></output>
                <label for="recordingNameFormat">영상 파일명 형식</label><input id="recordingNameFormat" type="text" maxlength="200" spellcheck="false" aria-describedby="mediaNameFormatHelp recordingNamePreview"><output id="recordingNamePreview"></output>
                <p id="mediaNameFormatHelp">{channel} 방송인 · {title} 방송 제목 · {uid} 방송 ID · {date} 날짜 · {time} 시각. 개별 날짜·시각: {YYYY} {YY} {MM} {DD} {HH} {mm} {ss}. PC의 현지 시각을 사용하고 확장자는 자동으로 붙입니다. 다음 촬영·녹화부터 적용됩니다.</p>
                <button id="resetMediaNameFormats" type="button">파일명 형식 기본값 복원</button>
              </div>
</section>
              <section id="settingsChatPanel" role="tabpanel" aria-labelledby="settingsChatTab" data-settings-panel="chat" hidden>
                <div class="settings-feature">
                <div class="settings-option"><label for="importantChatEnabled">전역 채팅 수집 사용</label><div class="settings-option-actions"><label class="settings-switch"><input id="importantChatEnabled" type="checkbox" role="switch" aria-label="전체 채널 채팅 수집 사용" aria-describedby="importantChatDescription"><span class="settings-switch-track" aria-hidden="true"></span></label></div></div>
                <p id="importantChatDescription">전체 채널의 채팅 수집을 켜거나 끕니다. 채널별 모아보기 사용 여부는 채팅 설정에서 별도로 관리합니다.</p>
              </div>
                <p>채팅 열기·위치 변경·대상 방송·세부 설정은 채팅 패널 상단에서 관리합니다.</p></section>
            </div>
          </details>
        </div>
      </header>

      <div id="centerControls" class="center-controls">
        <button id="screenLockBtn" class="center-btn" type="button" title="플레이어 조작 잠금 · 단축키 H" aria-keyshortcuts="H">화면 잠금</button>
        <button id="collapseBtn" class="center-btn center-collapse" type="button" title="멀티뷰 메뉴 접기 · 단축키 B" aria-keyshortcuts="B" aria-label="멀티뷰 메뉴 접기"></button>
      </div>

      <section class="mv-body">
        <div id="videoGrid" class="video-grid"></div>

        <aside id="chatPanel" class="chat-panel">
          <header class="chat-control-head">
            <label class="chat-target-label" for="chatTargetSelect">채팅 대상</label>
            <select id="chatTargetSelect" aria-label="채팅을 표시할 방송"></select>
            <button id="chatSideBtn" class="icon-btn" type="button" title="채팅 위치 변경" aria-label="채팅 위치 변경"></button>
            <button id="chatOpenChannelBtn" class="icon-btn" type="button" title="대상 방송 새 창으로 열기" aria-label="대상 방송 새 창으로 열기">↗</button>
            <button id="chatSettingsBtn" class="icon-btn" type="button" title="채팅 설정" aria-label="채팅 설정">⚙</button>
          </header>
          <div class="chat-frame-wrap">
            <div id="chatEmpty" class="chat-empty">
              메인 방송을 선택하면<br>실제 CHZZK 채팅을 불러옵니다.
            </div>
          </div>
        </aside>
      </section>
`;

  // src/viewer/controllers/view.js
  function mount({ rootId: ROOT_ID, siteMode, scope }) {
    if (document.getElementById(ROOT_ID)) {
      const existing = document.getElementById(ROOT_ID);
      existing.style.display = "block";
      return null;
    }
    const host = document.createElement("div");
    host.id = ROOT_ID;
    document.body.appendChild(host);
    if (siteMode) {
      scope.add(lockPageScroll(document));
      host.style.cssText = "position:fixed!important;inset:0!important;width:100%!important;height:100%!important;overflow:hidden!important;box-sizing:border-box!important;z-index:2147483647!important";
      document.querySelectorAll("video").forEach((video) => {
        video.muted = true;
        video.pause();
      });
    }
    const shadowRoot = host.attachShadow({ mode: "open" });
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = chrome.runtime.getURL("src/viewer/viewer.css");
    shadowRoot.appendChild(style);
    const groupStyle = document.createElement("link");
    groupStyle.rel = "stylesheet";
    groupStyle.href = chrome.runtime.getURL("src/shared/group-manager.css");
    shadowRoot.appendChild(groupStyle);
    const ui = document.createElement("div");
    ui.className = "mv-root";
    ui.innerHTML = html;
    shadowRoot.appendChild(ui);
    if (siteMode) {
      const exit = document.createElement("button");
      exit.textContent = "치지직으로 돌아가기";
      exit.id = "siteReturnBtn";
      exit.className = "center-btn";
      exit.type = "button";
      exit.onclick = () => location.reload();
      ui.querySelector("#centerControls").appendChild(exit);
      ui.querySelector("#centerControls").classList.add("has-site-return");
    }
    return { ui, videoGrid: ui.querySelector("#videoGrid"), chatPanel: ui.querySelector("#chatPanel") };
  }

  // src/viewer/settings.ts
  function bind(context) {
    const { root, scope } = context;
    function element(selector) {
      const el = root.querySelector(selector);
      if (!el) throw Error(`Missing settings control: ${selector}`);
      return el;
    }
    const settings = element("#settingsManager");
    root.dataset.rewindBar = String(context.state.rewindBar !== false);
    const tabs = [...root.querySelectorAll("[data-settings-tab]")];
    function selectCategory(name) {
      for (const tab of tabs) {
        const selected = tab.dataset.settingsTab === name;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
      }
      for (const panel of root.querySelectorAll("[data-settings-panel]")) panel.hidden = panel.dataset.settingsPanel !== name;
    }
    tabs.forEach((tab, index) => {
      scope.listen(tab, "click", () => selectCategory(tab.dataset.settingsTab));
      scope.listen(tab, "keydown", (event) => {
        const e = event;
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (index + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        selectCategory(tabs[next].dataset.settingsTab);
        tabs[next].focus();
      });
    });
    for (const [selector, key] of [["#rewindBarEnabled", "rewindBar"], ["#autoWideEnabled", "autoWide"]]) {
      const input = element(selector);
      input.checked = context.state[key] !== false;
      scope.listen(input, "change", () => {
        context.state[key] = input.checked;
        if (key === "rewindBar") root.dataset.rewindBar = String(input.checked);
        else context.syncShortcuts();
        context.save();
      });
    }
    const shortcut = element("#shortcutsEnabled");
    shortcut.checked = context.state.shortcutsEnabled !== false;
    scope.listen(shortcut, "change", () => {
      context.state.shortcutsEnabled = shortcut.checked;
      context.syncShortcuts();
      context.save();
    });
    scope.listen(element("#powerDiagnosticsBtn"), "click", () => {
      settings.open = false;
      context.openPowerDiagnostics();
    });
    scope.listen(element("#settingsBackupBtn"), "click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_SETTINGS_BACKUP" }).catch(console.error);
    });
    const power = element("#powerRewardsEnabled");
    power.checked = context.state.powerRewards === true;
    scope.listen(power, "change", () => {
      context.state.powerRewards = power.checked;
      context.syncShortcuts();
      context.save();
    });
    const timestamps = element("#chatTimestampsEnabled");
    timestamps.checked = context.state.chatTimestamps === true;
    root.dataset.chatTimestamps = String(timestamps.checked);
    scope.listen(timestamps, "change", () => {
      context.state.chatTimestamps = timestamps.checked;
      context.syncShortcuts();
      context.save();
    });
    const filenameInputs = [];
    for (const [kind, key, previewId] of [["screenshot", "screenshotNameFormat", "screenshotNamePreview"], ["recording", "recordingNameFormat", "recordingNamePreview"]]) {
      const input = element("#" + key), preview = element("#" + previewId);
      input.value = normalizeTemplate(context.state[key], kind);
      const refresh = () => {
        const error = templateError(input.value);
        input.setCustomValidity(error);
        preview.textContent = error || "예시: " + formatMediaName(input.value, kind, { channel: "방송인", title: "방송 제목", uid: "channel-id" }) + (kind === "screenshot" ? ".png" : ".mp4");
      };
      refresh();
      scope.listen(input, "input", refresh);
      scope.listen(input, "change", () => {
        refresh();
        if (!input.reportValidity()) return;
        context.state[key] = input.value.trim();
        context.save();
      });
      filenameInputs.push({ input, refresh });
    }
    scope.listen(element("#resetMediaNameFormats"), "click", () => {
      context.state.screenshotNameFormat = DEFAULT_SCREENSHOT_NAME;
      context.state.recordingNameFormat = DEFAULT_RECORDING_NAME;
      filenameInputs[0].input.value = DEFAULT_SCREENSHOT_NAME;
      filenameInputs[1].input.value = DEFAULT_RECORDING_NAME;
      filenameInputs.forEach((control) => control.refresh());
      context.save();
    });
    const others = ["favoriteManager", "followingManager", "syncManager", "volumeManager", "channelManager"].map((id) => element("#" + id));
    scope.listen(settings, "toggle", () => {
      if (settings.open) for (const panel of others) panel.open = false;
    });
    for (const panel of others) scope.listen(panel, "toggle", () => {
      if (panel.open) settings.open = false;
    });
  }

  // src/viewer/controllers/controls.js
  function bind2(context) {
    const {
      ui,
      mediaTools: mediaTools2,
      addFromInput,
      clearAll,
      favoriteController,
      toggleToolbar,
      toggleChat,
      toggleChatSide,
      toggleScreenLock,
      scope,
      saveState,
      syncShortcutSettings,
      importantChat,
      powerDiagnostics: powerDiagnostics2,
      volumePanel,
      showNotice,
      renderSyncUI,
      resetAllSync,
      adjustSync,
      resetSync,
      moveSelectedToFront,
      applyLayout,
      updateLayoutToggle,
      refreshFavoriteList,
      refreshChannelManager,
      setChatOpen,
      setChatSide,
      setScreenLock,
      updateToolbarToggleUI,
      syncVolumeUI
    } = context;
    ui.querySelector("#addBtn").addEventListener("click", addFromInput);
    ui.querySelector("#clearBtn").addEventListener("click", clearAll);
    favoriteController.bind();
    ui.querySelector("#collapseBtn").addEventListener("click", toggleToolbar);
    ui.querySelector("#chatToggleBtn").addEventListener("click", toggleChat);
    ui.querySelector("#chatSideBtn").addEventListener("click", toggleChatSide);
    ui.querySelector("#chatTargetSelect").addEventListener("change", (event) => {
      context.state.chatUid = event.target.value || context.state.selectedUid;
      const channel = context.state.channels.find((item) => item.uid === context.state.chatUid);
      console.info("[CZ-CHAT] 채팅 대상 변경", { uid: context.state.chatUid });
      context.updateChat?.();
      importantChat.sync(true);
      saveState();
      showNotice("채팅 대상: " + (channel?.name || channel?.title || context.state.chatUid));
    });
    ui.querySelector("#chatSettingsBtn").addEventListener("click", () => importantChat.openSettings("native"));
    ui.querySelector("#chatOpenChannelBtn").addEventListener("click", () => {
      const uid = context.state.chatUid || context.state.selectedUid;
      const channel = context.state.channels.find((item) => item.uid === uid);
      if (!channel) return;
      const url = channel.type === "video" ? channel.url : `https://chzzk.naver.com/live/${encodeURIComponent(channel.sourceId || channel.uid)}`;
      window.open(url, "_blank", "noopener");
      console.info("[CZ-CHAT] 대상 방송 새 창 열기", { uid });
    });
    ui.querySelector("#refreshTilesBtn").addEventListener("click", () => {
      if (mediaTools2.hasRecordings()) {
        showNotice("녹화 중에는 타일을 새로고침할 수 없습니다. 녹화를 종료한 뒤 다시 시도해주세요.");
        return;
      }
      const frames = [...ui.querySelectorAll("#videoGrid .video-tile iframe")].filter((frame) => frame.src && frame.src !== "about:blank");
      if (!frames.length) {
        showNotice("새로고침할 방송 타일이 없습니다.");
        return;
      }
      console.info("[CZ-MULTIVIEW] 전체 타일 새로고침 시작", { count: frames.length });
      for (const frame of frames) {
        const src = frame.src;
        frame.dataset.playerReady = "false";
        frame.src = src;
      }
      console.info("[CZ-MULTIVIEW] 전체 타일 새로고침 요청 완료", { count: frames.length });
      showNotice(frames.length + "개 방송 타일 새로고침을 요청했습니다.");
    });
    ui.querySelector("#screenLockBtn").addEventListener("click", toggleScreenLock);
    bind({ root: ui, get state() {
      return context.state;
    }, scope, save: saveState, syncShortcuts: syncShortcutSettings, openPowerDiagnostics: () => powerDiagnostics2.open() });
    volumePanel.bind();
    ui.querySelector("#syncManager").addEventListener("toggle", (e) => {
      if (!e.target.open) return;
      ui.querySelector("#volumeManager")?.removeAttribute("open");
      renderSyncUI();
    });
    ui.querySelector("#volumeManager").addEventListener("toggle", (e) => {
      if (e.target.open) ui.querySelector("#syncManager")?.removeAttribute("open");
    });
    ui.querySelector("#syncLatestAll").addEventListener("click", () => context.state.channels.forEach((channel) => adjustSync(channel.uid, "latest")));
    ui.querySelector("#syncResetAll").addEventListener("click", resetAllSync);
    ui.querySelector("#syncList").addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      const uid = btn?.closest(".sync-row")?.dataset.uid;
      if (!btn || !uid || btn.disabled) return;
      if (btn.dataset.latest !== void 0) adjustSync(uid, "latest");
      else if (btn.dataset.step) adjustSync(uid, Number(btn.dataset.step));
      else if (btn.dataset.reset !== void 0) resetSync(uid);
    });
    ui.querySelector("#uidInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") addFromInput();
    });
    ui.querySelectorAll(".layout-toggle-btn").forEach((button) => {
      button.addEventListener("click", () => {
        const state2 = context.state;
        const nextLayout = button.dataset.layout;
        if (!["grid", "main-sub"].includes(nextLayout)) return;
        if (state2.layout === nextLayout) return;
        const proposed = nextLayout === "main-sub" ? [...state2.channels.filter((channel) => channel.uid === state2.selectedUid), ...state2.channels.filter((channel) => channel.uid !== state2.selectedUid)] : state2.channels;
        if (!mediaTools2.canDisplay(proposed, nextLayout)) return;
        state2.layout = nextLayout;
        if (nextLayout === "main-sub") moveSelectedToFront();
        applyLayout();
        saveState();
      });
    });
    const state = context.state;
    if (state.layout === "2x2" || state.layout === "3x3") state.layout = "grid";
    if (state.layout !== "grid" && state.layout !== "main-sub") state.layout = "grid";
    updateLayoutToggle();
    refreshFavoriteList();
    refreshChannelManager();
    setChatOpen(state.chatOpen !== false);
    setChatSide(state.chatSide, false);
    setScreenLock(state.screenLocked === true, false);
    updateToolbarToggleUI();
    syncVolumeUI();
    renderSyncUI();
  }

  // src/viewer/controllers/messages.js
  function bind3(context) {
    const { scope, tileMap, powerDiagnostics: powerDiagnostics2, clearSyncState, sendTileVolume, mediaTools: mediaTools2, receiveVideoState, handleSyncState, handleSyncResult } = context;
    scope.listen(window, "message", (event) => {
      const { chatFrame, importantChat, state } = context;
      const data = event.data;
      const fromChat = ["CHAT_READY", "IMPORTANT_CHAT_TARGET_TOGGLE", "IMPORTANT_CHAT_BATCH", "IMPORTANT_CHAT_STATUS", "CHAT_SETTINGS_OPEN", "CHAT_HEADER"].includes(data?.type) || data?.type === "MEDIA_KEY" && event.source === chatFrame?.contentWindow;
      const frame = fromChat ? chatFrame : tileMap.get(data?.uid)?.querySelector("iframe");
      if (!CZMessages.isPlayerMessage(event, frame) || fromChat && data.uid !== chatFrame?.dataset.uid) return;
      if (data.type === "POWER_DIAGNOSTICS_RESULT") {
        powerDiagnostics2.receive(data);
        return;
      }
      if (data.type === "CHAT_SETTINGS_OPEN") {
        importantChat?.openSettings("native");
        return;
      }
      if (data.type === "CHAT_HEADER") return;
      if (data.type === "IMPORTANT_CHAT_TARGET_TOGGLE") {
        importantChat?.toggleTarget(data);
        return;
      }
      if (data.type === "IMPORTANT_CHAT_STATUS") {
        importantChat?.status(data.stats, data.uid);
        return;
      }
      if (data.type === "IMPORTANT_CHAT_BATCH") {
        importantChat?.receive(data);
        return;
      }
      if (data.type === "CHAT_READY") {
        if (data.uid !== chatFrame?.dataset.uid) return;
        frame.dataset.playerReady = "true";
        CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "CHAT_TIMESTAMP_CONFIG", enabled: state.chatTimestamps === true });
        importantChat?.sync(true);
        CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "MEDIA_SHORTCUTS", enabled: state.shortcutsEnabled !== false });
        CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "SET_CHAT_MODE", visible: true });
      } else if (data.type === "PLAYER_READY") {
        frame.dataset.playerReady = "true";
        CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "PLAYER_OPTIONS", autoWide: state.autoWide !== false });
        CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "MEDIA_SHORTCUTS", enabled: state.shortcutsEnabled !== false });
        CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "POWER_REWARDS_CONFIG", enabled: state.powerRewards === true });
        clearSyncState(data.uid);
        sendTileVolume(data.uid);
        CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "ENTER_THEATER" });
        CZMessages.postToPlayer(frame, { source: "chzzk-multiview", type: "SET_CHAT_VISIBLE", visible: false });
      } else if (data.type.startsWith("MEDIA_")) mediaTools2.receive(data);
      else if (data.type === "VIDEO_STATE") receiveVideoState(data);
      else if (data.type === "SYNC_STATE") handleSyncState(data);
      else if (data.type === "SYNC_RESULT") handleSyncResult(data);
    });
  }

  // src/viewer/controllers/shell.js
  function create3(context) {
    const { scope, tileMap, saveState, applyLayout, updateChat, resizeFixedAspectGrid } = context;
    let toolbarCollapsed = false;
    const ICON_CHEVRON_UP = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
    const ICON_CHEVRON_DOWN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    function chatSideIcon(side) {
      const x = side === "left" ? 3 : 15;
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><rect x="${x}" y="4" width="6" height="16" rx="1" fill="currentColor" stroke="none"/></svg>`;
    }
    function applyTileLock(tile, locked) {
      if (!tile) return;
      let shield = tile.querySelector(".tile-lock-shield");
      if (locked && !shield) {
        shield = document.createElement("div");
        shield.className = "tile-lock-shield";
        shield.title = "화면 잠금 상태";
        tile.querySelector(".tile-content")?.appendChild(shield);
      }
      if (shield) shield.style.display = locked ? "block" : "none";
      tile.classList.toggle("screen-locked", locked);
    }
    function setScreenLock(locked, persist = true) {
      const { state, ui } = context;
      state.screenLocked = !!locked;
      if (ui) {
        const buttons = [ui.querySelector("#screenLockBtn")].filter(Boolean);
        for (const btn of buttons) {
          btn.textContent = state.screenLocked ? "화면 잠금 해제" : "화면 잠금";
          btn.title = (state.screenLocked ? "플레이어 조작 잠금 해제" : "플레이어 조작 잠금") + " · 단축키 H";
          btn.classList.toggle("lock-active", state.screenLocked);
        }
      }
      for (const tile of tileMap.values()) applyTileLock(tile, state.screenLocked);
      if (persist) saveState();
    }
    function toggleScreenLock() {
      const state = context.state;
      setScreenLock(!state.screenLocked);
    }
    function toggleToolbar() {
      const ui = context.ui;
      if (!ui) return;
      toolbarCollapsed = !toolbarCollapsed;
      ui.classList.toggle("toolbar-collapsed", toolbarCollapsed);
      updateToolbarToggleUI();
      resizeFixedAspectGrid();
    }
    function updateToolbarToggleUI() {
      const ui = context.ui;
      if (!ui) return;
      const btn = ui.querySelector("#collapseBtn");
      if (!btn) return;
      btn.innerHTML = toolbarCollapsed ? ICON_CHEVRON_DOWN : ICON_CHEVRON_UP;
      btn.title = (toolbarCollapsed ? "멀티뷰 메뉴 펼치기" : "멀티뷰 메뉴 접기") + " · 단축키 B";
      btn.setAttribute("aria-label", btn.title);
    }
    function setChatSide(side, persist = true) {
      const { state, ui } = context;
      state.chatSide = side === "left" ? "left" : "right";
      if (!ui) return;
      ui.classList.toggle("chat-left", state.chatSide === "left");
      const btn = ui.querySelector("#chatSideBtn");
      if (btn) {
        btn.innerHTML = chatSideIcon(state.chatSide);
        btn.title = state.chatSide === "left" ? "채팅창을 오른쪽으로 이동" : "채팅창을 왼쪽으로 이동";
        btn.setAttribute("aria-label", btn.title);
      }
      applyLayout();
      if (persist) saveState();
    }
    function toggleChatSide() {
      const state = context.state;
      setChatSide(state.chatSide === "left" ? "right" : "left");
    }
    function setChatOpen(open) {
      const { state, ui } = context;
      if (!ui) return;
      state.chatOpen = !!open;
      ui.classList.toggle("chat-closed", !state.chatOpen);
      const btn = ui.querySelector("#chatToggleBtn");
      if (btn) {
        btn.classList.toggle("active", state.chatOpen);
        btn.title = (state.chatOpen ? "채팅 닫기" : "채팅 열기") + " · 단축키 C";
        btn.setAttribute("aria-pressed", String(state.chatOpen));
      }
      updateChat();
      resizeFixedAspectGrid();
      saveState();
    }
    function toggleChat() {
      const state = context.state;
      setChatOpen(state.chatOpen === false);
    }
    function showNotice(message) {
      const ui = context.ui;
      if (!ui) return;
      let notice = ui.querySelector(".mv-notice");
      if (!notice) {
        notice = document.createElement("div");
        notice.className = "mv-notice";
        ui.appendChild(notice);
      }
      notice.textContent = message;
      notice.classList.remove("show");
      void notice.offsetWidth;
      notice.classList.add("show");
      notice._hideTimer?.();
      notice._hideTimer = scope.timeout(() => notice.classList.remove("show"), 1400);
    }
    return {
      get collapsed() {
        return toolbarCollapsed;
      },
      applyTileLock,
      setScreenLock,
      toggleScreenLock,
      toggleToolbar,
      updateToolbarToggleUI,
      setChatSide,
      toggleChatSide,
      setChatOpen,
      toggleChat,
      showNotice
    };
  }

  // src/viewer/models/channel-input.ts
  function requestedChannels(inputs, current, favorites) {
    const result = [];
    for (const input of inputs) {
      const parsed = CZSessionStore.parseInput(input), uid = parsed?.uid;
      if (!parsed || !uid || result.some((channel) => channel.uid === uid)) continue;
      const previous = current.find((channel) => channel.uid === uid), favorite = favorites.find((channel) => channel.uid === uid);
      const favoriteName = favorite?.name || favorite?.title || "", fallback = `CHZZK ${uid}`;
      result.push({
        uid,
        type: parsed.type,
        sourceId: parsed.id,
        url: parsed.url,
        title: previous?.title || favoriteName || fallback,
        linkTitle: previous?.linkTitle || favoriteName || fallback,
        name: previous?.name || favoriteName || "",
        muted: previous?.muted ?? true,
        volume: previous?.volume ?? 1
      });
    }
    return result;
  }

  // src/viewer/controllers/channels.js
  function create4(context) {
    const {
      tileMap,
      session,
      showNotice,
      saveState,
      applyLayout,
      updateChat,
      refreshChannelManager,
      syncSelection,
      updateLayoutToggle,
      isChannelVisibleInLayout,
      createTile,
      selectChannel,
      clearSyncState,
      clearAllSyncState,
      makeMainAudible,
      moveSelectedToFront,
      syncVolumeUI,
      createUI,
      refreshFavoriteList,
      refreshFavoriteOnlineStatus,
      applyFavoriteSnapshot
    } = context;
    const parseInput = CZSessionStore.parseInput, fetchChannelName = CZFavoritesStore.fetchChannelName;
    const safeTitle = (uid) => `CHZZK ${uid}`;
    const uidFromInput = (value) => parseInput(value)?.uid || null;
    const mediaTools2 = context.mediaTools;
    async function loadState() {
      await context.favorites.load();
      if (!session.ready) context.state = await CZSessionStore.read();
    }
    function addFromInput() {
      const ui = context.ui;
      const input = ui.querySelector("#uidInput");
      const parsed = parseInput(input.value);
      if (!parsed) {
        input.focus();
        input.classList.add("invalid");
        context.scope.timeout(() => input.classList.remove("invalid"), 500);
        return;
      }
      addChannel(parsed.uid, parsed);
      input.value = "";
      input.focus();
    }
    function addChannel(uid, parsed = { type: "live", id: uid, uid, url: `https://chzzk.naver.com/live/${encodeURIComponent(uid)}` }) {
      const state = context.state;
      if (state.channels.some((c) => c.uid === uid)) {
        selectChannel(uid);
        return;
      }
      const favorites = context.favorites.items;
      const favorite = parsed.type === "live" ? favorites.find((f) => f.uid === parsed.id) : null;
      const favoriteName = favorite?.name || favorite?.title || "";
      const channel = {
        uid,
        type: parsed.type,
        sourceId: parsed.id,
        url: parsed.url,
        title: favoriteName || (parsed.type === "video" ? `다시보기 ${parsed.id}` : safeTitle(parsed.id)),
        linkTitle: favoriteName || (parsed.type === "video" ? `다시보기 ${parsed.id}` : safeTitle(parsed.id)),
        name: favoriteName,
        muted: true,
        volume: 1
      };
      state.channels.push(channel);
      updateLayoutToggle();
      if (!state.selectedUid) {
        state.selectedUid = uid;
      }
      if (isChannelVisibleInLayout(channel.uid)) createTile(channel);
      refreshChannelManager();
      syncSelection();
      applyLayout();
      updateChat();
      saveState();
      resolveChannelName(channel);
    }
    function resolveChannelName(channel) {
      const uid = channel.uid;
      (channel.type === "video" ? CZChzzkApi.fetchVideoChannelName(channel.sourceId) : fetchChannelName(channel.sourceId || uid)).then(async (name) => {
        if (!name || context.scope.isDisposed) return;
        const state = context.state;
        const current = state.channels.find((c) => c.uid === uid);
        if (!current) return;
        current.name = name;
        current.title = name;
        const fav = context.favorites.items.find((f) => f.uid === uid);
        if (fav && (fav.name !== name || fav.title !== name)) {
          fav.name = name;
          fav.title = name;
          try {
            applyFavoriteSnapshot(await CZFavoritesStore.writeInfo({ [uid]: { name, title: name } }));
          } catch (error) {
            console.warn("방송 이름 저장 실패:", error);
          }
          refreshFavoriteList();
          refreshChannelManager();
        }
        if (context.scope.isDisposed) return;
        updateChat();
        const nameEl = tileMap.get(uid)?.querySelector(".tile-streamer-name");
        if (nameEl) nameEl.textContent = name;
        refreshChannelManager();
        syncVolumeUI();
        saveState();
      }).catch((error) => console.warn("방송 이름 조회 실패:", error));
    }
    function removeChannel(uid) {
      const state = context.state;
      if (mediaTools2.isRecording(uid)) {
        showNotice("녹화를 중지하고 결과를 확인한 뒤 방송을 삭제하세요.");
        return;
      }
      if (!state.channels.some((channel) => channel.uid === uid)) return;
      const selectedChanged = state.selectedUid === uid;
      const tile = tileMap.get(uid);
      tileMap.delete(uid);
      state.channels = state.channels.filter((c) => c.uid !== uid);
      const iframe = tile?.querySelector("iframe");
      if (tile) tile.style.display = "none";
      const released = releasePlayer(iframe, context.scope, uid);
      mediaTools2.detach(uid);
      clearSyncState(uid);
      released.then(() => tile?.remove());
      if (selectedChanged) {
        state.selectedUid = state.channels[0]?.uid || null;
        if (state.selectedUid && state.mainOnly) makeMainAudible();
      }
      applyLayout({ audio: false });
      if (selectedChanged) {
        syncSelection({ audio: state.mainOnly, chrome: false });
        updateChat();
      }
      saveState();
    }
    function clearAll() {
      const state = context.state;
      if (mediaTools2.hasRecordings()) {
        showNotice("녹화를 중지한 뒤 전체 삭제하세요.");
        return;
      }
      for (const [uid, tile] of tileMap) {
        const iframe = tile.querySelector("iframe");
        tile.style.display = "none";
        releasePlayer(iframe, context.scope, uid).then(() => tile.remove());
        mediaTools2.detach(uid);
      }
      tileMap.clear();
      clearAllSyncState();
      state.channels = [];
      state.selectedUid = null;
      refreshChannelManager();
      updateChat();
      applyLayout();
      saveState();
    }
    async function openMultiView(initialInput = "", initialInputs = []) {
      if (mediaTools2.hasRecordings() && initialInputs.length) throw Error("녹화를 중지한 뒤 방송 목록을 교체하세요.");
      await loadState();
      if (context.scope.isDisposed) return;
      const state = context.state, favorites = context.favorites.items;
      const hasPopupList = Array.isArray(initialInputs) && initialInputs.length > 0;
      const popupInputs = hasPopupList ? initialInputs : initialInput ? [initialInput] : [];
      if (hasPopupList) {
        state.channels = requestedChannels(popupInputs, state.channels, favorites);
      } else if (initialInput) {
        const uid = uidFromInput(initialInput);
        if (uid && !state.channels.some((c) => c.uid === uid)) {
          state.channels.push({ uid, title: safeTitle(uid), linkTitle: safeTitle(uid), name: "", muted: true, volume: 1 });
        }
      }
      if (!session.ready) state.channels.forEach((channel) => {
        channel.volume = 0.1;
        channel.muted = true;
      });
      if (!state.channels.some((c) => c.uid === state.selectedUid)) state.selectedUid = state.channels[0]?.uid || null;
      if (state.layout === "main-sub") moveSelectedToFront();
      for (const [uid, tile] of tileMap) {
        if (state.channels.some((c) => c.uid === uid)) continue;
        mediaTools2.detach(uid);
        tile.remove();
        tileMap.delete(uid);
        clearSyncState(uid);
      }
      saveState();
      createUI();
      refreshFavoriteList();
      refreshFavoriteOnlineStatus(false).catch(console.warn);
      state.channels.forEach(resolveChannelName);
      syncSelection();
      applyLayout();
      updateChat();
    }
    function addFavorite(favorite) {
      if (favorite && !context.state.channels.some((channel) => channel.uid === favorite.uid)) addChannel(favorite.uid, { type: "live", id: favorite.uid, uid: favorite.uid, url: `https://chzzk.naver.com/live/${encodeURIComponent(favorite.uid)}` });
    }
    return { addFromInput, addChannel, removeChannel, clearAll, resolveChannelName, open: openMultiView, addFavorite };
  }

  // src/viewer/controllers/session.ts
  function create5(context) {
    let tabId = null, ready = false, cancelSave = null;
    function save() {
      if (context.scope.isDisposed) return;
      cancelSave?.();
      cancelSave = null;
      try {
        if (!chrome?.runtime?.id || !chrome?.storage?.local) return;
        chrome.runtime.sendMessage({ type: "VIEWER_SAVE_STATE", tabId, state: CZSessionStore.normalize(context.state) }).then((result) => {
          if (!result?.ok) throw Error(result?.error || "상태 저장 응답 없음");
        }).catch((error) => console.warn("멀티뷰 상태 저장 실패:", error));
      } catch (error) {
        if (!String(error instanceof Error ? error.message : error).includes("Extension context invalidated")) console.warn("멀티뷰 상태 저장 실패:", error);
      }
    }
    function saveSoon() {
      if (context.scope.isDisposed) return;
      cancelSave?.();
      cancelSave = context.scope.timeout(save, 300);
    }
    async function register(siteMode) {
      tabId = siteMode ? (await chrome.runtime.sendMessage({ type: "SITE_VIEWER_TAB" }))?.tabId : (await chrome.tabs.getCurrent())?.id ?? null;
      const result = await chrome.runtime.sendMessage({ type: "VIEWER_REGISTER_SESSION", tabId });
      if (!result?.ok) throw Error(result?.error || "멀티뷰 저장 세션 등록 실패");
    }
    function receive(value, sender, reply) {
      if (!value || typeof value !== "object") return;
      const message = value;
      if (sender.id !== chrome.runtime.id || message.tabId !== tabId) return;
      if (message.type === "VIEWER_GET_STATE") {
        reply(ready ? { ok: true, state: CZSessionStore.normalize(context.state) } : { ok: false });
        return;
      }
      if (message.type !== "VIEWER_SET_INPUTS") return;
      if (!ready) {
        reply({ ok: false });
        return;
      }
      context.open(Array.isArray(message.initialInputs) ? message.initialInputs : []).then(() => reply({ ok: true })).catch((error) => reply({ ok: false, error: String(error) }));
      return true;
    }
    chrome.runtime.onMessage.addListener(receive);
    context.scope.add(() => chrome.runtime.onMessage.removeListener?.(receive));
    return { get tabId() {
      return tabId;
    }, get ready() {
      return ready;
    }, markReady() {
      ready = true;
    }, register, save, saveSoon };
  }

  // src/shared/favorite-item.js
  var escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  function favoriteDetails(favorite) {
    const name = escape(favorite.name || favorite.title || favorite.uid);
    if (!favorite.online) return `<span class="favorite-details favorite-offline"><span class="favorite-primary"><span class="favorite-name favorite-list-name" title="${name}">${name}</span><span class="favorite-offline-label">오프라인</span></span></span>`;
    const title = escape(favorite.online ? favorite.liveTitle || "방송 제목 확인 중" : "방송 종료");
    const category = escape(favorite.online ? favorite.category || "카테고리 없음" : "오프라인");
    const duration = escape(CZFavoritesStore.favoriteDuration(favorite));
    return `<span class="favorite-details"><span class="favorite-primary"><span class="favorite-name favorite-list-name" title="${name}">${name}</span><span class="favorite-title" title="${title}">${title}</span></span><span class="favorite-secondary"><span class="favorite-category favorite-list-category" title="${category}">${category}</span><span class="favorite-meta favorite-list-meta" title="방송 시간 (hh:mm:ss)">${duration}</span></span></span>`;
  }

  // src/viewer/controllers/favorites.js
  function create6(context) {
    const { scope, showNotice, refreshChannelManager, escapeHtml } = context;
    const addToListFromFavorite = (favorite) => context.addFavorite(favorite);
    let favorites = [], favoriteGroups = [], groupManager = null;
    function applyFavoriteSnapshot(snapshot) {
      favorites = snapshot.favorites;
      favoriteGroups = snapshot.groups;
    }
    function ensureFavoriteGroups() {
      applyFavoriteSnapshot(CZFavoritesStore.snapshot(favorites, favoriteGroups));
    }
    async function loadFavorites() {
      const snapshot = await CZFavoritesStore.read();
      favorites = snapshot.favorites;
      favoriteGroups = snapshot.groups;
    }
    const favoriteDuration = CZFavoritesStore.favoriteDuration;
    function updateFavoriteMeta() {
      const ui = context.ui;
      if (!ui) return;
      ui.querySelectorAll(".favorite-list-row").forEach((row) => {
        const fav = favorites.find((f) => f.uid === row.dataset.uid);
        const meta = row.querySelector(".favorite-list-meta");
        if (fav && meta) meta.textContent = favoriteDuration(fav);
      });
    }
    function favoriteItemsForGroup(group) {
      return CZFavoritesStore.itemsForGroup(favorites, group);
    }
    function refreshFavoriteList() {
      const ui = context.ui;
      if (!ui) return;
      ensureFavoriteGroups();
      const list = ui.querySelector("#favoriteList");
      if (!list) return;
      const displayGroups = [...favoriteGroups, ...favoriteItemsForGroup("").length ? [""] : []];
      list.innerHTML = displayGroups.map((group) => {
        const allItems = favoriteItemsForGroup(group);
        const items = CZGroupManager.visibleItems(group, allItems);
        const online = items.filter((f) => f.online);
        return `<details class="favorite-list-group" open data-group="${escapeHtml(group)}">
        <summary class="favorite-list-group-summary">
          <span class="favorite-list-group-name">${escapeHtml(group || "그룹 없음")}</span>
          <span class="favorite-list-group-count">(${allItems.length})</span>
          ${online.length ? `<button class="favorite-group-open-online" type="button" data-group="${escapeHtml(group)}">온라인 ${online.length}개 멀티뷰</button>` : ""}
        </summary>
        <div class="favorite-list-group-items">
          ${items.map((f) => `<div class="favorite-list-row ${f.online ? "online" : "offline"}" data-uid="${escapeHtml(f.uid)}">
            <span class="favorite-status-dot ${f.online ? "online" : ""}"></span>
            <button class="favorite-list-add" title="방송 추가">${favoriteDetails(f)}<span class="favorite-online-badge ${f.online ? "online" : "offline"}">${f.online ? "ONLINE" : "OFFLINE"}</span></button>
          </div>`).join("") || '<div class="favorite-list-empty">표시할 방송이 없습니다.</div>'}
        </div>
      </details>`;
      }).join("");
      CZGroupManager.decorate(ui);
      groupManager?.refreshActive();
      list.querySelectorAll(".favorite-list-add").forEach((btn) => btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const uid = btn.closest(".favorite-list-row")?.dataset.uid;
        if (!uid) return;
        const fav = favorites.find((f) => f.uid === uid);
        addToListFromFavorite(fav);
        ui.querySelector("#favoriteManager")?.removeAttribute("open");
      }));
      list.querySelectorAll(".favorite-group-open-online").forEach((btn) => btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        favoriteItemsForGroup(btn.dataset.group).filter((f) => f.online).forEach((f) => addToListFromFavorite(f));
      }));
    }
    async function saveFavorites() {
      applyFavoriteSnapshot(CZFavoritesStore.snapshot(favorites, favoriteGroups));
      try {
        await CZFavoritesStore.write(favorites, favoriteGroups);
        return true;
      } catch (error) {
        if (!isExtensionContextInvalidated(error)) throw error;
        showNotice("확장 연결이 끊겨 변경은 현재 화면에만 적용됩니다. 저장·다른 화면 동기화는 사용할 수 없습니다.");
        return false;
      }
    }
    const fetchFavoriteLive = CZChzzkApi.fetchFavoriteInfo;
    function isExtensionContextInvalidated(error) {
      return String(error?.message || error).includes("Extension context invalidated");
    }
    let favoriteRefreshInFlight = null;
    function refreshFavoriteOnlineStatus(...args) {
      if (favoriteRefreshInFlight) return favoriteRefreshInFlight;
      favoriteRefreshInFlight = performFavoriteOnlineRefresh(...args).finally(() => {
        favoriteRefreshInFlight = null;
      });
      return favoriteRefreshInFlight;
    }
    async function performFavoriteOnlineRefresh(notify = true, { persist = true } = {}) {
      if (!favorites.length) return;
      const uids = favorites.map((f) => f.uid);
      const results = await CZChzzkApi.parallelMap(uids, (uid) => fetchFavoriteLive(uid, { throwOnError: true }));
      if (scope.isDisposed) return;
      const updates = Object.fromEntries(uids.map((uid, i) => [uid, results[i]]));
      favorites = CZFavoritesStore.mergeInfo(favorites, updates);
      if (persist) {
        try {
          applyFavoriteSnapshot(await CZFavoritesStore.writeInfo(updates));
        } catch (error) {
          if (!isExtensionContextInvalidated(error)) throw error;
          persist = false;
        }
      }
      if (scope.isDisposed) return;
      refreshFavoriteList();
      if (notify) showNotice(persist ? "즐겨찾기 온라인 상태를 갱신했습니다." : "현재 화면의 온라인 상태를 갱신했습니다. 확장 연결이 끊겨 저장·다른 화면 동기화는 사용할 수 없습니다.");
    }
    function isFavorite(uid) {
      return favorites.some((f) => f.uid === uid);
    }
    function toggleFavorite(uid, title = uid) {
      if (isFavorite(uid)) favorites = favorites.filter((f) => f.uid !== uid);
      else {
        const nextOrder = favorites.reduce((max, f) => Math.max(max, Number(f.order) || 0), 0) + 1;
        favorites.push({ uid, name: title || uid, title: title || uid, group: "", groups: [], online: false, openAt: null, category: "", order: nextOrder });
      }
      ensureFavoriteGroups();
      saveFavorites().catch(console.warn);
      refreshFavoriteList();
      refreshChannelManager();
    }
    function bind4() {
      const ui = context.ui;
      groupManager = CZGroupManager.attach({
        root: ui,
        getActiveChannels: () => context.state.channels,
        onSaved: (snapshot) => {
          applyFavoriteSnapshot(snapshot);
          refreshFavoriteList();
          refreshChannelManager();
        },
        onAdd: (channel) => addToListFromFavorite(channel),
        onOpen: (kind) => {
          for (const id of ["syncManager", "volumeManager", "channelManager"]) ui.querySelector(`#${id}`)?.removeAttribute("open");
          if (kind === "following") ui.querySelector("#favoriteManager").removeAttribute("open");
        }
      });
      ui.querySelector("#followingManager").addEventListener("toggle", () => {
        if (ui.querySelector("#followingManager").open) ui.querySelector("#favoriteManager").removeAttribute("open");
      });
      ui.querySelector("#favoriteManager").addEventListener("toggle", () => {
        if (ui.querySelector("#favoriteManager").open) ui.querySelector("#followingManager").removeAttribute("open");
      });
      ui.querySelector("#favoriteManageGroups").addEventListener("click", () => groupManager.open().catch((error) => showNotice(error.message)));
      let syncPending = false;
      scope.add(CZFavoritesStore.subscribe(() => {
        if (syncPending) return;
        syncPending = true;
        queueMicrotask(async () => {
          syncPending = false;
          if (scope.isDisposed) return;
          try {
            await loadFavorites();
            if (scope.isDisposed) return;
            refreshFavoriteList();
            if (!scope.isDisposed) groupManager.sync();
          } catch (err) {
            console.warn("즐겨찾기 동기화 실패:", err);
          }
        });
      }));
      ui.querySelector("#favoriteRefresh").addEventListener("click", async () => {
        const btn = ui.querySelector("#favoriteRefresh");
        btn.disabled = true;
        let persist = true;
        try {
          try {
            await loadFavorites();
          } catch (error) {
            if (!isExtensionContextInvalidated(error)) throw error;
            persist = false;
          }
          refreshFavoriteList();
          if (!favorites.length) {
            showNotice(persist ? "새로고침할 즐겨찾기 방송이 없습니다." : "확장 연결이 끊겼으며 현재 화면에 조회할 즐겨찾기가 없습니다.");
            return;
          }
          await refreshFavoriteOnlineStatus(true, { persist });
        } catch (error) {
          console.error("즐겨찾기 새로고침 실패:", error);
          showNotice(persist ? "즐겨찾기 새로고침에 실패했습니다. 기존 표시 상태를 유지합니다." : "확장 연결이 끊긴 상태에서 방송 상태 조회도 실패했습니다. 기존 표시 상태를 유지합니다.");
        } finally {
          if (btn) btn.disabled = false;
        }
      });
      scope.interval(updateFavoriteMeta, 1e3);
      scope.interval(() => {
        if (favoriteRefreshInFlight || ui.querySelector('[data-dragging="true"]')) return;
        refreshFavoriteOnlineStatus(false).catch((error) => console.warn("즐겨찾기 자동 상태 조회 실패:", error));
      }, 3e4);
    }
    return {
      get items() {
        return favorites;
      },
      get groups() {
        return favoriteGroups;
      },
      load: loadFavorites,
      apply: applyFavoriteSnapshot,
      refresh: refreshFavoriteList,
      refreshOnline: refreshFavoriteOnlineStatus,
      isFavorite,
      toggle: toggleFavorite,
      bind: bind4,
      refreshActive() {
        groupManager?.refreshActive();
      }
    };
  }

  // src/viewer/controllers/volume-panel.js
  function create7(context) {
    const { displayChannelName, escapeHtml } = context;
    const clamp01 = (value) => context.audio.clamp01(value);
    const isForcedMuted = (channel) => context.audio.isForcedMuted(channel);
    const setTileVolume = (...args) => context.audio.setTileVolume(...args);
    const toggleTileMute = (...args) => context.audio.toggleTileMute(...args);
    let volumeListSig = "", activeRange = null;
    const ICON_SPEAKER = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9H3z"/><path d="M15.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    const ICON_SPEAKER_MUTED = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9H3z"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    function bindRangeDrag(input) {
      const start = () => {
        activeRange = input;
      };
      const end = () => {
        if (activeRange === input) activeRange = null;
        syncVolumeUI();
      };
      input.addEventListener("pointerdown", start);
      input.addEventListener("change", end);
      input.addEventListener("pointerup", end);
      input.addEventListener("pointercancel", end);
      input.addEventListener("blur", end);
    }
    function buildVolumeList() {
      const { ui, state } = context;
      const list = ui?.querySelector("#tileVolumeList");
      if (!list) return null;
      const sig = state.channels.map((c) => `${c.uid}\0${displayChannelName(c)}`).join("\n");
      if (sig === volumeListSig && (list.children.length > 0 || !state.channels.length)) return list;
      volumeListSig = sig;
      activeRange = null;
      if (!state.channels.length) {
        list.innerHTML = '<div class="volume-empty">방송을 추가하면 개별 볼륨을 조절할 수 있습니다.</div>';
        return list;
      }
      list.innerHTML = state.channels.map((c) => `
      <div class="tile-volume-row" data-uid="${escapeHtml(c.uid)}">
        <div class="tile-volume-top">
          <span class="tile-volume-name">${escapeHtml(displayChannelName(c))}</span>
          <output></output>
        </div>
        <div class="volume-slider-line"><button type="button" class="tile-mute-btn" title="음소거"></button><input type="range" min="0" max="100" step="1" value="100"></div>
      </div>`).join("");
      list.querySelectorAll(".tile-volume-row").forEach((row) => {
        const uid = row.dataset.uid;
        const input = row.querySelector("input");
        input.addEventListener("input", () => setTileVolume(uid, Number(input.value) / 100));
        bindRangeDrag(input);
        row.querySelector(".tile-mute-btn").addEventListener("click", (e) => {
          e.preventDefault();
          toggleTileMute(uid);
        });
      });
      return list;
    }
    function syncVolumeUI() {
      const { ui, state } = context;
      if (!ui) return;
      const master = ui.querySelector("#masterVolume");
      const masterValue = ui.querySelector("#masterVolumeValue");
      const mainCheck = ui.querySelector("#mainOnlyCheck");
      const masterPct = Math.round(clamp01(state.masterVolume ?? 1) * 100);
      const masterMuteBtn = ui.querySelector("#masterMuteBtn");
      if (master && activeRange !== master) master.value = String(masterPct);
      if (masterValue) masterValue.textContent = `${masterPct}%`;
      if (masterMuteBtn) {
        const muted = masterPct <= 0;
        masterMuteBtn.innerHTML = muted ? ICON_SPEAKER_MUTED : ICON_SPEAKER;
        masterMuteBtn.title = muted ? "전체 음소거 해제" : "전체 음소거";
        masterMuteBtn.classList.toggle("is-muted", muted);
      }
      if (mainCheck) mainCheck.checked = state.mainOnly === true;
      const list = buildVolumeList();
      if (!list) return;
      list.querySelectorAll(".tile-volume-row").forEach((row) => {
        const channel = state.channels.find((c) => c.uid === row.dataset.uid);
        if (!channel) return;
        const pct = Math.round(clamp01(channel.volume ?? 1) * 100);
        const input = row.querySelector("input");
        const output = row.querySelector("output");
        const muteBtn = row.querySelector(".tile-mute-btn");
        const ownMuted = channel.muted === true || pct <= 0;
        const forced = isForcedMuted(channel);
        if (input && activeRange !== input) input.value = String(pct);
        if (output) output.textContent = ownMuted ? "음소거" : `${pct}%`;
        if (muteBtn) {
          const html2 = ownMuted ? ICON_SPEAKER_MUTED : ICON_SPEAKER;
          if (muteBtn.dataset.state !== (ownMuted ? "m" : "u")) {
            muteBtn.innerHTML = html2;
            muteBtn.dataset.state = ownMuted ? "m" : "u";
          }
          muteBtn.classList.toggle("is-muted", ownMuted);
          muteBtn.title = ownMuted ? "음소거 해제" : "음소거";
        }
        row.classList.toggle("is-forced", forced && !ownMuted);
        row.title = forced && !ownMuted ? clamp01(state.masterVolume ?? 1) <= 0 ? "전체 볼륨이 0이라 소리가 나지 않습니다." : "메인만 듣기로 인해 음소거 중입니다." : "";
      });
    }
    function refreshVolumeManager() {
      syncVolumeUI();
    }
    function bind4() {
      const ui = context.ui, master = ui.querySelector("#masterVolume");
      master.addEventListener("input", (event) => context.audio.setMasterVolume(Number(event.target.value) / 100));
      bindRangeDrag(master);
      ui.querySelector("#mainOnlyCheck").addEventListener("change", (event) => context.audio.setMainOnly(event.target.checked));
      ui.querySelector("#masterMuteBtn").addEventListener("click", (event) => {
        event.preventDefault();
        context.audio.toggleMasterMute();
      });
    }
    return { bind: bind4, sync: syncVolumeUI, refresh: refreshVolumeManager };
  }

  // src/viewer/controllers/channel-list.js
  function create8(context) {
    const { scheduleSyncRender, escapeHtml, displayChannelName, isFavorite, toggleFavorite, removeChannel } = context;
    function refreshChannelManager() {
      const { ui, state } = context;
      if (!ui) return;
      context.refreshActive();
      scheduleSyncRender();
      const list = ui.querySelector("#channelList");
      if (!list) return;
      list.innerHTML = state.channels.map((channel, index) => `
      <div class="channel-list-row" data-uid="${escapeHtml(channel.uid)}">
        <div class="channel-list-select">
          <span class="channel-list-index ${channel.uid === state.selectedUid ? "is-main" : ""}" ${channel.uid === state.selectedUid ? 'aria-label="현재 메인 방송" title="현재 메인 방송"' : ""}>${index + 1}</span>
          <span class="channel-list-name">${escapeHtml(displayChannelName(channel))}</span>
        </div>
        <button class="channel-list-favorite" title="즐겨찾기 토글">${isFavorite(channel.uid) ? "★" : "☆"}</button>
        <button class="channel-list-remove" title="방송 삭제">✕</button>
      </div>`).join("");
      list.querySelectorAll(".channel-list-favorite").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const uid = btn.closest(".channel-list-row")?.dataset.uid;
          const channel = context.state.channels.find((c) => c.uid === uid);
          if (!uid) return;
          toggleFavorite(uid, displayChannelName(channel) || uid);
          refreshChannelManager();
        });
      });
      list.querySelectorAll(".channel-list-remove").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const uid = btn.closest(".channel-list-row")?.dataset.uid;
          if (uid) removeChannel(uid);
        });
      });
    }
    return { refresh: refreshChannelManager };
  }

  // src/viewer/viewer.js
  (() => {
    if (window.top !== window) return;
    if (window.__CHZZK_MULTIVIEW_PAGE_LOADED__) return;
    window.__CHZZK_MULTIVIEW_PAGE_LOADED__ = true;
    const scope = new ResourceScope();
    const ROOT_ID = "__chzzk_multiview_v09__";
    const DEFAULT_STATE = CZSessionStore.DEFAULT_STATE;
    let state = { ...DEFAULT_STATE };
    let ui = null;
    let videoGrid = null;
    let chatPanel = null;
    let chatFrame = null;
    let importantChat = null;
    let tileMap = /* @__PURE__ */ new Map();
    let dragUid = null;
    function displayChannelName(channel) {
      return channel?.name || (channel?.title && !channel.title.startsWith("CHZZK ") ? channel.title : channel?.uid || "");
    }
    const session = create5({ get state() {
      return state;
    }, scope, open: (inputs) => openMultiView("", inputs) });
    function saveState() {
      session.save();
    }
    function saveStateSoon() {
      session.saveSoon();
    }
    const shell = create3({
      get state() {
        return state;
      },
      get ui() {
        return ui;
      },
      scope,
      tileMap,
      saveState,
      applyLayout: (...args) => applyLayout(...args),
      updateChat: (...args) => updateChat(...args),
      resizeFixedAspectGrid: (...args) => resizeFixedAspectGrid(...args)
    });
    const { applyTileLock, setScreenLock, toggleScreenLock, toggleToolbar, updateToolbarToggleUI, setChatSide, toggleChatSide, setChatOpen, toggleChat, showNotice } = shell;
    function createUI() {
      const mounted = mount({ rootId: ROOT_ID, scope, siteMode: !!globalThis.CZ_SITE_VIEWER });
      if (!mounted) return;
      ({ ui, videoGrid, chatPanel } = mounted);
      mediaTools2.bindSettings();
      importantChat = importantChatPanel.create({ chatPanel, enabledControl: ui.querySelector("#importantChatEnabled"), getFrame: () => chatFrame, getState: () => state, notify: showNotice });
      scope.add(() => importantChat.dispose());
      scope.frame(() => {
        mvResizeObserver.observe(videoGrid);
        mvResizeObserver.observe(ui);
      });
      bind2({
        mediaTools: mediaTools2,
        get state() {
          return state;
        },
        ui,
        addFromInput,
        clearAll,
        favoriteController,
        toggleToolbar,
        toggleChat,
        toggleChatSide,
        toggleScreenLock,
        scope,
        saveState,
        syncShortcutSettings,
        importantChat,
        powerDiagnostics: powerDiagnostics2,
        volumePanel,
        updateChat,
        showNotice,
        renderSyncUI,
        resetAllSync,
        adjustSync,
        resetSync,
        moveSelectedToFront,
        applyLayout,
        updateLayoutToggle,
        refreshFavoriteList,
        refreshChannelManager,
        setChatOpen,
        setChatSide,
        setScreenLock,
        updateToolbarToggleUI,
        syncVolumeUI
      });
    }
    const favoriteController = create6({ scope, get ui() {
      return ui;
    }, get state() {
      return state;
    }, showNotice, refreshChannelManager, escapeHtml, addFavorite: addToListFromFavorite });
    const volumePanel = create7({ get ui() {
      return ui;
    }, get state() {
      return state;
    }, get audio() {
      return audio2;
    }, displayChannelName, escapeHtml });
    const channelList = create8({
      get ui() {
        return ui;
      },
      get state() {
        return state;
      },
      scheduleSyncRender: (...args) => scheduleSyncRender(...args),
      escapeHtml,
      displayChannelName,
      refreshActive: () => favoriteController.refreshActive(),
      isFavorite: (uid) => favoriteController.isFavorite(uid),
      toggleFavorite: (...args) => favoriteController.toggle(...args),
      removeChannel
    });
    function applyFavoriteSnapshot(snapshot) {
      favoriteController.apply(snapshot);
    }
    function refreshFavoriteList() {
      favoriteController.refresh();
    }
    function refreshFavoriteOnlineStatus(...args) {
      return favoriteController.refreshOnline(...args);
    }
    function refreshChannelManager() {
      channelList.refresh();
    }
    function syncVolumeUI() {
      volumePanel.sync();
    }
    function refreshVolumeManager() {
      volumePanel.refresh();
    }
    const { isChannelVisibleInLayout, createTile, moveSelectedToFront, selectChannel, syncSelection } = players.create({ scope, get mediaTools() {
      return mediaTools2;
    }, get state() {
      return state;
    }, get videoGrid() {
      return videoGrid;
    }, get dragUid() {
      return dragUid;
    }, set dragUid(value) {
      dragUid = value;
    }, tileMap, escapeHtml: (...args) => escapeHtml(...args), displayChannelName: (...args) => displayChannelName(...args), removeChannel: (...args) => removeChannel(...args), showNotice: (...args) => showNotice(...args), applyLayout: (...args) => applyLayout(...args), updateChat: (...args) => updateChat(...args), refreshChannelManager: (...args) => refreshChannelManager(...args), saveState: (...args) => saveState(...args), applyTileLock: (...args) => applyTileLock(...args), syncVolumeUI: (...args) => syncVolumeUI(...args), clearSyncState: (...args) => clearSyncState(...args), sendTileVolume: (...args) => sendTileVolume(...args), makeMainAudible: (...args) => makeMainAudible(...args) });
    let unmuteRequest = null;
    function ensureViewerAudible() {
      if (unmuteRequest) return;
      unmuteRequest = chrome.runtime.sendMessage({ type: "UNMUTE_VIEWER_TAB", tabId: session.tabId }).then((result) => {
        if (!result?.ok) showNotice("브라우저 탭 음소거 해제 실패: " + (result?.error || "탭 상태를 확인해주세요."));
      }).catch((error) => showNotice("탭 음소거 상태 확인 실패: " + error.message)).finally(() => {
        unmuteRequest = null;
      });
    }
    const audio2 = audio.create({ ensureAudible: ensureViewerAudible, get state() {
      return state;
    }, tileMap, syncVolumeUI, saveStateSoon, saveState });
    const { sendTileVolume, makeMainAudible, receiveVideoState } = audio2;
    const { externalSeek, adjustSync, resetSync, resetAllSync, clearSyncState, clearAllSyncState, handleSyncResult, handleSyncState, scheduleSyncRender, renderSyncUI } = sync.create({ get state() {
      return state;
    }, get ui() {
      return ui;
    }, tileMap, showNotice, escapeHtml, displayChannelName });
    function syncShortcutSettings() {
      ui.dataset.chatTimestamps = String(state.chatTimestamps === true);
      ui.dataset.rewindBar = String(state.rewindBar !== false);
      CZMessages.postToPlayer(chatFrame, { source: "chzzk-multiview", type: "CHAT_TIMESTAMP_CONFIG", enabled: state.chatTimestamps === true });
      CZMessages.postToPlayer(chatFrame, { source: "chzzk-multiview", type: "MEDIA_SHORTCUTS", enabled: state.shortcutsEnabled !== false });
      for (const tile of tileMap.values()) {
        CZMessages.postToPlayer(tile.querySelector("iframe"), { source: "chzzk-multiview", type: "PLAYER_OPTIONS", autoWide: state.autoWide !== false });
        CZMessages.postToPlayer(tile.querySelector("iframe"), { source: "chzzk-multiview", type: "MEDIA_SHORTCUTS", enabled: state.shortcutsEnabled !== false });
        CZMessages.postToPlayer(tile.querySelector("iframe"), { source: "chzzk-multiview", type: "POWER_REWARDS_CONFIG", enabled: state.powerRewards === true });
      }
    }
    function handleShortcut(key) {
      if (state.shortcutsEnabled === false) return;
      if (["f", "v"].includes(key)) {
        const collapsed = shell.collapsed;
        if (collapsed) toggleToolbar();
        const panel = ui.querySelector(key === "f" ? "#favoriteManager" : "#volumeManager");
        panel.open = collapsed || !panel.open;
        if (panel.open) ui.querySelector("#settingsManager").removeAttribute("open");
      } else if (key === "h") toggleScreenLock();
      else if (key === "b") toggleToolbar();
      else if (key === "c") toggleChat();
      else if (key === "g") ui.querySelector(`.layout-toggle-btn[data-layout="${state.layout === "grid" ? "main-sub" : "grid"}"]`).click();
    }
    const powerDiagnostics2 = powerDiagnostics.create({ get state() {
      return state;
    }, get ui() {
      return ui;
    }, tileMap });
    const mediaTools2 = mediaTools.create({ get shortcutsEnabled() {
      return state.shortcutsEnabled !== false;
    }, onShortcut: handleShortcut, get state() {
      return state;
    }, get ui() {
      return ui;
    }, tileMap, showNotice, adjustSync, externalSeek });
    scope.add(() => mediaTools2.dispose());
    bind3({
      scope,
      tileMap,
      powerDiagnostics: powerDiagnostics2,
      clearSyncState,
      sendTileVolume,
      mediaTools: mediaTools2,
      receiveVideoState,
      handleSyncState,
      handleSyncResult,
      get state() {
        return state;
      },
      get chatFrame() {
        return chatFrame;
      },
      get importantChat() {
        return importantChat;
      }
    });
    const { updateLayoutToggle, applyLayout, resizeFixedAspectGrid } = create2({
      get state() {
        return state;
      },
      get ui() {
        return ui;
      },
      get videoGrid() {
        return videoGrid;
      },
      tileMap,
      scope,
      onRemove: (uid) => mediaTools2.detach(uid),
      createTile,
      sendTileVolume,
      applyTileLock,
      refreshChannelManager,
      refreshVolumeManager
    });
    const { updateChat } = chat.create({ onUpdated: () => importantChat?.sync(), get state() {
      return state;
    }, get chatPanel() {
      return chatPanel;
    }, get chatFrame() {
      return chatFrame;
    }, set chatFrame(value) {
      chatFrame = value;
    } });
    function escapeHtml(value) {
      return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
    }
    const channels = create4({
      get state() {
        return state;
      },
      set state(value) {
        state = value;
      },
      get ui() {
        return ui;
      },
      scope,
      tileMap,
      session,
      mediaTools: mediaTools2,
      favorites: favoriteController,
      reconcileAudio: audio2.reconcile,
      showNotice,
      saveState,
      applyLayout,
      updateChat,
      refreshChannelManager,
      syncSelection,
      updateLayoutToggle,
      isChannelVisibleInLayout,
      createTile,
      selectChannel,
      clearSyncState,
      clearAllSyncState,
      makeMainAudible,
      moveSelectedToFront,
      syncVolumeUI,
      createUI,
      refreshFavoriteList,
      refreshFavoriteOnlineStatus,
      applyFavoriteSnapshot
    });
    function addFromInput() {
      channels.addFromInput();
    }
    function removeChannel(uid) {
      channels.removeChannel(uid);
    }
    function clearAll() {
      channels.clearAll();
    }
    function addToListFromFavorite(favorite) {
      channels.addFavorite(favorite);
    }
    function openMultiView(...args) {
      return channels.open(...args);
    }
    const boot = async () => {
      await session.register(!!globalThis.CZ_SITE_VIEWER);
      const query = new URL(location.href).searchParams;
      let inputs = [];
      if (!globalThis.CZ_SITE_VIEWER && query.has("inputs")) inputs = JSON.parse(query.get("inputs"));
      await chrome.runtime.sendMessage({ type: "COOKIE_BRIDGE_INIT" });
      await openMultiView("", Array.isArray(inputs) ? inputs : []);
      if (!globalThis.CZ_SITE_VIEWER) history.replaceState(null, "", location.pathname);
      session.markReady();
      if (!globalThis.CZ_SITE_VIEWER) document.body.classList.add("ready");
    };
    boot().catch((error) => {
      console.error(error);
      scope.dispose();
      document.getElementById(ROOT_ID)?.remove();
      if (document.getElementById("startupStatus")) document.getElementById("startupStatus").textContent = "멀티뷰를 열지 못했습니다. 확장을 다시 로드한 뒤 페이지를 새로고침해주세요.";
    });
    scope.listen(window, "pagehide", (event) => {
      saveState();
      if (!event.persisted) scope.dispose();
    });
    const scheduleGridResize = () => {
      resizeFixedAspectGrid();
    };
    const mvResizeObserver = new ResizeObserver(scheduleGridResize);
    scope.observe(mvResizeObserver);
    scope.listen(window, "resize", scheduleGridResize, { passive: true });
    if (window.visualViewport) {
      scope.listen(window.visualViewport, "resize", scheduleGridResize, { passive: true });
    }
  })();
})();
