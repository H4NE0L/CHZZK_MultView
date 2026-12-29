const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=process.env.CZ_TEST_ROOT || path.resolve(__dirname,'..');

function fixture(initial=[]) {
  const source=new Map(initial.map(cookie=>[cookie.name,{...cookie}]));
  const mirrors=new Map(),operations=[],getCalls=[];
  let changed;
  const chrome={
    runtime:{id:'test-extension'},
    cookies:{
      onChanged:{addListener(listener){changed=listener;}},
      get:async details=>{getCalls.push(details);const cookie=source.get(details.name);return cookie?{...cookie}:null;},
      set:async details=>{operations.push(['set',details]);mirrors.set(details.name,{...details});return details;},
      remove:async details=>{operations.push(['remove',details]);const existed=mirrors.has(details.name);mirrors.delete(details.name);return existed?{name:details.name}:null;}
    }
  };
  const context=vm.createContext({chrome,console,Map,Promise,Object,String});
  vm.runInContext(fs.readFileSync(path.join(root,'src/background/cookie-bridge.js'),'utf8'),context);
  return {bridge:context.CZCookieBridge,source,mirrors,operations,getCalls,emit:info=>changed(info)};
}
const cookie=(name,value)=>({name,value,domain:'.naver.com',path:'/',secure:true,httpOnly:true,hostOnly:false,session:false,storeId:'0'});

test('startup mirrors only the two supported source cookies into the extension partition',async()=>{
  const f=fixture([cookie('NID_AUT','auth-a'),cookie('NID_SES','session-a'),cookie('OTHER','ignored')]);
  await f.bridge.init();
  assert.equal(f.mirrors.size,2);
  assert.equal(f.mirrors.get('NID_AUT').value,'auth-a');
  assert.equal(f.mirrors.get('NID_SES').value,'session-a');
  for(const mirrored of f.mirrors.values()){
    assert.deepEqual(JSON.parse(JSON.stringify(mirrored.partitionKey)),{topLevelSite:'chrome-extension://test-extension'});
    assert.equal(mirrored.sameSite,'no_restriction');
    assert.equal(mirrored.secure,true);
  }
});

test('source cookie deletion removes its extension-partitioned mirror',async()=>{
  const original=cookie('NID_AUT','auth-a'),f=fixture([original]);
  await f.bridge.init();
  f.source.delete('NID_AUT');
  f.emit({removed:true,cause:'explicit',cookie:original});
  await f.bridge.init();
  assert.equal(f.mirrors.has('NID_AUT'),false);
  const removal=f.operations.find(([kind,details])=>kind==='remove'&&details.name==='NID_AUT');
  assert(removal);
  assert.deepEqual(JSON.parse(JSON.stringify(removal[1].partitionKey)),{topLevelSite:'chrome-extension://test-extension'});
});

test('overwrite events converge on the latest source cookie value',async()=>{
  const original=cookie('NID_SES','old-session'),replacement=cookie('NID_SES','new-session'),f=fixture([original]);
  await f.bridge.init();
  f.source.set('NID_SES',replacement);
  f.emit({removed:true,cause:'overwrite',cookie:original});
  f.emit({removed:false,cause:'explicit',cookie:replacement});
  await f.bridge.init();
  assert.equal(f.mirrors.get('NID_SES').value,'new-session');
});

test('partitioned mirror events are ignored to prevent recursive synchronization',async()=>{
  const f=fixture([cookie('NID_AUT','auth-a')]);
  const before=f.getCalls.length;
  f.emit({removed:false,cookie:{...cookie('NID_AUT','auth-a'),partitionKey:{topLevelSite:'chrome-extension://test-extension'}}});
  await Promise.resolve();
  assert.equal(f.getCalls.length,before);
});

test('startup cleanup removes a stale mirror when the source cookie is absent',async()=>{
  const f=fixture();
  f.mirrors.set('NID_SES',{name:'NID_SES',value:'stale'});
  await f.bridge.init();
  assert.equal(f.mirrors.has('NID_SES'),false);
});
