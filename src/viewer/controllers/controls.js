import {bind as bindSettings} from '../settings';
export function bind(context) {
  const {ui,mediaTools,addFromInput,clearAll,favoriteController,toggleToolbar,toggleChat,toggleChatSide,toggleScreenLock,scope,saveState,syncShortcutSettings,
    importantChat,powerDiagnostics,volumePanel,showNotice,renderSyncUI,resetAllSync,adjustSync,resetSync,moveSelectedToFront,applyLayout,
    updateLayoutToggle,refreshFavoriteList,refreshChannelManager,setChatOpen,setChatSide,setScreenLock,updateToolbarToggleUI,syncVolumeUI}=context;
    ui.querySelector("#addBtn").addEventListener("click", addFromInput);
    ui.querySelector("#clearBtn").addEventListener("click", clearAll);
    favoriteController.bind();

    ui.querySelector("#collapseBtn").addEventListener("click", toggleToolbar);
    ui.querySelector("#chatToggleBtn").addEventListener("click", toggleChat);
    ui.querySelector("#chatSideBtn").addEventListener("click", toggleChatSide);
    ui.querySelector("#chatTargetSelect").addEventListener("change",event=>{
      context.state.chatUid=event.target.value||context.state.selectedUid;
      const channel=context.state.channels.find(item=>item.uid===context.state.chatUid);
      console.info("[CZ-CHAT] 채팅 대상 변경", {uid:context.state.chatUid});
      context.updateChat?.();
      importantChat.sync(true);
      saveState();
      showNotice("채팅 대상: "+(channel?.name||channel?.title||context.state.chatUid));
    });
    ui.querySelector("#chatSettingsBtn").addEventListener("click",()=>importantChat.openSettings('native'));
    ui.querySelector("#chatOpenChannelBtn").addEventListener("click",()=>{
      const uid=context.state.chatUid||context.state.selectedUid;
      const channel=context.state.channels.find(item=>item.uid===uid);
      if(!channel)return;
      const url=channel.type==="video"?channel.url:`https://chzzk.naver.com/live/${encodeURIComponent(channel.sourceId||channel.uid)}`;
      window.open(url,"_blank","noopener");
      console.info("[CZ-CHAT] 대상 방송 새 창 열기", {uid});
    });
    ui.querySelector("#refreshTilesBtn").addEventListener("click",()=>{
      if(mediaTools.hasRecordings()){showNotice("녹화 중에는 타일을 새로고침할 수 없습니다. 녹화를 종료한 뒤 다시 시도해주세요.");return;}
      const frames=[...ui.querySelectorAll("#videoGrid .video-tile iframe")].filter(frame=>frame.src&&frame.src!=="about:blank");
      if(!frames.length){showNotice("새로고침할 방송 타일이 없습니다.");return;}
      console.info("[CZ-MULTIVIEW] 전체 타일 새로고침 시작", {count:frames.length});
      for(const frame of frames){
        const src=frame.src;
        frame.dataset.playerReady="false";
        frame.src=src;
      }
      console.info("[CZ-MULTIVIEW] 전체 타일 새로고침 요청 완료", {count:frames.length});
      showNotice(frames.length+"개 방송 타일 새로고침을 요청했습니다.");
    });
    ui.querySelector("#screenLockBtn").addEventListener("click", toggleScreenLock);
    bindSettings({root:ui,get state(){return context.state;},scope,save:saveState,syncShortcuts:syncShortcutSettings,openPowerDiagnostics:()=>powerDiagnostics.open()});
    volumePanel.bind();

    // Only one of the sync / volume panels is open at a time (both are right-aligned).
    ui.querySelector("#syncManager").addEventListener("toggle", e => {
      if (!e.target.open) return;
      ui.querySelector("#volumeManager")?.removeAttribute("open");
      renderSyncUI();
    });
    ui.querySelector("#volumeManager").addEventListener("toggle", e => {
      if (e.target.open) ui.querySelector("#syncManager")?.removeAttribute("open");
    });
    ui.querySelector("#syncLatestAll").addEventListener("click",()=>context.state.channels.forEach(channel=>adjustSync(channel.uid,"latest")));
    ui.querySelector("#syncResetAll").addEventListener("click", resetAllSync);
    ui.querySelector("#syncList").addEventListener("click", e => {
      const btn = e.target.closest("button");
      const uid = btn?.closest(".sync-row")?.dataset.uid;
      if (!btn || !uid || btn.disabled) return;
      if (btn.dataset.latest !== undefined) adjustSync(uid,"latest");
      else if (btn.dataset.step) adjustSync(uid, Number(btn.dataset.step));
      else if (btn.dataset.reset !== undefined) resetSync(uid);
    });

    ui.querySelector("#uidInput").addEventListener("keydown", e => {
      if (e.key === "Enter") addFromInput();
    });

    ui.querySelectorAll(".layout-toggle-btn").forEach(button => {
      button.addEventListener("click", () => {
        const state=context.state;
        const nextLayout = button.dataset.layout;
        if (!["grid", "main-sub"].includes(nextLayout)) return;
        if (state.layout === nextLayout) return;
        const proposed=nextLayout==='main-sub'?[...state.channels.filter(channel=>channel.uid===state.selectedUid),...state.channels.filter(channel=>channel.uid!==state.selectedUid)]:state.channels;
        if(!mediaTools.canDisplay(proposed,nextLayout))return;
        state.layout = nextLayout;
        // The raid view always shows the current main broadcast in the big slot.
        if (nextLayout === "main-sub") moveSelectedToFront();
        applyLayout();
        saveState();
      });
    });

    const state=context.state;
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
