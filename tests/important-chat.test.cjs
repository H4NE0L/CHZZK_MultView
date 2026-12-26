const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function setup(){const ctx=vm.createContext({Date,URL});vm.runInContext(fs.readFileSync('src/shared/important-chat.js','utf8'),ctx);return ctx.CZImportantChat;}
test('important chat filters match exact normalized names and independently selected roles',()=>{
 const api=setup(),settings=api.settings({names:[' Alice ','alice','가나다']});assert.equal(settings.names.length,2);
 assert(api.matches({name:'ALICE',role:''},settings));assert(!api.matches({name:'Alice2',role:''},settings));
 assert(api.matches({name:'other',role:'streamer'},settings));assert(api.matches({name:'other',role:'manager'},settings));
 assert(!api.matches({name:'other',role:'manager'},api.settings({managers:false})));
 assert(!api.matches({name:'Alice',role:'streamer'},api.settings({enabled:false,names:['Alice']})));
 assert.equal(api.settings({names:Array.from({length:60},(_,i)=>'user'+i)}).names.length,50);
});
test('important chat bounds message data and deduplicates IDs without dropping repeated text',()=>{
 const api=setup(),buffer=api.create(),filter=api.settings();buffer.reset('A');
 const item={id:'one',name:'방송인',text:'반복',role:'streamer',time:1};
 assert(buffer.add('A',[item],filter));assert(!buffer.add('A',[item],filter));
 buffer.add('A',[{...item,id:'two'}],filter);assert.equal(buffer.items.length,2);
 for(let i=0;i<150;i++)buffer.add('A',[{...item,id:'m'+i}],filter);
 assert.equal(buffer.items.length,152);assert.equal(buffer.items[0].id,'one');
 assert(!buffer.add('B',[item],filter));buffer.reset('B');assert.equal(buffer.items.length,0);
 assert.equal(api.message({id:'x',name:'n',text:'a'.repeat(2000),role:'admin'}).text.length,1000);
 assert.equal(api.message({id:'x',name:'n',text:'t',role:'admin'}).role,'');
 assert.equal(api.message({id:'x',name:'n',text:{}}),null);
});
test('channel selection preserves collected messages for the lifetime of the model',()=>{
 const api=setup(),buffer=api.create(),filter=api.settings();
 const message=(id,text,order)=>({id,name:'작성자',text,role:'streamer',order});
 buffer.reset('A');
 assert(buffer.add('A',[message('same','A 기록',100)],filter,'방송 A'));
 buffer.select('B');
 assert.equal(buffer.size,1);
 assert(buffer.add('B',[message('same','B 기록',200)],filter,'방송 B'));
 assert.equal(buffer.size,2);
 assert.equal(buffer.hasMultipleChannels,true);
 buffer.select('A');
 assert.equal(buffer.items.length,2);
 assert.equal(buffer.add('A',[message('same','A 기록 갱신',999)],filter,'방송 A'),true);
 assert.equal(buffer.size,2);
 assert.deepEqual(Array.from(buffer.items,item=>item.channelUid),['A','B']);
 assert.equal(buffer.items[0].text,'A 기록 갱신');
 buffer.select('B');
 buffer.applySettings(api.settings({excludedNames:['작성자']}),'B');
 assert.equal(buffer.size,1);
 assert.equal(buffer.itemsFor('A').length,1);
 assert.equal(buffer.itemsFor('B').length,0);
 assert.equal(buffer.hasMultipleChannels,false);
});
test('important chat messages still require exact frame source and CHZZK origin',()=>{
 const ctx=vm.createContext({});vm.runInContext(fs.readFileSync('src/shared/messages.js','utf8'),ctx);
 const source={},frame={contentWindow:source},data={source:'chzzk-multiview',type:'IMPORTANT_CHAT_BATCH',uid:'A',messages:[]};
 assert(ctx.CZMessages.isPlayerMessage({origin:'https://chzzk.naver.com',source,data},frame));
 assert(!ctx.CZMessages.isPlayerMessage({origin:'https://foreign.invalid',source,data},frame));
 assert(!ctx.CZMessages.isPlayerMessage({origin:'https://chzzk.naver.com',source:{},data},frame));
});

test('collected chat limits image segments and accepts only HTTPS Naver image CDN URLs',()=>{
 const api=setup(),base={id:'rich',name:'user',text:'hello',role:'streamer'};
 const valid='https://ssl.pstatic.net/emote.png';
 const item=api.message({...base,segments:[{type:'text',text:'<script>hello</script>'},...Array.from({length:12},()=>({type:'image',src:valid,alt:'웃음'})),{type:'image',src:'javascript:alert(1)',alt:'unsafe'}],badges:[{src:valid,alt:'스트리머'},{src:'https://pstatic.net.evil.invalid/a',alt:'bad'}]});
 assert.equal(item.segments.filter(part=>part.type==='image').length,12);assert.equal(item.badges.length,1);
 assert(item.segments.some(part=>part.type==='text' && part.text==='unsafe'));
 for(const url of ['data:image/svg+xml,bad','http://ssl.pstatic.net/a','https://user:pass@ssl.pstatic.net/a','https://evil.invalid/a'])assert.equal(api.imageUrl(url),'');
 assert.equal(api.imageUrl(valid),valid);
});

test('streamer, manager and partner default on and remain independently filterable',()=>{
 const api=setup(),filter=api.settings({names:[]});
 assert.equal(filter.streamers,true);assert.equal(filter.managers,true);assert.equal(filter.partners,true);
 const item=api.message({id:'partner',name:'파트너 사용자',text:'안녕하세요',role:'partner'});
 assert.equal(item.role,'partner');assert(api.matches(item,filter));assert(!api.matches(item,api.settings({partners:false})));
 assert(api.matches({name:'owner',role:'streamer'},api.settings({partners:false})));
 assert.equal(api.settings({streamers:false,managers:false}).partners,true);
});

test('excluded names take priority over every role and manual inclusion',()=>{
 const api=setup(),filter=api.settings({names:['Alice'],excludedNames:[' Alice ','ALICE',null]});
 assert.equal(filter.excludedNames.length,1);
 for(const role of ['streamer','manager','partner',''])assert(!api.matches({name:'alice',role},filter));
 assert(api.matches({name:'Alice2',role:'streamer'},filter));
 assert.equal(api.settings().excludedNames.length,0);
 assert.equal(api.settings({excludedNames:Array.from({length:60},(_,i)=>'user'+i)}).excludedNames.length,50);
 const buffer=api.create();buffer.reset('A');assert(!buffer.add('A',[{id:'x',name:'Alice',text:'blocked',role:'streamer'}],filter));
});
test('changing inclusion retains collected history and exclusion removes only that author',()=>{
 const api=setup(),buffer=api.create(),original=api.settings({names:['Alice','Bob']});buffer.reset('A');buffer.add('A',[{id:'a',name:'Alice',text:'old',time:1234},{id:'b',name:'Bob',text:'keep',time:5678}],original);
 buffer.applySettings(api.settings({names:['Alice','Bob','Charlie']}));assert.equal(buffer.items.length,2);assert.equal(buffer.items[1].time,5678);
 buffer.applySettings(api.settings({names:['Charlie'],excludedNames:['ALICE']}));assert.equal(buffer.items.length,1);assert.equal(buffer.items[0].id,'b');
 buffer.applySettings(api.settings({enabled:false}));assert.equal(buffer.items.length,1);
 buffer.add('A',[{id:'missing',name:'Bob',text:'historical metadata',updateOnly:true,time:9999}],original);assert.equal(buffer.items.length,1);
 buffer.add('A',[{id:'b',name:'Bob',text:'keep',updateOnly:true,time:9999}],original);assert.equal(buffer.items.length,1);assert.equal(buffer.items[0].time,9999);
 assert.equal(api.message({id:'unknown',name:'A',text:'x'}).time,null);
});

test('emote-only messages derive readable text and badge display remains a separate setting',()=>{
 const api=setup(),src='https://ssl.pstatic.net/emote.png';
 const item=api.message({id:'emote-only',name:'owner',text:'',segments:[{type:'image',src,alt:''}],nameColor:'rgb(12, 34, 56)',bodyColor:'url(https://evil.invalid)',badgesAfter:[{src,alt:'구독'}]});
 assert(item);assert.equal(item.text,'[이모티콘]');assert.equal(item.segments[0].type,'image');assert.equal(item.nameColor,'rgb(12, 34, 56)');assert.equal(item.bodyColor,'');assert.equal(item.badgesAfter.length,1);
 assert.equal(api.settings().hideBadges,false);assert.equal(api.settings({hideBadges:true}).hideBadges,true);
});

test('native badge shapes cannot carry script, events, links or external paint sources',()=>{
 const api=setup(),item=api.message({id:'badge',name:'owner',text:'body',badges:[{alt:'인증',svg:{viewBox:'0 0 16 16',color:'url(https://evil.invalid)',shapes:[{tag:'script',attrs:{onload:'alert(1)'}},{tag:'path',attrs:{d:'M1 1L15 1L8 15Z',fill:'url(https://evil.invalid)',href:'javascript:alert(1)',onload:'alert(1)',stroke:'rgb(0, 255, 0)'}}]}}]});
 const svg=item.badges[0].svg;assert.equal(svg.shapes.length,1);assert.equal(svg.color,'');assert.equal(svg.shapes[0].tag,'path');assert.equal(svg.shapes[0].attrs.fill,undefined);assert.equal(svg.shapes[0].attrs.href,undefined);assert.equal(svg.shapes[0].attrs.onload,undefined);assert.equal(svg.shapes[0].attrs.stroke,'rgb(0, 255, 0)');
});

test('collection keeps all batches and positions late metadata by original observed order',()=>{
 const api=setup(),buffer=api.create(),filter=api.settings({names:['A']});buffer.reset('channel');
 const item=(id,order)=>({id,name:'A',text:id,order});
 buffer.add('channel',[item('second',20),item('third',30)],filter);buffer.add('channel',[item('first',10)],filter);
 assert.deepEqual(Array.from(buffer.items,item=>item.id),['first','second','third']);
 buffer.add('channel',[{...item('second',999),time:123}],filter);assert.deepEqual(Array.from(buffer.items,item=>item.id),['first','second','third']);
 buffer.add('channel',Array.from({length:1200},(_,i)=>item('more'+i,1000+i)),filter);assert.equal(buffer.items.length,1203);assert.equal(buffer.items.at(-1).id,'more1199');
});

test('late updates from before clear cannot repopulate history',()=>{
 const api=setup(),buffer=api.create(),filter=api.settings({names:['A']});buffer.reset('A');
 const order=Date.now()*1000;buffer.add('A',[{id:'before',name:'A',text:'before',order}],filter);buffer.clear();
 buffer.add('A',[{id:'before',name:'A',text:'late metadata',order}],filter);assert.equal(buffer.size,0);
 buffer.add('A',[{id:'after',name:'A',text:'after',order:Date.now()*1000+1000}],filter);assert.equal(buffer.size,1);
});

test('author header counts preserve colors without double-counting metadata updates and clear/exclusion',()=>{
 const api=setup(),model=api.create(),filter=api.settings();model.reset('A');
 const message={id:'one',name:'작성자',text:'처음',role:'manager',nameColor:'rgb(12, 180, 80)'};
 model.add('A',[message,{...message,id:'two'}],filter);
 assert.equal(model.authors[0].count,2);assert.equal(model.authors[0].nameColor,message.nameColor);
 model.add('A',[{...message,text:'메타 갱신',nameColor:'#aabbcc'}],filter);
 assert.equal(model.authors[0].count,2);assert.equal(model.authors[0].nameColor,'#aabbcc');
 model.applySettings(api.settings({excludedNames:['작성자']}));assert.equal(model.authors.length,0);
 model.reset('A');model.add('A',[message],filter);model.clear();assert.equal(model.authors.length,0);
});

test('channel records, exclusions and clear operations are isolated by UID',()=>{
 const api=setup(),model=api.create(),base=api.settings();
 const item=(id,name,text)=>({id,name,text,role:'streamer'});
 model.reset('A');
 model.add('A',[item('same','작성자 A','A 기록')],base,'방송 A');
 model.select('B');
 model.add('B',[item('same','작성자 B','B 기록')],base,'방송 B');
 assert.equal(model.sizeFor('A'),1);assert.equal(model.sizeFor('B'),1);
 assert.equal(model.itemsFor('A')[0].text,'A 기록');
 assert.equal(model.itemsFor('B')[0].text,'B 기록');
 model.applySettings(api.settings({excludedNames:['작성자 A']}),'A');
 assert.equal(model.sizeFor('A'),0);assert.equal(model.sizeFor('B'),1);
 model.clear('A');
 assert.equal(model.sizeFor('A'),0);assert.equal(model.sizeFor('B'),1);
 assert.equal(model.latestFor('B').text,'B 기록');
});
test('channel-local manual targets and role switches can be combined without sharing local exclusions',()=>{
 const api=setup();
 const global={...api.settings(),streamers:false,managers:true,partners:true};
 const channelA={...api.settings(),names:['수동 A'],excludedNames:['차단 A']};
 const channelB={...api.settings(),names:['수동 B'],excludedNames:[]};
 assert(api.matches({name:'수동 A',role:''},channelA));
 assert(!api.matches({name:'수동 A',role:''},channelB));
 assert(!api.matches({name:'차단 A',role:'manager'},channelA));
 assert(api.matches({name:'일반 매니저',role:'manager'},global));
 assert(!api.matches({name:'일반 스트리머',role:'streamer'},global));
});
