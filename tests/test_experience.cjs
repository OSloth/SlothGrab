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
    window.testXMD={settings,showSettings,openImagePicker,createDownloadButton,bindDownloadButton,currentViewer,resolveViewerMedia,closeDownloadMenu,put,stats,onMutations,ingest,activePosts,setLanguage:v=>uiLanguage=v,
       beginScan(){started=true;mount=(root,info)=>mounts.push(info.id);scan(true);},scan};
    return;
`+marker);
vm.runInNewContext(src,context);const x=context.testXMD;
const plain=v=>JSON.parse(JSON.stringify(v));
const settingsKey='xmd.settings.v1',logKey='xmd.settings.history.v1';
const p=id=>({key:'photo:'+id,type:'photo',url:'https://pbs.twimg.com/media/'+id+'?format=png&name=orig',ext:'png',quality:0});
const v=id=>({key:'video:'+id,type:'video',url:'https://video.twimg.com/ext_tw_video/'+id+'/pu/vid/640x360/a.mp4',ext:'mp4',quality:100});
const article=(id,items)=>{const root=new Node('article');root.info={user:'alice',id};root.items=items;body.append(root);return root;};
const config=v=>storage.set(settingsKey,{...v});
const menu=()=>doc.querySelector('[data-xmd-download-menu]');
const field=(d,k)=>d.walk().find(n=>n.dataset.xmdField===k);
const panel=()=>doc.querySelector('[data-xmd-panel]');
const click=(n,args)=>{assert(n);n.emit('click',args);};
const runTimers=ms=>{for(const [id,t] of [...timers])if(t.ms===ms&&timers.delete(id))t.fn();};
const a=article('100',[p('A'),v('777'),p('B'),p('C')]),button=x.createDownloadButton('下載媒體');
a.append(button);x.bindDownloadButton(button,()=>({root:a,info:a.info}));
click(button);assert(menu());assert.equal(actions.length,0);
assert(menu().querySelector('[data-xmd-select-images]'));click(menu().querySelector('[data-xmd-select-images]'));
let d=panel(),tiles=d.querySelectorAll('[data-xmd-picker-tile]'),save=d.querySelector('[data-xmd-picker-save]');
assert.equal(tiles.length,3);assert(tiles.every(t=>t.getAttribute('aria-pressed')==='true'));
click(tiles[1]);assert.equal(tiles[1].getAttribute('aria-pressed'),'false');
assert(save.textContent.includes('2 張'));click(save);assert.equal(actions.length,1);assert.deepEqual(plain(actions[0].scope.items.map(m=>m.key)),['photo:A','photo:C']);assert(!panel());
console.log('PASS menu, photo picker states, exact selected items, default all');
config({photoZip:true});x.openImagePicker(a,a.info,button);d=panel();tiles=d.querySelectorAll('[data-xmd-picker-tile]');save=d.querySelector('[data-xmd-picker-save]');
assert(save.textContent.includes('ZIP'));for(const tile of tiles)click(tile);assert(save.disabled);click(tiles[2]);assert(!save.disabled&&!save.textContent.includes('ZIP'));d.close();
console.log('PASS picker ZIP hint, zero-selection disabled, single-image behavior');
config({quickDownload:true,gifFormat:'webp',photoZip:true});const priorActions=actions.length;
assert.equal(x.settings().quickDownload,undefined);click(button);assert(menu());assert.equal(actions.length,priorActions);
assert.equal(menu().querySelector('button').dataset.xmdDownloadOption,'webp');x.closeDownloadMenu();
let prevented=false;button.emit('contextmenu',{preventDefault(){prevented=true;}});assert.equal(prevented,false);assert.equal(menu(),null);
button.emit('keydown',{shiftKey:true,key:'Enter',preventDefault(){prevented=true;}});assert.equal(prevented,false);assert.equal(menu(),null);
assert.equal(button.events.contextmenu,undefined);assert.equal(button.events.keydown,undefined);
click(button,{shiftKey:true});assert(menu());assert.equal(actions.length,priorActions);x.closeDownloadMenu();
click(button,{altKey:true});assert(menu());assert.equal(actions.length,priorActions);x.closeDownloadMenu();
button.emit('pointerdown',{pointerType:'mouse'});runTimers(500);assert.equal(menu(),null);
console.log('PASS legacy quick-mode ignored; regular post menu; no custom contextmenu or keyboard handlers');
x.showSettings();d=panel();assert.equal(field(d,'quickDownload'),undefined);let q=field(d,'photoZip');assert.equal(q.value,'true');q.value='false';q.emit('change');assert.equal(storage.get(settingsKey).photoZip,false);assert.equal(storage.get(settingsKey).quickDownload,undefined);assert.equal(storage.get(logKey)[0].key,'photoZip');
let folder=field(d,'folder');folder.value='../bad';folder.emit('input');assert.notEqual(storage.get(settingsKey).folder,'../bad');q.value='true';q.emit('change');assert.equal(storage.get(settingsKey).photoZip,true);
d.walk().find(n=>n.tagName==='BUTTON'&&n.textContent==='恢復預設').emit('click');assert.equal(storage.get(settingsKey).photoZip,false);
d.close();console.log('PASS retired option absent, valid autosave, settings change history and reset');
loc.pathname='/alice/status/200/photo/2';
const viewed=article('200',[p('X'),p('Y'),p('Z')]);
const viewedButton=x.createDownloadButton('下載媒體');viewed.append(viewedButton);
x.bindDownloadButton(viewedButton,()=>({root:viewed,info:viewed.info}));
x.put('200',viewed.items);
const surface=new Node('div');surface.setAttribute('role','dialog');body.append(surface);
const big=new Node('img');big.src=p('Y').url;big.rect={left:100,top:100,right:700,bottom:600,width:600,height:500};surface.append(big);
assert.equal(x.currentViewer(viewed,viewed.info).item.key,'photo:Y');
assert.equal(x.resolveViewerMedia(x.currentViewer(viewed,viewed.info),viewed).index,1);
assert.equal(x.currentViewer(a,a.info),null);
click(button);assert(!menu().querySelector('[data-xmd-current-image]'));x.closeDownloadMenu();
click(viewedButton);let option=menu().querySelector('[data-xmd-current-image]');assert(option);assert.equal(option.textContent,'下載目前圖片');
assert(menu().querySelector('[data-xmd-select-images]'));click(option);assert.equal(actions.at(-1).scope.viewer.item.key,'photo:Y');assert.equal(actions.at(-1).mode,'photo');assert.equal(actions.at(-1).root,viewed);
assert(!documentHasFloating());
console.log('PASS current image in matching post menu only; correct index, original options retained, no floating button');
click(viewedButton);option=menu().querySelector('[data-xmd-current-image]');let before=actions.length;loc.pathname='/alice/status/200/photo/3';click(option);assert.equal(actions.length,before);assert(messages.at(-1).includes('圖片已變更'));
click(viewedButton);assert(!menu().querySelector('[data-xmd-current-image]'));x.closeDownloadMenu();
big.src=p('Z').url;click(viewedButton);option=menu().querySelector('[data-xmd-current-image]');assert(option);click(option);assert.equal(actions.at(-1).scope.viewer.item.key,'photo:Z');
const rival=new Node('img');rival.src=p('Y').url;rival.rect=big.rect;surface.append(rival);
click(viewedButton);assert(!menu().querySelector('[data-xmd-current-image]'));x.closeDownloadMenu();rival.remove();
big.hidden=true;click(viewedButton);assert(!menu().querySelector('[data-xmd-current-image]'));x.closeDownloadMenu();big.hidden=false;
console.log('PASS route transition, ambiguous/sliding images, hidden media and stale menu selection blocked');
surface.remove();loc.pathname='/home';click(viewedButton);assert(!menu().querySelector('[data-xmd-current-image]'));x.closeDownloadMenu();
viewed.remove();loc.pathname='/alice/status/300/video/1';const modal=new Node('div');modal.dataset.testid='mediaViewer';body.append(modal);
const video=new Node('video');video.src=v('888').url;video.rect=big.rect;modal.append(video);
doc.fullscreenElement=modal;click(button);assert(!menu().querySelector('[data-xmd-current-image]'));assert.deepEqual(menu().querySelectorAll('[data-xmd-download-option]').map(n=>n.dataset.xmdDownloadOption),['mp4','gif','webp']);x.closeDownloadMenu();
assert(!documentHasFloating());doc.fullscreenElement=video;assert(!documentHasFloating());doc.fullscreenElement=null;modal.remove();loc.pathname='/home';
console.log('PASS fullscreen video has no floating control; ordinary MP4/GIF/WebP remain available');
function documentHasFloating(){return !!doc.querySelector('[data-xmd-viewer-button]');}
assert(!src.includes('mountViewer')&&!src.includes('data-xmd-viewer-button')&&!src.includes('viewerButton'));
for(let i=0;i<40;i++)article(String(1000+i),[p('M'+i)]);
x.beginScan();const initial=x.stats.postScans;assert.equal(initial,41);mounts.length=0;
const changed=body.querySelectorAll('article')[12];x.onMutations([{type:'attributes',target:changed}]);runTimers(70);assert.equal(x.stats.postScans-initial,1);assert.deepEqual(mounts,[changed.info.id]);
const extra=article('5555',[p('new')]);x.onMutations([{type:'childList',target:body,addedNodes:[extra],removedNodes:[]}]);runTimers(70);assert.equal(mounts.at(-1),'5555');assert.equal(x.stats.postScans-initial,2);
const newApi={rest_id:changed.info.id,extended_entities:{media:[{type:'photo',media_url_https:'https://pbs.twimg.com/media/API?format=png'}]}};
x.ingest(newApi);runTimers(70);assert.equal(x.stats.postScans-initial,3);assert.equal(mounts.at(-1),changed.info.id);
x.ingest(newApi);runTimers(70);assert.equal(x.stats.postScans-initial,3);
extra.remove();x.onMutations([{type:'childList',target:body,addedNodes:[],removedNodes:[extra]}]);assert(!x.activePosts.has(extra));
console.log('PASS incremental DOM/API scan: only affected posts; duplicate API response ignored; detached post pruned');
x.setLanguage('en');config({photoZip:true});x.openImagePicker(a,a.info,button);assert(panel().querySelector('[data-xmd-picker-save]').textContent.includes('Download 3 images'));panel().close();console.log('PASS English picker labels');
console.log('All offline experience checks passed.');
