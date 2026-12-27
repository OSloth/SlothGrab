// Offline integration checks: real script paths and ZIP bytes, mocked page/GM boundaries.
// Requires Node.js 20+ and Python 3 (standard-library ZIP decoder), no third-party modules.
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm'), os=require('node:os'), path=require('node:path');
const {execFileSync}=require('node:child_process');
let src=fs.readFileSync(path.join(__dirname,'../XMediaDownloader.user.js'),'utf8');
const marker='    installHooks();\n    if (document.readyState';
assert.equal(src.split(marker).length,2);
src=src.replace(marker,`    // Test seams: no browser DOM/network, but real queue, ZIP, filename and history.
    identify=root=>root.info;
    domMedia=root=>root.items;
    hasVideo=root=>root.items.some(m=>m.type!=='photo');
    setState=(button,state,label)=>{button.state=state;button.label=label;};
    toast=message=>messages.push(message);
    startMediaProgress=(name,label)=>{
        const c=new AbortController();controllers.push(c);
        return {signal:c.signal,update(stage,text,percent){progress.push({name,label,stage,text,percent});},close(){closed++;}};
    };
    acquireGIFSource=async ()=>new Blob(['video fixture'],{type:'video/mp4'});
    window.testXMD={handleDownload,downloadChoices,setLanguage:value=>uiLanguage=value,trackedPhotoZip,buildPhotoZip,crc32,archivePath,settings,filename,records,historyKey,redownloadHistory,photoSource};
    return;
`+marker);
const storage=new Map(), saves=[], requests=[], messages=[], controllers=[], progress=[], objectURLs=new Map();
let closed=0, failureUrl='', pending=false, waiting=[], failSave=false, overrideMime='', redirect='';
class TestURL extends URL{
 static createObjectURL(blob){const href='blob:zip-test/'+objectURLs.size;objectURLs.set(href,blob);return href;}
 static revokeObjectURL(href){objectURLs.delete(href);}
}
const context={URL:TestURL,Blob,File,TextEncoder,Uint8Array,Uint32Array,DataView,ArrayBuffer,AbortController,performance,console,
 navigator:{language:'zh-TW'}, document:{body:{append(){}},createElement(tag){assert.equal(tag,'a');return {dataset:{},style:{},click(){saves.push({name:this.download,file:objectURLs.get(this.href),native:true});},remove(){}};}},
 setTimeout:(fn,ms)=>{if(ms===900)fn();else if(ms!==60000)return setTimeout(fn,ms);},clearTimeout,
 storage,saves,requests,messages,controllers,progress,
 get closed(){return closed},set closed(v){closed=v},
 GM_info:{downloadMode:'browser'},GM_getValue:(k,d)=>storage.get(k)??d,GM_setValue:(k,v)=>storage.set(k,v),
 GM_listValues:()=>[...storage.keys()],GM_deleteValue:k=>storage.delete(k),
 GM_download:o=>{if(failSave){o.onerror({error:'save failed'});return;}saves.push({name:o.name,file:o.url});o.onload();},
 GM_xmlhttpRequest:o=>{
    requests.push(o.url);const callback=()=>{if(o.url===failureUrl){o.onload({status:500});return;}
      const bytes=Buffer.from('original:'+o.url);
      o.onload({status:200,finalUrl:redirect||o.url,response:new Blob([bytes],{type:overrideMime||'image/png'})});};
    if(pending){const r={callback,aborted:false};waiting.push(r);return {abort(){r.aborted=true;}};}
    queueMicrotask(callback);return {abort(){}};
 }};
context.window=context;context.unsafeWindow=context;vm.runInNewContext(src,context);
const x=context.testXMD;
const photo=id=>({key:'photo:'+id,type:'photo',url:'https://pbs.twimg.com/media/'+id+'?format=png&name=orig',ext:'png',quality:0});
const post=(id,items)=>({info:{user:'alice',id},items});
const run=async (id,items,mode='photo')=>{const root=post(id,items),button={disabled:false};await x.handleDownload(root,root.info,button,mode);return button;};
const config=(data={})=>storage.set('xmd.settings.v1',{folder:'X/{user}/{type}',...data});
const hist=id=>x.records().filter(r=>r.tweetId===id);
const tick=()=>new Promise(r=>setImmediate(r));
async function readZip(save,expected){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'xmd-zip-')),file=path.join(dir,'test.zip');
  try{
    assert.equal(save.file.type,'application/zip');if(!save.native)assert.equal(save.file.name,path.basename(save.name));
    fs.writeFileSync(file,Buffer.from(await save.file.arrayBuffer()));
    const result=JSON.parse(execFileSync(process.env.PYTHON||'python3',['-c',`import zipfile, json, sys
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 print(json.dumps([(i.filename,z.read(i).decode('utf-8'),i.compress_type) for i in z.infolist()]))`,file],{encoding:'utf8'}));
    assert.deepEqual(result,expected.map(([n,p])=>[n,'original:'+p.url,0]));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
(async()=>{
 assert.equal(x.crc32(Buffer.from('123456789')),0xcbf43926);
 const p=[photo('A'),photo('B'),photo('C')];
 config();await run('101',p);assert.equal(saves.length,3);assert(hist('101').every(r=>!r.archivePath));
 console.log('PASS existing settings: individual images remain default');
 config({photoZip:true});saves.length=0;await run('102',p);assert.equal(saves.length,1);
 assert.equal(saves[0].name,'X/alice/photo/alice_102_photos.zip');
 await readZip(saves[0],p.map((v,i)=>['alice_102_photo_0'+(i+1)+'.png',v]));
 assert.equal(hist('102').length,3);assert(hist('102').every(r=>r.archivePath===saves[0].name&&r.status==='saved'));
 console.log('PASS real ZIP: CRC, source bytes, file order, folder, per-image history');
 saves.length=0;await run('103',[p[0]]);assert.equal(saves.length,1);assert(saves[0].name.endsWith('.png'));
 // The same visible action, with unchanged label and order, follows the current setting.
 const fixture=post('104',p), getMenu=()=>JSON.stringify(x.downloadChoices(fixture,fixture.info));
 config({photoZip:true});assert.equal(getMenu(),JSON.stringify([['photo','下載圖片']]));
 saves.length=0;await run('104',p,'photo');assert.equal(saves.length,1);assert(saves[0].name.endsWith('.zip'));
 config({photoZip:false});assert.equal(getMenu(),JSON.stringify([['photo','下載圖片']]));
 saves.length=0;await run('104',p,'photo');assert.equal(saves.length,3);assert(saves.every(s=>s.name.endsWith('.png')));
 x.setLanguage('en');assert.equal(getMenu(),JSON.stringify([['photo','Download images']]));
 config({photoZip:true});assert.equal(getMenu(),JSON.stringify([['photo','Download images']]));
 x.setLanguage('zh-TW');
 console.log('PASS fixed single download action: ZIP setting changes actual files, not menu (both languages)');

 config({photoZip:true,file:'測試'});saves.length=0;await run('106',p);
 await readZip(saves[0],[['測試.png',p[0]],['測試_2.png',p[1]],['測試_3.png',p[2]]]);
 console.log('PASS Unicode and duplicate custom names are safe');
 config({photoZip:true});saves.length=0;failureUrl=p[1].url;await run('107',p);failureUrl='';
 assert.equal(saves.length,0);assert.equal(hist('107').length,0);assert(messages.at(-1).includes('ZIP 打包失敗'));
 failSave=true;await run('108',p);failSave=false;assert.equal(hist('108').length,0);
 assert.equal(saves.length,0); console.log('PASS source/save failure does not write incomplete ZIP or history');
 pending=true; waiting.length=0;
 const job=run('109',p);
 while(!waiting.length)await tick();
 const abort=controllers.at(-1);
 abort.abort();await job;pending=false;
 assert(waiting[0].aborted);assert.equal(hist('109').length,0);assert.equal(saves.length,0);
 console.log('PASS cancel aborts active request without archive/history');
 await run('110',p);await run('110',p);assert.equal(saves.length,2);
 assert.equal(hist('110').length,3);
 const rec=hist('110')[0];await x.redownloadHistory(rec);
 assert(saves.at(-1).name.endsWith('.png'));assert(!x.records().find(r=>r.key===rec.key).archivePath);
 console.log('PASS repeat ZIP and individual history redownload');
 redirect='https://example.com/image.png';await assert.rejects(x.photoSource(p[0]),/CDN/);redirect='';
 overrideMime='text/html';await assert.rejects(x.photoSource(p[0]),/圖片格式/);overrideMime='';
 console.log('PASS CDN and MIME validation');
 // Mixed post: video retrieval mocked only at the source boundary; keep actual MP4 save and queue.
 const video={key:'video:777',type:'video',url:'https://video.twimg.com/ext_tw_video/777/pu/vid/640x360/a.mp4',ext:'mp4',quality:100};
 const mixedFixture=post('111',[p[0],video,p[1]]);
 config({photoZip:false});const mixedMenu=JSON.stringify(x.downloadChoices(mixedFixture,mixedFixture.info));
 config({photoZip:true});assert.equal(JSON.stringify(x.downloadChoices(mixedFixture,mixedFixture.info)),mixedMenu);
 assert.equal(x.downloadChoices(mixedFixture,mixedFixture.info).length,3);
 saves.length=0;await run('111',[p[0],video,p[1]],'mp4');
 assert.equal(saves.length,2);
 const zip=saves.find(s=>s.name.endsWith('.zip')),mp4=saves.find(s=>s.name.endsWith('.mp4'));
 assert.equal(mp4.name,'X/alice/video/alice_111_video_02.mp4');
 await readZip(zip,[['alice_111_photo_01.png',p[0]],['alice_111_photo_03.png',p[1]]]);
 assert.equal(hist('111').length,3);console.log('PASS mixed post: ZIP images + independent MP4, original media indices');
 // No-folder path: exercise the native download attribute and status through a minimal DOM seam.
 storage.set('xmd.settings.v1',{photoZip:true});saves.length=0;await run('112',p);
 assert.equal(saves.length,1);assert(saves[0].native);assert.equal(saves[0].name,'alice_112_photos.zip');
 await readZip(saves[0],p.map((v,i)=>['alice_112_photo_0'+(i+1)+'.png',v]));
 assert(hist('112').every(r=>r.status==='submitted'));
 console.log('PASS root ZIP: native download name and submitted status (mock DOM)');
 console.log('All offline ZIP integration checks passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
