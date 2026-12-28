// Offline checks for the real settings/history UI handlers; no browser or network required.
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'),path=require('node:path');
class Node {
 constructor(tag){this.tagName=tag.toUpperCase();this.nodeType=1;this.children=[];this.dataset={};this.attrs={};this.events={};this.style={setProperty(k,v){this[k]=v;}};this.value='';this.checked=false;this.disabled=false;this.open=false;this._text='';this.rect={left:10,top:10,right:260,bottom:210,width:250,height:200};this.offsetWidth=220;this.offsetHeight=220;}
 get firstChild(){return this._text?{textContent:this._text}:this.children[0]||{textContent:''};}
 get parentElement(){return this.parent||null;}
 get isConnected(){return this===body||!!this.parent?.isConnected;}
 get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
 set textContent(s){this._text=String(s);this.children=[];}
 append(...args){for(let n of args){if(typeof n==='string')n=Object.assign(new Node('span'),{textContent:n});n.remove();n.parent=this;this.children.push(n);}}
 remove(){if(this.parent){this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}}
 replaceChildren(...args){for(const n of [...this.children])n.remove();this._text='';this.append(...args);}
 addEventListener(e,fn){(this.events[e]??=[]).push(fn);}
 emit(e,arg={}){const event={target:this,preventDefault(){},stopPropagation(){},...arg};for(const f of this.events[e]||[])f(event);if(this['on'+e])this['on'+e](event);}
 setAttribute(k,v){this.attrs[k]=String(v);}
 getAttribute(k){return this.attrs[k]??null;}
 focus(){this.emit('focus');}
 setRangeText(t,a,b){this.value=this.value.slice(0,a)+t+this.value.slice(b);this.selectionStart=this.selectionEnd=a+t.length;}
 showModal(){this.open=true;}
 close(){this.open=false;this.emit('close');}
 contains(n){return this===n||this.children.some(c=>c.contains(n));}
 getBoundingClientRect(){return this.rect;}
 get currentSrc(){return this.src||'';}
 matches(s){
   return s.split(',').some(raw=>{
     let v=raw.trim();if(v.includes(' > '))return false;
     if(v.startsWith('#'))return this.id===v.slice(1);
     const tag=v.match(/^[a-z][\w-]*/i)?.[0];if(tag&&this.tagName!==tag.toUpperCase())return false;
     for(const m of v.matchAll(/\[([\w-]+)(?:([*]?=)"([^"]*)")?\]/g)){
       let val;
       if(m[1].startsWith('data-'))val=this.dataset[m[1].slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())];
       else if(m[1]==='open')val=this.open?'':undefined;
       else if(m[1]==='hidden')val=this.hidden?'':undefined;
       else val=this.attrs[m[1]]??this[m[1]];
       if(val===undefined||val===null)return false;
       if(m[2]==='='&&String(val)!==m[3])return false;
       if(m[2]==='*='&&!String(val).includes(m[3]))return false;
     }
     return !!(tag||v.includes('['));
   });
 }
 closest(s){for(let n=this;n;n=n.parent)if(n.matches(s))return n;return null;}
 walk(){return [this,...this.children.flatMap(n=>n.walk())];}
 querySelectorAll(s){return this.walk().slice(1).filter(n=>n.matches(s));}
 querySelector(s){return this.querySelectorAll(s)[0]||null;}
}
const body=new Node('body'),storage=new Map(),timers=new Map(),actions=[],messages=[],mounts=[];
let timerId=0;
const loc=new URL('https://x.com/home');
const doc={body,querySelectorAll:s=>body.querySelectorAll(s),querySelector:s=>body.querySelector(s),createElement:tag=>new Node(tag),createElementNS:(ns,tag)=>Object.assign(new Node(tag),{namespaceURI:ns}),fullscreenElement:null};
const context={URL,Blob,File,TextEncoder,Uint8Array,Uint32Array,DataView,ArrayBuffer,AbortController,performance,console,navigator:{language:'zh-TW'},document:doc,location:loc,innerWidth:1000,innerHeight:800,
 getComputedStyle:()=>({backgroundColor:'rgb(0, 0, 0)',visibility:'visible',display:'block',opacity:'1'}),
 setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id),
 GM_getValue:(k,d)=>storage.has(k)?structuredClone(storage.get(k)):d,GM_setValue:(k,v)=>storage.set(k,structuredClone(v)),GM_listValues:()=>[...storage.keys()],GM_deleteValue:k=>storage.delete(k),
 confirm:()=>true,actions,messages,mounts};
context.window=context;context.unsafeWindow=context;
let src=fs.readFileSync(path.join(__dirname,'../SlothGrab.user.js'),'utf8');
const marker='    installHooks();\n    if (document.readyState';
assert.equal(src.split(marker).length,2);
src=src.replace(marker,`    identify=root=>root.info||null;domMedia=root=>root.items||[];hasVideo=root=>(root.items||[]).some(m=>m.type!=='photo');
    attachMediaProgress=()=>{};toast=msg=>messages.push(msg);
    handleDownload=(root,info,button,mode,scope)=>{actions.push({root,info,mode,scope});};
    window.testXMD={settings,showSettings,showHistory,openImagePicker,createDownloadButton,bindDownloadButton,currentViewer,closeDownloadMenu,put,stats,onMutations,ingest,activePosts,setLanguage:v=>uiLanguage=v,
       beginScan(){started=true;mount=(root,info)=>mounts.push(info.id);scan(true);},scan};
    return;
`+marker);
vm.runInNewContext(src,context);const x=context.testXMD;
const settingsKey='xmd.settings.v1',logKey='xmd.settings.history.v1';
const get=(node,key)=>node.querySelector('[data-xmd-'+key+']');
const field=(d,k)=>d.walk().find(n=>n.dataset.xmdField===k);
const panel=()=>get(body,'panel');
const click=n=>{assert(n);n.emit('click');};
const change=(n,value,event='input')=>{n.value=value;n.emit(event);};
const paths=d=>get(d,'preview').querySelectorAll('code').map(n=>n.textContent);
x.showSettings();let d=panel(),file=field(d,'file'),folder=field(d,'folder'),zip=field(d,'photoZip'),format=field(d,'gifFormat');
assert.deepEqual(paths(d),['example_123456789_photo_01.jpg','example_123456789_video_02.mp4']);
assert(d.children.indexOf(get(d,'preview-box'))===d.children.indexOf(folder.parentElement)+1);
assert(d.children.indexOf(get(d,'guide'))===d.children.indexOf(get(d,'preview-box'))+1);
assert.equal(d.querySelectorAll('[data-xmd-preview]').length,1);
console.log('PASS filename preview position, default paths, single preview and guide placement');
change(file,'{user}_{media_id}_{index}');change(folder,'X/{user}/{type}');
assert.deepEqual(paths(d),['X/example/photo/example_ABC_01.jpg','X/example/video/example_987654321_02.mp4']);
assert.equal(storage.get(settingsKey).folder,'X/{user}/{type}');
change(format,'webp','change'); assert(paths(d)[1].endsWith('.webp'));
change(zip,'true','change');assert.deepEqual(paths(d),['X/example/photo/example_ABC_01.jpg','X/example/video/example_987654321_02.webp','X/example/photo/example_123456789_photos.zip']);
assert.equal(storage.get(settingsKey).photoZip,true);
console.log('PASS live template, folder, media ID, format and ZIP preview');
change(file,'{unknown}');assert(get(d,'preview').dataset.xmdPreviewError==='');assert.equal(paths(d).length,0);assert.equal(storage.get(settingsKey).file,'{user}_{media_id}_{index}');
change(file,'{user}_{index}');assert(!('xmdPreviewError' in get(d,'preview').dataset));assert.equal(paths(d).length,3);
change(folder,'../bad');assert(get(d,'preview').textContent.includes('相對路徑'));assert.equal(storage.get(settingsKey).folder,'X/{user}/{type}');
change(folder,'X/');assert(get(d,'preview').dataset.xmdPreviewError==='');change(folder,'X/{user}');
assert.equal(paths(d)[0],'X/example/example_01.jpg');
assert(storage.get(logKey).length>0);
console.log('PASS invalid templates do not overwrite saved settings; preview recovers');
file.selectionStart=file.selectionEnd=file.value.length;file.focus();click(get(d,'guide').querySelector('[data-xmd-token="type"]'));assert(file.value.endsWith('{type}'));assert(paths(d)[0].includes('_01photo.jpg'));
click(d.walk().find(n=>n.tagName==='BUTTON'&&n.textContent==='恢復預設'));
assert.deepEqual(paths(d),['example_123456789_photo_01.jpg','example_123456789_video_02.mp4']);d.close();
x.setLanguage('en');x.showSettings();d=panel();assert(get(d,'preview-box').textContent.includes('Save path preview (example)'));change(field(d,'file'),'');assert(get(d,'preview').textContent.includes('Cannot preview: Filename cannot be empty'));d.close();
console.log('PASS token insertion, reset, English preview and error');
function addRecord(i,type='photo'){
 const ext=type==='photo'?'jpg':'mp4';
 const mediaId=type==='photo'?'photo:M'+i:'video:'+i;
 storage.set('xmd.history.v1.'+encodeURIComponent(mediaId),{user:i<5?'matching':'alice',name:'sample_'+i+'.'+ext,tweetId:String(10000+i),mediaId,type,ext,url:type==='photo'?'https://pbs.twimg.com/media/M'+i+'?format=jpg':'https://video.twimg.com/ext_tw_video/'+i+'/pu/vid/sample.mp4',savedAt:new Date(1700000000000+i*1000).toISOString(),status:'submitted'});
}
for(let i=0;i<35;i++)addRecord(i);
x.setLanguage('zh-TW');x.showHistory();d=panel();
let toolbar=get(d,'history-toolbar'),prev=get(d,'history-prev'),next=get(d,'history-next'),page=get(d,'history-page'),summary=get(d,'history-summary'),result=get(d,'records'),search=get(d,'search'),filter=d.querySelector('select');
const rows=()=>result.querySelectorAll('[data-xmd-record]');
assert(d.children.indexOf(toolbar)<d.children.indexOf(result));assert.equal(d.querySelectorAll('[data-xmd-history-toolbar]').length,1);
assert.equal(rows().length,30);assert.equal(page.textContent,'第 1/2 頁');assert.equal(summary.textContent,'共 35 筆');assert(prev.disabled&&!next.disabled);assert.equal(prev.getAttribute('aria-label'),'上一頁');
d.scrollTop=1500;click(next);assert.equal(d.scrollTop,0);assert.equal(rows().length,5);assert.equal(page.textContent,'第 2/2 頁');assert(next.disabled&&!prev.disabled);
assert(rows()[0].textContent.includes('sample_4.jpg'));click(next);assert.equal(page.textContent,'第 2/2 頁');click(prev);assert.equal(rows().length,30);click(prev);assert.equal(page.textContent,'第 1/2 頁');
console.log('PASS top pagination, 30/5 records, page bounds and scroll reset');
click(next);d.scrollTop=500;change(search,'matching');assert.equal(page.textContent,'第 1/1 頁');assert.equal(summary.textContent,'共 35 筆 · 符合 5 筆');assert.equal(rows().length,5);assert(prev.disabled&&next.disabled);assert.equal(d.scrollTop,0);
change(search,'does-not-exist');assert.equal(rows().length,0);assert.equal(page.textContent,'第 1/1 頁');assert(result.textContent.includes('沒有符合'));
change(search,'');change(filter,'video','change');assert.equal(rows().length,0);addRecord(35,'video');click(get(d,'history-refresh'));assert.equal(rows().length,1);assert.equal(summary.textContent,'共 36 筆 · 符合 1 筆');
change(filter,'','change');click(next);assert.equal(rows().length,6);
while(page.textContent==='第 2/2 頁')click(get(rows()[0],'remove'));
assert.equal(rows().length,30);assert.equal(page.textContent,'第 1/1 頁');assert(prev.disabled&&next.disabled);assert.equal(summary.textContent,'共 30 筆');d.close();
console.log('PASS search, type filtering, refresh, delete and automatic page clamp');
x.setLanguage('en');x.showHistory();d=panel();assert.equal(get(d,'history-summary').textContent,'30 total');assert.equal(get(d,'history-page').textContent,'Page 1/1');assert.equal(get(d,'history-next').getAttribute('aria-label'),'Next page');click(get(d,'clear'));assert.equal(get(d,'history-summary').textContent,'0 total');assert(get(d,'records').textContent.includes('No matching downloads'));assert.equal(get(d,'history-page').textContent,'Page 1/1');
console.log('PASS English pagination and empty history');
const script=fs.readFileSync(path.join(__dirname,'../SlothGrab.user.js'),'utf8');
assert.match(script,/\[data-xmd-history-toolbar\]\{position:sticky;top:0;/);
assert.match(script,/\[data-xmd-preview-row\].*minmax\(0,1fr\)/);
console.log('PASS sticky toolbar and responsive path wrapping styles');
