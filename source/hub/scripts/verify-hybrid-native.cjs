const fs=require('fs'),path=require('path'),net=require('net'),crypto=require('crypto'),assert=require('assert');
const {spawn,spawnSync}=require('child_process');
const OBSWebSocket=require('../node_modules/obs-websocket-js').default;
const root=path.resolve(__dirname,'../../..');
const sandbox=path.resolve(process.env.HYBRID_OBS_SANDBOX||'');
const lua=path.resolve(process.env.HYBRID_TEST_LUA||'');
const close=path.resolve(process.env.HYBRID_OBS_CLOSE_HELPER||'');
const python=process.env.TALLY_TEST_PYTHON;
assert(sandbox.endsWith(path.join('.local','hybrid','obs-shutdown-sandbox')));
assert(fs.existsSync(lua)&&fs.existsSync(close)&&python);
const exe=path.join(sandbox,'bin','64bit','obs64.exe');
const cfg=path.join(sandbox,'config','obs-studio');
function put(name,data){const p=path.join(cfg,name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data);}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
(async()=>{
const p=await port(),password=crypto.randomBytes(20).toString('hex');
const ini='[General]\nFirstRun=true\nLanguage=en-US\n[Basic]\nProfile=HybridTally\nProfileDir=HybridTally\nSceneCollection=HybridTally\nSceneCollectionFile=HybridTally\n[BasicWindow]\nWarnBeforeExit=false\nPreviewEnabled=true\nSceneDuplicationMode=true\nEditPropertiesMode=true\n';
put('global.ini',ini);put('user.ini',ini);
put('basic/profiles/HybridTally/basic.ini','[General]\nName=HybridTally\n[Video]\nBaseCX=1280\nBaseCY=720\nOutputCX=1280\nOutputCY=720\nFPSCommon=30\n[Output]\nMode=Simple\n');
put('plugin_config/obs-websocket/config.json',JSON.stringify({first_load:false,server_enabled:true,server_port:p,alerts_enabled:false,auth_required:true,server_password:password}));
const sources=[];for(const i of [1,2]){sources.push({name:`Test Camera ${i}`,id:'color_source_v3',versioned_id:'color_source_v3',settings:{width:1280,height:720,color:0xff3030dd}});sources.push({name:`Test Scene ${i}`,id:'scene',settings:{items:[{name:`Test Camera ${i}`,id:i,visible:true,pos:{x:0,y:0},scale:{x:1,y:1},rot:0,align:5}]}});}
put('basic/scenes/HybridTally.json',JSON.stringify({name:'HybridTally',current_scene:'Test Scene 1',current_program_scene:'Test Scene 1',scene_order:[{name:'Test Scene 1'},{name:'Test Scene 2'}],sources,transition_duration:300,modules:{'scripts-tool':[{path:lua.replaceAll('\\','/'),settings:{}}]}}));
const marker=path.join(path.dirname(lua),'lua-smoke-ok.txt');if(fs.existsSync(marker))fs.unlinkSync(marker);
const child=spawn(exe,['--portable','--multi','--disable-updater','--disable-missing-files-check','--profile','HybridTally','--collection','HybridTally'],{cwd:path.dirname(exe),windowsHide:true,stdio:'ignore'});
const exited=new Promise(resolve=>child.once('exit',code=>resolve(code)));
const ws=new OBSWebSocket();ws.on('ConnectionError',()=>{});
try{
let connected=false;for(let i=0;i<100&&!connected;i++){assert(child.exitCode===null);try{await ws.connect(`ws://127.0.0.1:${p}`,password);connected=true;}catch{await sleep(150);}}
assert(connected);for(let i=0;i<100&&!fs.existsSync(marker);i++)await sleep(100);assert(fs.existsSync(marker),'Lua setup did not finish');
const snapshot=async()=>{const response=await ws.call('CallVendorRequest',{vendorName:'sunjooan-tally',requestType:'GetSnapshot'});assert(response.responseData.ready);return response.responseData;};
const names=list=>list.map(x=>x.name);
const check=(data,bus,camera)=>{
 const root=`Test Scene ${camera}`,source=`Test Camera ${camera}`;
 assert(names(data[`${bus}Scenes`]).includes(root),JSON.stringify(data[`${bus}Scenes`]));
 const row=data[`${bus}Views`].find(x=>x.name===root);assert(row&&names(row.visible).includes(source),JSON.stringify(data[`${bus}Views`]));
 assert(!names(data[`${bus}Scenes`]).includes(`Test Scene ${3-camera}`),JSON.stringify({bus,roots:data[`${bus}Scenes`],views:data[`${bus}Views`]}));
};
await ws.call('SetStudioModeEnabled',{studioModeEnabled:true});
for(const pgm of [1,2]){
 await ws.call('TriggerHotkeyByName',{hotkeyName:`camera_mix_hybrid.camera_${pgm}`});await sleep(250);
 await ws.call('SetCurrentPreviewScene',{sceneName:'Hybrid ME1 PGM Output'});
 await ws.call('TriggerStudioModeTransition');await sleep(500);
 check(await snapshot(),'program',pgm);
 await ws.call('SetCurrentPreviewScene',{sceneName:'Hybrid ME1 PGM Output'});
 await ws.call('TriggerHotkeyByName',{hotkeyName:`camera_mix_hybrid.camera_${3-pgm}`});await sleep(250);
 const data=await snapshot();check(data,'program',pgm);check(data,'preview',3-pgm);
 console.log(`PASS actual OBS Hybrid ME1: PGM scene/source camera ${pgm}, PVW camera ${3-pgm}, private-copy bus identities preserved`);
}
const data=await snapshot();assert(data.version===require('../package.json').version);
const result=spawnSync(python,[close,String(child.pid),exe],{windowsHide:true,encoding:'utf8'});assert(result.status===0,result.stderr);
assert.strictEqual(await Promise.race([exited,sleep(15000).then(()=>{throw Error('Normal shutdown timeout');})]),0);
console.log('PASS actual OBS vendor API + normal shutdown exit=0, SunjooAn '+data.version);
}finally{await ws.disconnect().catch(()=>{});if(child.exitCode===null){spawnSync(python,[close,String(child.pid),exe],{windowsHide:true});await Promise.race([exited,sleep(5000)]);if(child.exitCode===null)child.kill();}}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
