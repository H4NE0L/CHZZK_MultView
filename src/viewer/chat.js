export const chat = {create(context) {
  function releaseChat() {
    const frame = context.chatFrame;
    context.chatFrame = null;
    if (frame) {
      frame.onload = null;
      frame.dataset.playerReady = 'false';
      frame.src = 'about:blank';
      frame.remove();
    }
    context.chatPanel.querySelector('.chat-frame-wrap').replaceChildren();
    context.onUpdated?.();
  }
  function updateChat() {
    const requestedUid = context.state.chatUid || context.state.selectedUid;
    let selected = context.state.channels.find(c => c.uid === requestedUid);
    if(!selected && context.state.selectedUid){
      selected=context.state.channels.find(c=>c.uid===context.state.selectedUid);
      context.state.chatUid=selected?.uid||null;
    }
    const uid = selected?.uid || null;
    const targetSelect=context.chatPanel.querySelector('#chatTargetSelect');
    if(targetSelect){
      const options=context.state.channels.map(channel=>({uid:channel.uid,label:channel.name||channel.title||channel.uid}));
      targetSelect.replaceChildren(...options.map(option=>{const node=document.createElement('option');node.value=option.uid;node.textContent=option.label;return node;}));
      targetSelect.value=uid||'';
      targetSelect.disabled=options.length===0;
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
            source: "chzzk-multiview", type: "SET_CHAT_MODE", visible: true
          });
        } catch (_) {}
      };
    }

    const channel = selected;
    const timestampQuery=context.state.chatTimestamps===true?'&cz_timestamps=1':'';
    const target = channel?.type === "video"
      ? `${channel.url}${channel.url.includes("?") ? "&" : "?"}multiview=chat${timestampQuery}`
      : `https://chzzk.naver.com/live/${encodeURIComponent(channel?.sourceId || uid)}/chat?multiview=1${timestampQuery}`;

    // Only reload chat when the selected channel changes.
    if (context.chatFrame.dataset.uid !== uid) {
      console.info("[CZ-CHAT] 채팅 프레임 연결", {uid});
      context.chatFrame.dataset.uid = uid;
      context.chatFrame.dataset.playerReady = 'false';
      context.chatFrame.src = target;

    }
    context.onUpdated?.();
  }

  return {updateChat};
}};
