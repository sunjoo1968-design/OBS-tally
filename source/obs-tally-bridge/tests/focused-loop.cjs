const {createRequire}=require("module"),path=require("path"),cp=require("child_process")
const req=createRequire(path.resolve("dist/mixer/obs/ObsConnector.js")),ts=req("typescript"),WebSocket=req("ws"),Config=req("./ObsConfiguration").default
const src=cp.execFileSync("git",["show","obs-link-tally-v1.10.0:source/hub/src/mixer/obs/ObsConnector.ts"],{encoding:"utf8"})
const prev={},mp=req("@msgpack/msgpack")
new Function("require","exports",ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2019,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText)(req,prev)
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function run(Connector,version){
 const frames=[0,1,2].map(i=>JSON.parse(require("fs").readFileSync(path.resolve(process.argv[2],"sample")+(version==='1.10.0'?110:111)+"-"+i+".json","utf8")));  const server=new WebSocket.Server({host:'127.0.0.1',port:0})
 await new Promise(r=>server.once('listening',r))
 let socket,program,scene='Scene0',enabled=true,inBytes=0,outBytes=0,count=0
 const names=Array.from({length:300},(_,i)=>'Scene'+i),n=name=>({name})
 function send(op,d){const msg=mp.encode({op,d});outBytes+=Buffer.byteLength(msg);socket.send(msg)}
 server.on('connection',ws=>{
  socket=ws;send(0,{obsWebSocketVersion:'5.0.0',rpcVersion:1})
  ws.on('message',raw=>{
   const {op,d}=mp.decode(raw)
   if(op===1){send(2,{negotiatedRpcVersion:1});return}
   if(op!==6)return
   inBytes+=raw.length;count++
   const {requestType,requestId,requestData}=d
   let responseData={}
   const vis=x=>x==='Scene0'&&!enabled?[]:[n('Cam'+x)]
   if(requestType==='GetSceneList')responseData={scenes:names.map(sceneName=>({sceneName})),currentProgramSceneName:scene}
   if(requestType==='GetSceneItemList')responseData={sceneItems:[{sceneItemId:1,sourceName:'Cam'+requestData.sceneName,sceneItemEnabled:!!vis(requestData.sceneName).length}]}
   if(requestType==='GetStudioModeEnabled')responseData={studioModeEnabled:false}
   if(requestType==='CallVendorRequest'){
    const busOnly=!!requestData.requestData?.busOnly
    responseData={responseData:{busRevision:requestData?.requestData?.watchBus?rev:undefined,protocol:1,ready:true,collection:'Test',busOnly,scenes:busOnly?[]:names.map(name=>({name,all:[n('Cam'+name)],visible:vis(name)})),programScenes:[n(scene)],previewScenes:[],programViews:[{name:scene,visible:vis(scene)}],previewViews:[]}}
   }
   if(requestType==='CallVendorRequest' && (requestData?.requestData?.targets || requestData?.requestData?.watchId)) {
     const data=responseData.responseData
     if(!requestData.requestData.watchId && requestData.requestData.targets.length!==8)throw Error("targets")
     data.focused=true;data.watchId=1;data.busOnly=true;last=scene+enabled
     delete data.scenes;delete data.programScenes;delete data.previewScenes
   }
   if(requestType==='CallVendorRequest' && responseData.responseData.busOnly) {
    responseData.responseData={...frames[scene==='Scene1'?2:enabled?0:1],busRevision:rev,...(version==='1.11.0'?{watchId:1}:{})}
   }
   send(7,{requestType,requestId,requestStatus:{result:true,code:100},responseData})
  })
 })
 const cfg=new Config();cfg.setNativeTally(true);cfg.setPort(server.address().port)
 const c=new Connector(cfg,{configuration:{getTallies:()=>["Scene0","Scene1","Scene2","Scene3"].map(x=>({getPatchChannelIds:()=>[x,"obs-scene-source:"+x+":Camera"+x.slice(-1)]}))},notifyChannels(){},notifyMixerIsConnected(){},notifyMixerIsDisconnected(){},notifyProgramPreviewChanged(p){program=p}})
 const times=[]
 let rev=0, last='', pulse=0, messages=0
 const ticker=setInterval(()=>{
   if(!program)return
   const sig=scene+enabled
   if(sig!==last||Date.now()-pulse>=1000){
    if(sig!==last)rev++
    last=sig;pulse=Date.now();messages++
    send(5,{eventType:'VendorEvent',eventIntent:512,eventData:{vendorName:'sunjooan-tally',eventType:'BusRevision',eventData:{revision:rev}}})
   }
 },80)
 try{
  c.connect();await wait(2100);console.log("startup",version,count)
  if(!program?.includes('obs-source:Camera2'))throw Error('init')
  inBytes=outBytes=count=messages=0
  await wait(6000)
  console.log({idle:version,count,messages,bytes:inBytes+outBytes})
  inBytes=outBytes=count=messages=0
  for(let k=0;k<24;k++){
   const start=performance.now()
   if(k%4<2){
    enabled=!enabled;send(5,{eventType:'SceneItemEnableStateChanged',eventIntent:128,eventData:{sceneName:'Scene0',sceneItemId:1,sceneItemEnabled:enabled}})
   }else{
    scene=scene==='Scene0'?'Scene1':'Scene0';send(5,{eventType:'CurrentProgramSceneChanged',eventIntent:4,eventData:{sceneName:scene}})
   }
   while(!program?.includes(scene)||(scene==='Scene0'&&program.includes('obs-source:Camera2')!==enabled)){
     if(performance.now()-start>500)throw Error('mismatch '+k)
     await wait(1)
   }
   times.push(performance.now()-start);await wait(Math.max(0,250-(performance.now()-start)))
  }
  times.sort((a,b)=>a-b)
  console.log(JSON.stringify({version,count,messages,bytes:outBytes+inBytes,changes:times.length,median:times[12],p95:times[22],max:times[23]}))
 }finally{clearInterval(ticker);c.disconnect();socket?.terminate();server.close()}
}
(async()=>{await run(prev.default,'1.10.0');await run(req('./ObsConnector').default,'1.11.0')})().catch(e=>{console.error(e);process.exitCode=1})
