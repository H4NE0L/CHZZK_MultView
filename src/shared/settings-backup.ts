import {templateError} from './media/filename';
import type {ViewerSession} from './contracts/session';
import type {ChatSettings} from './contracts/chat';
import type {BackupDocument} from './favorites-backup';
export interface SettingsDocument {
  format: 'cz-control-room-settings'; version: 1; exportedAt: string;
  data: {favorites: BackupDocument; session: ViewerSession; chat: ChatSettings;
    chatGlobal: {enabled:boolean;streamers:boolean;managers:boolean;partners:boolean};
    chatChannels: Record<string,{enabled:boolean;hideBadges:boolean;nativeHideBadges:boolean;names:string[];excludedNames:string[]}>;
    chatHeight: number; recordingProfile: 'balanced' | 'original'};
}
export const PREVIOUS_KEY='chzzkSettingsBeforeRestoreV1';
const HEIGHT_KEY='chzzkImportantChatHeightV1',PROFILE_KEY='chzzkRecordingProfileV1';
const object=(value: unknown): Record<string,unknown>=>value && typeof value==='object' && !Array.isArray(value)?value as Record<string,unknown>:{};
function cleanSession(value: unknown): ViewerSession {
  const raw=object(value);
  if(!Array.isArray(raw.channels) || raw.channels.length>200)throw Error('방송 목록 형식을 확인해주세요.');
  if(!['grid','main-sub'].includes(String(raw.layout)) || !['left','right'].includes(String(raw.chatSide)))throw Error('화면 배치 설정을 확인해주세요.');
  for(const key of ['chatOpen','screenLocked','mainOnly','shortcutsEnabled'])if(typeof raw[key]!=='boolean')throw Error('설정 ON/OFF 값을 확인해주세요.');
  if(typeof raw.masterVolume!=='number' || !Number.isFinite(raw.masterVolume) || raw.masterVolume<0 || raw.masterVolume>1)throw Error('전체 음량을 확인해주세요.');
  if(raw.powerRewards!==undefined && typeof raw.powerRewards!=='boolean')throw Error('통나무 수집 설정을 확인해주세요.');
  for(const key of ['rewindBar','autoWide'])if(raw[key]!==undefined&&typeof raw[key]!=='boolean')throw Error('플레이어 설정을 확인해주세요.');
  if(raw.chatTimestamps!==undefined && typeof raw.chatTimestamps!=='boolean')throw Error('타임스탬프 설정을 확인해주세요.');
  for(const key of ['screenshotNameFormat','recordingNameFormat'])if(raw[key]!==undefined&&templateError(raw[key]))throw Error('파일명 형식을 확인해주세요.');
  const channels=raw.channels.map(value=>{
    const channel=object(value);
    if(typeof channel.uid!=='string' || channel.uid.length>160)throw Error('방송 ID를 확인해주세요.');
    const parsed=CZSessionStore.parseInput(channel.uid.startsWith('video:')?`video/${channel.uid.slice(6)}`:channel.uid);
    if(!parsed || parsed.uid!==channel.uid)throw Error('방송 ID를 확인해주세요.');
    if(typeof channel.volume!=='number' || !Number.isFinite(channel.volume) || channel.volume<0 || channel.volume>1 || typeof channel.muted!=='boolean')throw Error('방송 음량을 확인해주세요.');
    const label=(value: unknown)=>typeof value==='string'?value.slice(0,1000):'';
    return {uid:parsed.uid,url:parsed.url,type:parsed.type,sourceId:parsed.id,name:label(channel.name),title:label(channel.title),volume:channel.volume,muted:channel.muted};
  });
  return CZSessionStore.normalize({...raw,channels});
}
export function parse(value: unknown): SettingsDocument {
  const document=object(value),data=object(document.data);
  if(document.format!=='cz-control-room-settings' || document.version!==1)throw Error('지원하는 설정 백업 파일이 아닙니다. 즐겨찾기 전용 파일은 그룹 관리에서 불러오세요.');
  const chat=object(data.chat);
  for(const key of ['enabled','streamers','managers','partners'])if(typeof chat[key]!=='boolean')throw Error('채팅 수집 설정을 확인해주세요.');
  for(const key of ['hideBadges','nativeHideBadges'])if(chat[key]!==undefined && typeof chat[key]!=='boolean')throw Error('배지 표시 설정을 확인해주세요.');
  for(const key of ['names','excludedNames'])if(!Array.isArray(chat[key]) || chat[key].length>50 || chat[key].some(item=>typeof item!=='string' || item.length>40))throw Error('채팅 사용자 목록을 확인해주세요.');
  const session=cleanSession(data.session);
  const globalRaw=object(data.chatGlobal),globalSource=data.chatGlobal===undefined?chat:globalRaw;
  for(const key of ['enabled','streamers','managers','partners'])if(typeof globalSource[key]!=='boolean')throw Error('전역 채팅 수집 설정을 확인해주세요.');
  const chatGlobal={enabled:globalSource.enabled as boolean,streamers:globalSource.streamers as boolean,managers:globalSource.managers as boolean,partners:globalSource.partners as boolean};
  const channelRaw=data.chatChannels===undefined?null:data.chatChannels;
  if(channelRaw!==null && (typeof channelRaw!=='object' || Array.isArray(channelRaw)))throw Error('채널별 채팅 설정을 확인해주세요.');
  const chatChannels: SettingsDocument['data']['chatChannels']={};
  if(channelRaw){
    const entries=Object.entries(channelRaw as Record<string,unknown>);
    if(entries.length>200)throw Error('채널별 채팅 설정이 너무 많습니다.');
    for(const [uid,rawValue] of entries){
      if(!uid || uid.length>160)throw Error('채널 ID를 확인해주세요.');
      const raw=object(rawValue);
      for(const key of ['enabled','hideBadges','nativeHideBadges'])if(raw[key]!==undefined&&typeof raw[key]!=='boolean')throw Error('채널별 채팅 ON/OFF 설정을 확인해주세요.');
      for(const key of ['names','excludedNames'])if(raw[key]!==undefined&&(!Array.isArray(raw[key])||raw[key]!.length>50||(raw[key] as unknown[]).some(item=>typeof item!=='string'||item.length>40)))throw Error('채널별 닉네임 목록을 확인해주세요.');
      const local=CZImportantChat.settings(raw);
      chatChannels[uid]={enabled:local.enabled,hideBadges:local.hideBadges,nativeHideBadges:local.nativeHideBadges,names:local.names,excludedNames:local.excludedNames};
    }
  }else{const legacyUid=typeof session.chatUid==='string'&&session.chatUid?session.chatUid:session.selectedUid;if(typeof legacyUid==='string'&&legacyUid){
    const local=CZImportantChat.settings(chat);
    chatChannels[legacyUid]={enabled:true,hideBadges:local.hideBadges,nativeHideBadges:local.nativeHideBadges,names:local.names,excludedNames:local.excludedNames};
  }}
  if(typeof data.chatHeight!=='number' || !Number.isFinite(data.chatHeight) || data.chatHeight<64 || data.chatHeight>1600)throw Error('채팅 영역 높이를 확인해주세요.');
  if(data.recordingProfile!=='balanced' && data.recordingProfile!=='original')throw Error('녹화 품질을 확인해주세요.');
  return {format:'cz-control-room-settings',version:1,exportedAt:typeof document.exportedAt==='string'?document.exportedAt.slice(0,80):new Date().toISOString(),data:{
    favorites:CZFavoritesBackup.parse(data.favorites),session,chat:CZImportantChat.settings(chat),chatGlobal,chatChannels,chatHeight:data.chatHeight,recordingProfile:data.recordingProfile}};
}
export async function create(): Promise<SettingsDocument> {
  const values=await chrome.storage.local.get([CZSessionStore.KEY,CZImportantChat.KEY,CZImportantChat.GLOBAL_KEY,CZImportantChat.CHANNEL_KEY,HEIGHT_KEY,PROFILE_KEY]);
  const height=Number(values[HEIGHT_KEY]),session=CZSessionStore.normalize(values[CZSessionStore.KEY]),chat=CZImportantChat.settings(values[CZImportantChat.KEY]);
  const globalValue=object(values[CZImportantChat.GLOBAL_KEY]&&typeof values[CZImportantChat.GLOBAL_KEY]==='object'?values[CZImportantChat.GLOBAL_KEY]:chat);
  const chatGlobal={enabled:globalValue.enabled!==false,streamers:globalValue.streamers!==false,managers:globalValue.managers!==false,partners:globalValue.partners!==false};
  let chatChannels=values[CZImportantChat.CHANNEL_KEY]&&typeof values[CZImportantChat.CHANNEL_KEY]==='object'?values[CZImportantChat.CHANNEL_KEY]:{};
  if(!values[CZImportantChat.CHANNEL_KEY]){const legacyUid=session.chatUid||session.selectedUid;if(legacyUid)chatChannels={[legacyUid]:{enabled:true,hideBadges:chat.hideBadges,nativeHideBadges:chat.nativeHideBadges,names:chat.names,excludedNames:chat.excludedNames}};}
  return parse({format:'cz-control-room-settings',version:1,exportedAt:new Date().toISOString(),data:{
    favorites:await CZFavoritesBackup.create(),session,chat,chatGlobal,chatChannels,chatHeight:Number.isFinite(height)&&height>=64&&height<=1600?height:200,
    recordingProfile:values[PROFILE_KEY]==='original'?'original':'balanced'}});
}
export function payload(value: unknown): Record<string,unknown> {
  const {data}=parse(value);
  return {chzzkMultiviewFavoritesV08:data.favorites.data.favorites,chzzkMultiviewFavoriteGroupsV02:data.favorites.data.groups,
    chzzkFavoriteGroupOptionsV2:data.favorites.data.groupOptions,[CZSessionStore.KEY]:data.session,[CZImportantChat.KEY]:data.chat,[CZImportantChat.GLOBAL_KEY]:data.chatGlobal,[CZImportantChat.CHANNEL_KEY]:data.chatChannels,
    [HEIGHT_KEY]:data.chatHeight,[PROFILE_KEY]:data.recordingProfile};
}
export async function previous(): Promise<SettingsDocument | null> {
  const values=await chrome.storage.local.get(PREVIOUS_KEY);return values[PREVIOUS_KEY]?parse(values[PREVIOUS_KEY]):null;
}
export const settingsBackup=Object.freeze({parse,create,payload,previous,PREVIOUS_KEY,MAX_BYTES:5*1024*1024});
globalThis.CZSettingsBackup=settingsBackup;
