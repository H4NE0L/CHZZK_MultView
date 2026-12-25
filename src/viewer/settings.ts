import {DEFAULT_SCREENSHOT_NAME,DEFAULT_RECORDING_NAME,normalizeTemplate,templateError,formatMediaName} from '../shared/media/filename';
import type {ViewerSession} from '../shared/contracts/session';
import type {ResourceScope} from '../shared/runtime/scope';
interface SettingsContext {
  root: HTMLElement;
  readonly state: ViewerSession;
  scope: ResourceScope;
  save(): void;
  syncShortcuts(): void;
  openPowerDiagnostics(): void;
}
export function bind(context: SettingsContext) {
  const {root,scope}=context;
  function element<T extends HTMLElement>(selector: string) {
    const el=root.querySelector<T>(selector);
    if(!el)throw Error(`Missing settings control: ${selector}`);
    return el;
  }
  const settings=element<HTMLDetailsElement>('#settingsManager');
  root.dataset.rewindBar=String(context.state.rewindBar!==false);
  // New settings join a category through these data attributes.
  const tabs=[...root.querySelectorAll<HTMLButtonElement>('[data-settings-tab]')];
  function selectCategory(name: string){for(const tab of tabs){const selected=tab.dataset.settingsTab===name;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;}for(const panel of root.querySelectorAll<HTMLElement>('[data-settings-panel]'))panel.hidden=panel.dataset.settingsPanel!==name;}
  tabs.forEach((tab,index)=>{scope.listen(tab,'click',()=>selectCategory(tab.dataset.settingsTab!));scope.listen(tab,'keydown',event=>{const e=event as KeyboardEvent;if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;selectCategory(tabs[next]!.dataset.settingsTab!);tabs[next]!.focus();});});
  for(const [selector,key] of [['#rewindBarEnabled','rewindBar'],['#autoWideEnabled','autoWide']] as const){const input=element<HTMLInputElement>(selector);input.checked=context.state[key]!==false;scope.listen(input,'change',()=>{context.state[key]=input.checked;if(key==='rewindBar')root.dataset.rewindBar=String(input.checked);else context.syncShortcuts();context.save();});}
  const shortcut=element<HTMLInputElement>('#shortcutsEnabled');
  shortcut.checked=context.state.shortcutsEnabled!==false;
  scope.listen(shortcut,'change',()=>{
    context.state.shortcutsEnabled=shortcut.checked;
    context.syncShortcuts();context.save();
  });
  scope.listen(element('#powerDiagnosticsBtn'),'click',()=>{settings.open=false;context.openPowerDiagnostics();});
  scope.listen(element('#settingsBackupBtn'),'click',()=>{chrome.runtime.sendMessage({type:'OPEN_SETTINGS_BACKUP'}).catch(console.error);});
  const power=element<HTMLInputElement>('#powerRewardsEnabled');
  power.checked=context.state.powerRewards===true;
  scope.listen(power,'change',()=>{context.state.powerRewards=power.checked;context.syncShortcuts();context.save();});
  const timestamps=element<HTMLInputElement>('#chatTimestampsEnabled');
  timestamps.checked=context.state.chatTimestamps===true;
  root.dataset.chatTimestamps=String(timestamps.checked);
  scope.listen(timestamps,'change',()=>{context.state.chatTimestamps=timestamps.checked;context.syncShortcuts();context.save();});
  const filenameInputs=[] as {input:HTMLInputElement;refresh:()=>void}[];
  for(const [kind,key,previewId] of [['screenshot','screenshotNameFormat','screenshotNamePreview'],['recording','recordingNameFormat','recordingNamePreview']] as const){
    const input=element<HTMLInputElement>('#'+key),preview=element<HTMLOutputElement>('#'+previewId);
    input.value=normalizeTemplate(context.state[key],kind);
    const refresh=()=>{const error=templateError(input.value);input.setCustomValidity(error);preview.textContent=error||'예시: '+formatMediaName(input.value,kind,{channel:'방송인',title:'방송 제목',uid:'channel-id'})+(kind==='screenshot'?'.png':'.mp4');};refresh();
    scope.listen(input,'input',refresh);scope.listen(input,'change',()=>{refresh();if(!input.reportValidity())return;context.state[key]=input.value.trim();context.save();});filenameInputs.push({input,refresh});
  }
  scope.listen(element('#resetMediaNameFormats'),'click',()=>{context.state.screenshotNameFormat=DEFAULT_SCREENSHOT_NAME;context.state.recordingNameFormat=DEFAULT_RECORDING_NAME;filenameInputs[0]!.input.value=DEFAULT_SCREENSHOT_NAME;filenameInputs[1]!.input.value=DEFAULT_RECORDING_NAME;filenameInputs.forEach(control=>control.refresh());context.save();});
  const others=['favoriteManager','followingManager','syncManager','volumeManager','channelManager'].map(id=>element<HTMLDetailsElement>('#'+id));
  scope.listen(settings,'toggle',()=>{if(settings.open)for(const panel of others)panel.open=false;});
  for(const panel of others)scope.listen(panel,'toggle',()=>{if(panel.open)settings.open=false;});
}
