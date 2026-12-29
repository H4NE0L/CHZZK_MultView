import {readableChatColor} from './chat-colors';
import {create as createRenderer} from './chat-renderer';
import {ResourceScope} from '../shared/runtime/scope';
export const importantChatPanel = {create({chatPanel,enabledControl,getFrame,getState,notify}) {
  const scope=new ResourceScope(),model=CZImportantChat.create(),configured=new WeakMap(),presented=new WeakMap();
  const owners=new Map(),statsByChannel=new Map(),receivedByChannel=new Map(),unreadByChannel=new Map(),latestByChannel=new Map();
  let globalSettings={enabled:true,streamers:true,managers:true,partners:true},channelSettings={},filter=CZImportantChat.settings(),ready=false,globalSince=Date.now();
  const channelSince=new Map();
  const sinceFor=uid=>Math.max(globalSince,channelSince.get(uid)||0);
  const HEIGHT_KEY='chzzkImportantChatHeightV1',GLOBAL_KEY=CZImportantChat.GLOBAL_KEY,CHANNEL_KEY=CZImportantChat.CHANNEL_KEY;
  let desiredHeight=200,drag=null,expanded=false;
  const panel=document.createElement('section');panel.className='important-chat-panel';panel.setAttribute('aria-label','주요 채팅');panel.dataset.collapsed='true';
  panel.innerHTML='<header class="ic-heading"><span class="ic-summary" role="button" tabindex="0" aria-label="주요 채팅 모아보기 펼치기" aria-controls="cz-collected-chat-body" aria-keyshortcuts="Enter Space" aria-expanded="false"></span></header><div id="cz-collected-chat-body" class="ic-body"><div class="ic-list" tabindex="0" role="region" aria-label="수집된 채팅 목록"></div></div><div class="ic-resizer" role="separator" aria-label="주요 채팅 영역 높이" aria-orientation="horizontal" aria-keyshortcuts="ArrowUp ArrowDown Home End" tabindex="0"></div><dialog class="ic-dialog" aria-labelledby="icSettingsTitle"><header><strong id="icSettingsTitle">채팅 설정</strong><button class="ic-settings-close" type="button" aria-label="채팅 설정 닫기">✕</button></header><div class="ic-settings"><div class="ic-settings-tabs" role="tablist" aria-label="채팅 설정 대상"><button type="button" class="ic-tab" id="icNativeTab" role="tab" data-tab="native" aria-controls="icNativeSettings" aria-selected="false">기본 채팅</button><button type="button" class="ic-tab" id="icCollectedTab" role="tab" data-tab="collected" aria-controls="icCollectedSettings" aria-selected="true">모아보기</button></div><section id="icNativeSettings" class="ic-native-settings" role="tabpanel" aria-labelledby="icNativeTab" hidden><p>배지 표시는 현재 채널에만 적용합니다. 타임스탬프는 기본 채팅과 모아보기에 함께 적용합니다.</p><div class="ic-native-options"></div><div class="settings-feature"><label class="settings-option"><span>채팅 타임스탬프 <span class="settings-experimental">(실험)</span></span><span class="settings-switch"><input id="chatTimestampsEnabled" type="checkbox" role="switch" aria-label="채팅 타임스탬프" aria-describedby="chatTimestampsDescription"><span class="settings-switch-track" aria-hidden="true"></span></span></label><p id="chatTimestampsDescription">기본 OFF입니다. 켜면 확인 가능한 원본 작성 시각만 표시합니다.</p></div></section><section id="icCollectedSettings" class="ic-collected-settings" role="tabpanel" aria-labelledby="icCollectedTab">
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
</section></div></dialog>';
  chatPanel.insertBefore(panel,chatPanel.querySelector('.chat-frame-wrap'));
  const dialog=panel.querySelector('.ic-dialog'),$=selector=>panel.querySelector(selector)||dialog.querySelector(selector),handle=$('.ic-resizer');
  chatPanel.appendChild(dialog);
  const renderer=createRenderer($('.ic-list'));
  const activeUid=()=>getState().chatOpen===false?null:(getState().chatUid||getState().selectedUid||null);
  const localFor=uid=>uid&&channelSettings[uid]?CZImportantChat.settings(channelSettings[uid]):CZImportantChat.settings();
  function effective(uid=activeUid()){
    const local=localFor(uid);
    return CZImportantChat.settings({...local,...globalSettings,enabled:globalSettings.enabled&&local.enabled,
      hideBadges:local.hideBadges,nativeHideBadges:local.nativeHideBadges,names:local.names,excludedNames:local.excludedNames});
  }
  function setFilter(){filter=effective();return filter;}
  function saveGlobal(patch){
    globalSettings={...globalSettings,...patch};globalSince=Date.now();setFilter();model.applySettings(filter,model.uid);
    controls();configure();render();
    chrome.storage.local.set({[GLOBAL_KEY]:globalSettings}).then(()=>setFeedback('전역 설정 저장 완료')).catch(error=>{setFeedback('전역 설정 저장 실패','error');notify('전역 채팅 설정 저장 실패: '+error.message);});
  }
  function saveChannel(patch){
    const uid=activeUid();if(!uid){notify('먼저 채팅 대상 방송을 선택해주세요.');return;}
    channelSettings[uid]={...localFor(uid),...patch};if(['enabled','names','excludedNames'].some(key=>Object.prototype.hasOwnProperty.call(patch,key)))channelSince.set(uid,Date.now());setFilter();model.applySettings(filter,uid);
    controls();configure();render();
    chrome.storage.local.set({[CHANNEL_KEY]:channelSettings}).then(()=>setFeedback('현재 채널 설정 저장 완료')).catch(error=>{setFeedback('채널별 채팅 설정 저장 실패','error');notify('채널별 채팅 설정 저장 실패: '+error.message);});
  }
  function setFeedback(message,kind='success'){const status=$('.ic-settings-feedback');if(!status)return;status.textContent=message;status.dataset.state=kind;}
  function makeSwitch(key,title,target){
    const label=document.createElement('label');label.className='ic-option';label.dataset.role=key;
    const text=document.createElement('span');text.textContent=title;
    const toggle=document.createElement('span');toggle.className='settings-switch';
    const input=document.createElement('input');input.type='checkbox';input.className='ic-'+key;input.setAttribute('role','switch');input.setAttribute('aria-label',title);
    const track=document.createElement('span');track.className='settings-switch-track';track.setAttribute('aria-hidden','true');
    toggle.append(input,track);label.append(text,toggle);$(target).appendChild(label);return input;
  }
  const channelEnabledControl=makeSwitch('channelEnabled','이 채널 모아보기 사용','.ic-channel-enabled');
  channelEnabledControl.setAttribute('aria-describedby','icChannelScopeStatus');
  for(const [key,title,target] of [
    ['nativeHideBadges','배지 표시','.ic-native-options'],
    ['hideBadges','배지 표시','.ic-collected-display-options'],
    ['streamers','스트리머 자동 수집','.ic-options'],
    ['managers','매니저 자동 수집','.ic-options'],
    ['partners','파트너 자동 수집','.ic-options']
  ])makeSwitch(key,title,target);
  $('.ic-summary').title='접혀 있어도 주요 채팅은 계속 수집됩니다';
  $('.ic-summary').onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();$('.ic-summary').click();}};
  $('.ic-summary').onclick=()=>{expanded=!expanded;if(expanded){const uid=model.uid;if(uid)unreadByChannel.set(uid,0);}panel.dataset.collapsed=String(!expanded);$('.ic-summary').setAttribute('aria-expanded',String(expanded));render();resize();if(expanded)$('.ic-list').scrollTop=$('.ic-list').scrollHeight;};
  function selectTab(tab){for(const button of dialog.querySelectorAll('.ic-tab')){const selected=button.dataset.tab===tab;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;}$('#icNativeSettings').hidden=tab!=='native';$('#icCollectedSettings').hidden=tab!=='collected';}
  for(const button of dialog.querySelectorAll('.ic-tab')){button.onclick=()=>selectTab(button.dataset.tab);button.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const tab=event.key==='Home'?'native':event.key==='End'?'collected':button.dataset.tab==='native'?'collected':'native';selectTab(tab);dialog.querySelector('[data-tab="'+tab+'"]').focus();};}
  function openSettings(tab='collected'){selectTab(tab);controls();if(!dialog.open)dialog.showModal();diagnostics();}
  $('.ic-debug').ontoggle=()=>diagnostics();$('.ic-settings-close').onclick=()=>dialog.close();
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();});
  function bounds(){const max=Math.max(64,chatPanel.clientHeight-160);return {min:Math.min(100,max),max};}
  function resize(){if(scope.isDisposed||!chatPanel.clientHeight)return;const {min,max}=bounds(),height=Math.round(Math.max(min,Math.min(max,desiredHeight)));panel.style.setProperty('--ic-height',height+'px');present();handle.setAttribute('aria-valuemin',String(min));handle.setAttribute('aria-valuemax',String(max));handle.setAttribute('aria-valuenow',String(height));handle.setAttribute('aria-valuetext','주요 채팅 영역 높이 '+height+'픽셀');}
  function storeHeight(){chrome.storage.local.set({[HEIGHT_KEY]:desiredHeight}).catch(error=>notify('주요 채팅 높이 저장 실패: '+error.message));}
  handle.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();drag={y:event.clientY,height:panel.getBoundingClientRect().height};chatPanel.classList.add('ic-resizing');handle.setPointerCapture(event.pointerId);};
  handle.onpointermove=event=>{if(!drag)return;const {min,max}=bounds();desiredHeight=Math.round(Math.max(min,Math.min(max,drag.height+(event.clientY-drag.y))));resize();};
  function endResize(){if(!drag)return;drag=null;chatPanel.classList.remove('ic-resizing');storeHeight();}
  handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=endResize;
  handle.onkeydown=event=>{if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();event.stopPropagation();const {min,max}=bounds(),step=event.shiftKey?50:10;desiredHeight=Math.max(min,Math.min(max,event.key==='Home'?min:event.key==='End'?max:Number(handle.getAttribute('aria-valuenow'))+(event.key==='ArrowDown'?step:-step)));resize();storeHeight();};
  const sizeObserver=new ResizeObserver(resize);sizeObserver.observe(chatPanel);scope.observe(sizeObserver);resize();
  scope.listen(window,'pagehide',event=>{if(!event.persisted)dispose();});
  function present(){
    if(scope.isDisposed)return;const frame=getFrame();if(!frame)return;const uid=activeUid(),local=localFor(uid);
    const channel=getState().channels.find(c=>c.uid===uid),name=channel?.name||channel?.uid||'',signature=JSON.stringify([name,local.nativeHideBadges]);
    if(presented.get(frame)===signature)return;
    if(CZMessages.postToPlayer(frame,{source:'chzzk-multiview',type:'CHAT_PRESENTATION',name,height:0,hideBadges:local.nativeHideBadges}))presented.set(frame,signature);
  }
  function diagnostics(){
    if(!dialog.open||!$('.ic-debug').open)return;
    const uid=model.uid,stats=statsByChannel.get(uid),owner=owners.get(uid),received=receivedByChannel.get(uid)||0,number=key=>Number.isFinite(stats?.[key])?Math.max(0,Math.floor(stats[key])):0;
    $('.ic-diagnostics').textContent=(filter.enabled?'수집 켜짐':'수집 꺼짐')+' · 스트리머 확인: '+(owner?.name||(owner?.pending?'조회 중':'확인 안 됨'))+'\n'+(!stats?'수집 프레임 응답 대기':'읽은 항목 '+number('scanned')+' · 해석 '+number('parsed')+' · 대상 '+number('matched')+' · 전송 '+number('sent'))+' · 수신 '+received+' · 표시 '+model.sizeFor(uid||'');
  }
  function resolveOwner(){
    const uid=activeUid();if(!ready||!uid||owners.has(uid)||!filter.enabled)return;
    const channel=getState().channels.find(c=>c.uid===uid);if(!channel)return;
    const knownName=typeof channel.name==='string'&&channel.name!==uid?channel.name:'';
    owners.set(uid,{pending:true,name:knownName});
    const request=channel.type==='video'?CZChzzkApi.fetchVideoChannelName(channel.sourceId||uid.replace(/^video:/,'')):CZChzzkApi.fetchChannelName(channel.sourceId||uid);
    Promise.resolve(request).then(name=>{if(scope.isDisposed)return;owners.set(uid,{pending:false,name:typeof name==='string'&&name.trim()?name:knownName});if(activeUid()===uid){configure();diagnostics();}}).catch(()=>{if(scope.isDisposed)return;owners.set(uid,{pending:false,name:knownName});configure();diagnostics();});
  }
  function configure(){
    if(scope.isDisposed)return;present();resolveOwner();const frame=getFrame(),uid=activeUid();if(!ready||!uid||!frame||frame.dataset.playerReady!=='true')return;
    const current=effective(uid),{hideBadges,nativeHideBadges,...collection}=current;
    const since=sinceFor(uid),signature=JSON.stringify([frame.dataset.uid,collection,owners.get(uid)?.name||'',since]);
    if(configured.get(frame)===signature)return;
    if(CZMessages.postToPlayer(frame,{source:'chzzk-multiview',type:'IMPORTANT_CHAT_CONFIG',settings:collection,since,streamerName:owners.get(uid)?.name||''}))configured.set(frame,signature);
  }
  function render(){
    if(scope.isDisposed)return;const uid=model.uid,items=uid?model.itemsFor(uid):[],unread=unreadByChannel.get(uid)||0,latest=latestByChannel.get(uid)||'';
    panel.hidden=ready&&(!filter.enabled||!uid);
    present();panel.dataset.collectedCount=String(items.length);
    const summary=$('.ic-summary'),ticker=document.createElement('span');ticker.className='ic-summary-ticker';
    const message=latest?('최근 수집: '+latest+' · 미확인 채팅 '+unread+'개'):'수집된 채팅 없음';
    ticker.textContent=message;summary.replaceChildren(ticker);summary.title=message;summary.setAttribute('aria-label',(expanded?'주요 채팅 접기. ':'주요 채팅 펼치기. ')+message);summary.dataset.unread=String(unread>0);
    if(expanded&&!panel.hidden)renderer.render(items,filter.hideBadges,false);
    diagnostics();
  }
  function controls(){
    [...panel.querySelectorAll('input,button'),...dialog.querySelectorAll('input,button,select')].forEach(el=>el.disabled=!ready);
    const uid=activeUid(),local=localFor(uid);
    enabledControl.checked=globalSettings.enabled;enabledControl.disabled=!ready;
    channelEnabledControl.checked=local.enabled;channelEnabledControl.disabled=!ready||!uid;
    for(const key of ['streamers','managers','partners'])$('.ic-'+key).checked=globalSettings[key];
    for(const key of ['hideBadges','nativeHideBadges'])$('.ic-'+key).checked=!local[key];
    const channel=getState().channels.find(item=>item.uid===uid);
    $('.ic-channel-name').textContent=channel?.name||channel?.title||uid||'방송을 선택하세요';
    $('.ic-channel-name').title=uid||'';
    const scopeStatus=$('.ic-scope-status');
    const scopeState=!uid?'no-target':!globalSettings.enabled?'global-off':!local.enabled?'channel-off':'enabled';
    scopeStatus.dataset.state=scopeState;
    scopeStatus.textContent=scopeState==='no-target'?'대상 방송 없음':scopeState==='global-off'?'전역 수집 OFF':scopeState==='channel-off'?'이 채널 수집 OFF':'수집 설정 ON';
    $('.ic-form').querySelector('button').disabled=!ready||!uid;$('.ic-name').disabled=!ready||!uid;
    $('.ic-exclude-form').querySelector('button').disabled=!ready||!uid;$('.ic-exclude-name').disabled=!ready||!uid;
    $('.ic-clear').disabled=!ready||!uid;
    $('.ic-names').replaceChildren();
    local.names.forEach((name,index)=>{const button=document.createElement('button');button.type='button';button.textContent=name+' ×';button.title='현재 채널의 수동 수집 대상에서 삭제';button.onclick=()=>saveChannel({names:localFor(activeUid()).names.filter((_,i)=>i!==index)});$('.ic-names').appendChild(button);});
    $('.ic-excluded-names').replaceChildren();
    local.excludedNames.forEach((name,index)=>{const button=document.createElement('button');button.type='button';button.textContent=name+' ×';button.title='현재 채널의 수집 제외 해제';button.onclick=()=>saveChannel({excludedNames:localFor(activeUid()).excludedNames.filter((_,i)=>i!==index)});$('.ic-excluded-names').appendChild(button);});
  }
  enabledControl.onchange=event=>saveGlobal({enabled:event.target.checked});
  for(const key of ['streamers','managers','partners'])$('.ic-'+key).onchange=event=>saveGlobal({[key]:event.target.checked});
  for(const key of ['hideBadges','nativeHideBadges'])$('.ic-'+key).onchange=event=>saveChannel({[key]:!event.target.checked});
  channelEnabledControl.onchange=event=>saveChannel({enabled:event.target.checked});
  $('.ic-exclude-form').onsubmit=event=>{event.preventDefault();const input=$('.ic-exclude-name'),local=localFor(activeUid());if(!input.value.trim())return;if(local.excludedNames.length>=50){notify('제외 사용자는 최대 50명까지 지정할 수 있습니다.');return;}saveChannel({excludedNames:[...local.excludedNames,input.value]});input.value='';};
  $('.ic-form').onsubmit=event=>{event.preventDefault();const input=$('.ic-name'),local=localFor(activeUid());if(!input.value.trim())return;if(local.names.length>=50){notify('사용자는 최대 50명까지 지정할 수 있습니다.');return;}saveChannel({names:[...local.names,input.value]});input.value='';};
  $('.ic-copy-diagnostics').onclick=async()=>{
    const uid=model.uid,stats=statsByChannel.get(uid),received=receivedByChannel.get(uid)||0;
    const structure={};for(const key of ['row','nickname','text','timestampSource','timestampFields'])structure[key]=typeof stats?.structure?.[key]==='string'?stats.structure[key].slice(0,180):'';
    structure.authorDecorations=Array.isArray(stats?.structure?.authorDecorations)?stats.structure.authorDecorations.slice(0,8).map(value=>Object.fromEntries(['tag','class','alt','asset'].map(key=>[key,typeof value?.[key]==='string'?value[key].slice(0,120):'']))):[];
    const counts={};for(const key of ['scanned','parsed','matched','sent','restored'])counts[key]=Number.isFinite(stats?.[key])?Math.max(0,Math.floor(stats[key])):0;
    const dom={sourceRoleReader:String(stats?.dom?.sourceRoleReader||'').slice(0,40),sourceTimeReader:String(stats?.dom?.sourceTimeReader||'').slice(0,40),rowCandidates:Number(stats?.dom?.rowCandidates)||0,nicknameCandidates:Number(stats?.dom?.nicknameCandidates)||0,classes:Array.isArray(stats?.dom?.classes)?stats.dom.classes.filter(value=>typeof value==='string').map(value=>value.slice(0,160)).slice(-40):[]};
    const roleSample=Array.isArray(stats?.roleSample)?stats.roleSample.slice(0,8).map(value=>({tag:String(value?.tag||'').slice(0,20),labels:Array.isArray(value?.labels)?value.labels.filter(item=>typeof item==='string').slice(0,4).map(item=>item.slice(0,80)):[],markers:Array.isArray(value?.markers)?value.markers.filter(item=>typeof item==='string').slice(0,3).map(item=>item.slice(0,120)):[]})):[];
    const current=effective(uid),report={dom,roleSample,sourceActive:stats?.sourceActive===true,socketTimeSource:stats?.dom?.socketTimeSource||null,historyEntries:Number(stats?.historyEntries)||0,collectorRevision:typeof stats?.revision==='string'?stats.revision.slice(0,40):'응답 없음',version:chrome.runtime.getManifest?.().version||'확인 불가',global:globalSettings,channelEnabled:localFor(uid).enabled,ownerKnown:!!owners.get(uid)?.name,frameReady:getFrame()?.dataset.playerReady==='true',counts,received,displayed:model.sizeFor(uid||''),structure};
    try{await navigator.clipboard.writeText(JSON.stringify(report,null,2));notify('채팅 내용 없이 점검 정보를 복사했습니다.');}catch(_){notify('점검 정보 복사 실패: 아래 수치를 직접 복사해주세요.');}
  };
  $('.ic-clear').onclick=()=>{const uid=activeUid();if(!uid)return;model.clear(uid);unreadByChannel.set(uid,0);latestByChannel.delete(uid);render();setFeedback('현재 채널의 모아보기 기록을 초기화했습니다.');};
  async function loadSettings(){
    const values=await chrome.storage.local.get([CZImportantChat.KEY,GLOBAL_KEY,CHANNEL_KEY,HEIGHT_KEY]);if(scope.isDisposed)return;
    const height=Number(values[HEIGHT_KEY]);if(Number.isFinite(height)&&height>=64&&height<=1600)desiredHeight=height;resize();
    const legacy=CZImportantChat.settings(values[CZImportantChat.KEY]),uid=getState().chatUid||getState().selectedUid||null;
    if(values[GLOBAL_KEY]&&typeof values[GLOBAL_KEY]==='object')globalSettings={enabled:values[GLOBAL_KEY].enabled!==false,streamers:values[GLOBAL_KEY].streamers!==false,managers:values[GLOBAL_KEY].managers!==false,partners:values[GLOBAL_KEY].partners!==false};
    else globalSettings={enabled:legacy.enabled,streamers:legacy.streamers,managers:legacy.managers,partners:legacy.partners};
    channelSettings=values[CHANNEL_KEY]&&typeof values[CHANNEL_KEY]==='object'?values[CHANNEL_KEY]:{};
    if(!values[CHANNEL_KEY]&&uid){
      channelSettings[uid]={enabled:true,hideBadges:legacy.hideBadges,nativeHideBadges:legacy.nativeHideBadges,names:legacy.names,excludedNames:legacy.excludedNames};
      await chrome.storage.local.set({[CHANNEL_KEY]:channelSettings});
    }
    if(!values[GLOBAL_KEY])await chrome.storage.local.set({[GLOBAL_KEY]:globalSettings});
    setFilter();ready=true;controls();configure();render();
  }
  loadSettings().catch(error=>{if(scope.isDisposed)return;ready=true;setFilter();controls();configure();render();notify('채팅 설정 불러오기 실패: '+error.message);});
  const onStorageChanged=(changes,area)=>{
    if(scope.isDisposed||area!=='local')return;
    if(changes[HEIGHT_KEY]){const height=Number(changes[HEIGHT_KEY].newValue);if(Number.isFinite(height)&&height>=64&&height<=1600){desiredHeight=height;resize();}}
    let changed=false;
    if(changes[GLOBAL_KEY]){const value=changes[GLOBAL_KEY].newValue||{};globalSettings={enabled:value.enabled!==false,streamers:value.streamers!==false,managers:value.managers!==false,partners:value.partners!==false};changed=true;}
    if(changes[CHANNEL_KEY]){channelSettings=changes[CHANNEL_KEY].newValue&&typeof changes[CHANNEL_KEY].newValue==='object'?changes[CHANNEL_KEY].newValue:{};changed=true;}
    if(changed){setFilter();model.applySettings(filter,model.uid);controls();configure();render();}
  };
  chrome.storage.onChanged.addListener(onStorageChanged);scope.add(()=>chrome.storage.onChanged.removeListener?.(onStorageChanged));
  function dispose(){
    if(scope.isDisposed)return;scope.dispose();chatPanel.classList.remove('ic-resizing');drag=null;enabledControl.onchange=null;
    if(dialog.open)dialog.close();model.clear();renderer.clear();owners.clear();panel.remove();dialog.remove();
  }
  controls();render();
  return {
    dispose,openSettings,toggleTarget(data){
      if(!ready||typeof data.name!=='string'||!data.name.trim()||data.name.length>40||typeof data.add!=='boolean')return;
      const uid=activeUid();if(!uid||data.uid!==uid||model.uid!==uid)return;const local=localFor(uid),name=data.name.normalize('NFC').trim(),same=value=>value.toLocaleLowerCase('ko-KR')===name.toLocaleLowerCase('ko-KR');
      if(data.add){if(local.names.length>=50&&!local.names.some(same)){notify('사용자는 최대 50명까지 지정할 수 있습니다.');return;}saveChannel({names:[...local.names.filter(value=>!same(value)),name],excludedNames:local.excludedNames.filter(value=>!same(value))});notify('현재 채널의 자동 수집 대상에 추가했습니다. 추가 이후의 새 채팅부터 수집합니다.');}
      else{saveChannel({names:local.names.filter(value=>!same(value))});notify('현재 채널의 수동 수집 대상에서 삭제했습니다. 역할 자동 수집 설정은 유지됩니다.');}
    },
    sync(force=false){
      if(getState().chatOpen===false&&dialog.open)dialog.close();
      if(force&&getFrame()){configured.delete(getFrame());presented.delete(getFrame());}
      const uid=activeUid();if(model.uid!==uid){model.select(uid);renderer.clear();setFilter();model.applySettings(filter,uid);controls();}
      configure();render();
    },
    status(value,uid){if(!uid||uid!==model.uid)return;statsByChannel.set(uid,value&&typeof value==='object'?value:null);diagnostics();},
    receive(data){
      const uid=model.uid;if(!ready||!uid||data.uid!==uid)return;
      if(Array.isArray(data.messages))receivedByChannel.set(uid,(receivedByChannel.get(uid)||0)+data.messages.length);
      const current=effective(uid),channel=getState().channels.find(item=>item.uid===uid);
      const before=model.sizeFor(uid),changed=model.add(data.uid,data.messages,current,channel?.name||channel?.title||data.uid);
      if(changed){const latest=model.latestFor(uid),added=model.sizeFor(uid)-before;if(latest)latestByChannel.set(uid,latest.name);if(!expanded)unreadByChannel.set(uid,(unreadByChannel.get(uid)||0)+Math.max(0,added));render();}
      else diagnostics();
    },
    panel
  };
}};