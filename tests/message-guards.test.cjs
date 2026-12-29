const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=process.env.CZ_TEST_ROOT || path.resolve(__dirname,'..');

function fixture(){
  const context=vm.createContext({chrome:{runtime:{id:'extension-id',getURL:file=>'chrome-extension://extension-id/'+file}}});
  vm.runInContext(fs.readFileSync(path.join(root,'src/background/message-guards.js'),'utf8'),context);
  return context.CZMessageGuards;
}

test('extension message guard accepts only the expected top-level extension page',()=>{
  const guard=fixture();
  assert.equal(guard.isExtensionPage({id:'extension-id',frameId:0,url:'chrome-extension://extension-id/src/popup/popup.html'},'src/popup/popup.html'),true);
  assert.equal(guard.isExtensionPage({id:'extension-id',frameId:0,url:'chrome-extension://extension-id/src/popup/popup.html?tab=1#x'},'src/popup/popup.html'),true);
  assert.equal(guard.isExtensionPage({id:'extension-id',frameId:0,url:'chrome-extension://extension-id/src/viewer/viewer.html'},'src/popup/popup.html'),false);
  assert.equal(guard.isExtensionPage({id:'extension-id',frameId:3,url:'chrome-extension://extension-id/src/popup/popup.html'},'src/popup/popup.html'),false);
  assert.equal(guard.isExtensionPage({id:'foreign-extension',frameId:0,url:'chrome-extension://extension-id/src/popup/popup.html'},'src/popup/popup.html'),false);
  assert.equal(guard.isExtensionPage({id:'extension-id',frameId:0,url:'https://chzzk.naver.com/live/test'},'src/popup/popup.html'),false);
});
