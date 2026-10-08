const fs=require('fs'), path=require('path'), net=require('net'), crypto=require('crypto');
const {spawn,spawnSync}=require('child_process');
const OBSWebSocket=require('../node_modules/obs-websocket-js').default;
const assert=require('assert');
const root=path.resolve(__dirname,'../../..');
const sandbox=path.join(root,'.build-tools','obs-shutdown-sandbox');
const executable=path.join(sandbox,'bin','64bit','obs64.exe');
const baseline=process.env.TALLY_TEST_BASELINE==='true';
const python=process.env.TALLY_TEST_PYTHON;
assert(python,'Set TALLY_TEST_PYTHON to Python executable');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function put(name,data){const p=path.join(sandbox,'config','obs-studio',name); fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data);}
async function freePort(){const s=net.createServer(); await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
async function cycle(index,polling=true){
  const port=await freePort(), password=crypto.randomBytes(20).toString('hex');
  const cfg='[General]\nFirstRun=true\nLanguage=en-US\n[Basic]\nProfile=TallyShutdown\nProfileDir=TallyShutdown\nSceneCollection=TallyShutdown\nSceneCollectionFile=TallyShutdown\n[BasicWindow]\nWarnBeforeExit=false\nPreviewEnabled=true\n';
  put('global.ini',cfg);put('user.ini',cfg);
  put('basic/profiles/TallyShutdown/basic.ini','[General]\nName=TallyShutdown\n[Video]\nBaseCX=1280\nBaseCY=720\nOutputCX=1280\nOutputCY=720\nFPSCommon=30\n[Output]\nMode=Simple\n');
  put('basic/scenes/TallyShutdown.json',JSON.stringify({name:'TallyShutdown',current_scene:'Shutdown Scene',current_program_scene:'Shutdown Scene',scene_order:[{name:'Shutdown Scene'}],sources:[{name:'Shutdown Scene',id:'scene',settings:{items:[]}}],transition_duration:300}));
  put('plugin_config/obs-websocket/config.json',JSON.stringify({first_load:false,server_enabled:true,server_port:port,alerts_enabled:false,auth_required:true,server_password:password}));
  const child=spawn(executable,['--portable','--multi','--disable-updater','--disable-missing-files-check','--profile','TallyShutdown','--collection','TallyShutdown'],{cwd:path.dirname(executable),windowsHide:true,stdio:'ignore'});
  const exited=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));
  const ws=new OBSWebSocket();ws.on('ConnectionError',()=>{});let timer,count=0,pending=false;
  try{
    let connected=false;
    for(let i=0;i<120&&!connected;i++){if(child.exitCode!==null)throw Error('Isolated OBS exited during startup');try{await ws.connect(`ws://127.0.0.1:${port}`,password);connected=true;}catch{await pause(250);}}
    assert(connected,'Isolated OBS websocket startup failed');
    let ready=false;
    for(let i=0;i<80&&!ready;i++){try{const r=baseline ? await ws.call('GetSceneList') : await ws.call('CallVendorRequest',{vendorName:'sunjooan-tally',requestType:'GetSnapshot'});ready=baseline ? Array.isArray(r.scenes) : r.responseData.ready===true;}catch{}await pause(50);}
    assert(ready,'Native bridge request never became ready');
    if(polling)timer=setInterval(async()=>{if(pending)return;pending=true;try{await ws.call('CallVendorRequest',{vendorName:'sunjooan-tally',requestType:'GetSnapshot'});count++;}catch{}finally{pending=false;}},10);
    await pause(300+(index%4)*17);
    const close=spawnSync(python,[path.join(__dirname,'close-isolated-obs.py'),String(child.pid),executable],{windowsHide:true,encoding:'utf8'});
    assert(close.status===0,close.stderr||'Normal close helper failed');
    const result=await Promise.race([exited,pause(15000).then(()=>{throw Error('Isolated OBS normal shutdown timeout');})]);
    assert.strictEqual(result.code,0,`OBS shutdown crashed: ${result.code}`);
    console.log(`PASS isolated OBS normal shutdown ${index}: polling=${polling}, vendor requests=${count}, exit=0`);
  }finally{if(timer)clearInterval(timer);await ws.disconnect().catch(()=>{});if(child.exitCode===null){child.kill();await exited;}}
}
(async()=>{for(let i=1;i<=(baseline?1:6);i++)await cycle(i,!baseline&&i<=5);})().catch(e=>{console.error(e.message);process.exitCode=1;});
