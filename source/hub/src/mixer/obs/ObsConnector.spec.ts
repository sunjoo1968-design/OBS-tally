import { EventEmitter } from 'events'
import OBSWebSocket, { EventSubscription } from 'obs-websocket-js'
import ObsConnector from './ObsConnector'
import ObsConfiguration, { ObsConfigurationLiveMode } from './ObsConfiguration'

jest.mock('obs-websocket-js', () => ({
    __esModule: true,
    ...jest.requireActual('obs-websocket-js'),
    default: jest.fn(),
}))

function deferred<T = any>() {
    let resolve!: (value: T) => void
    let reject!: (error: Error) => void
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
    return {promise, resolve, reject}
}

async function flush() { for (let i = 0; i < 80; i++) await Promise.resolve() }
async function advance(ms: number) { jest.advanceTimersByTime(ms); await flush() }

const sceneItem = (sourceName: string, extra = {}) => ({sourceName, sceneItemEnabled: true, ...extra})

class MockClient extends EventEmitter {
    connect = jest.fn(async (...args: any[]) => ({}))
    disconnect = jest.fn().mockResolvedValue(undefined)
    items: {[name: string]: any[]} = {A: [sceneItem('Cam1')], B: [sceneItem('Cam2')]}
    call = jest.fn(async (type: string, data?: any): Promise<any> => {
        if (type === 'GetSceneList') return {scenes: [{sceneName: 'A'}, {sceneName: 'B'}], currentProgramSceneName: 'A'}
        if (type === 'GetSceneItemList' || type === 'GetGroupSceneItemList') return {sceneItems: this.items[data.sceneName] || []}
        if (type === 'GetStudioModeEnabled') return {studioModeEnabled: true}
        if (type === 'GetCurrentPreviewScene') return {sceneName: 'B'}
        if (type === 'GetVersion') return {sceneName: 'A'}
        return {outputActive: false, outputPaused: false}
    })
}

let connector: ObsConnector
let clients: MockClient[]
let communicator: any
let first: MockClient
function create(mode: ObsConfigurationLiveMode = 'always') {
    const configuration = new ObsConfiguration()
    configuration.setLiveMode(mode)
    communicator = {
        notifyChannels: jest.fn(), notifyProgramPreviewChanged: jest.fn(),
        notifyMixerIsConnected: jest.fn(), notifyMixerIsDisconnected: jest.fn(),
    }
    clients = []
    first = new MockClient()
    ;(OBSWebSocket as unknown as jest.Mock).mockImplementation(() => {
        const client = clients.length === 0 ? first : new MockClient()
        clients.push(client)
        return client
    })
    connector = new ObsConnector(configuration, communicator)
    return first
}
async function start() { connector.connect(); await flush(); await advance(0) }
function tally() { return communicator.notifyProgramPreviewChanged.mock.calls.slice(-1)[0] }

describe('OBS v5 broadcast stability', () => {
    beforeEach(() => {
        jest.useFakeTimers()
        jest.spyOn(console, 'log').mockImplementation(() => {})
        jest.spyOn(console, 'error').mockImplementation(() => {})
    })
    afterEach(async () => {
        if (connector) connector.disconnect()
        await flush()
        jest.clearAllTimers()
        jest.useRealTimers()
        jest.restoreAllMocks()
    })

    test('identifies with v5 subscriptions and expands program/preview sources', async () => {
        create(); await start()
        expect(first.connect).toHaveBeenCalledWith('ws://127.0.0.1:4455', undefined, expect.objectContaining({rpcVersion: 1}))
        const mask = first.connect.mock.calls[0][2].eventSubscriptions
        expect(mask & EventSubscription.Config).toBeTruthy()
        expect(mask & EventSubscription.SceneItems).toBeTruthy()
        expect(tally()).toEqual([
            ['A', 'obs-source:Cam1', 'obs-scene-source:A:Cam1'],
            ['B', 'obs-source:Cam2', 'obs-scene-source:B:Cam2'],
        ])
        const channels = communicator.notifyChannels.mock.calls.slice(-1)[0][0]
        expect(channels.find(channel => channel.id === 'obs-scene-source:A:Cam1')).toMatchObject({
            name: 'Cam1', contextId: 'A', contextName: 'A', contextType: 'scene',
        })
        expect(connector.isConnected()).toBe(true)
    })

    test('connect is idempotent and explicit disconnect blocks a late handshake', async () => {
        const client = create(); const handshake = deferred()
        client.connect.mockReturnValue(handshake.promise)
        connector.connect(); connector.connect(); connector.disconnect()
        handshake.resolve({}); await flush(); await advance(20000)
        expect(clients).toHaveLength(1)
        expect(client.call).not.toHaveBeenCalled()
        expect(communicator.notifyMixerIsConnected).not.toHaveBeenCalled()
        expect(connector.isConnected()).toBe(false)
    })

    test('a closed socket clears tally and reconnects once using a fresh client', async () => {
        create(); await start()
        first.emit('ConnectionError', new Error('network lost'))
        first.emit('ConnectionClosed', new Error('duplicate close'))
        expect(tally()).toEqual([null, null])
        expect(connector.isConnected()).toBe(false)
        await advance(999); expect(clients).toHaveLength(1)
        await advance(1); await advance(0)
        expect(clients).toHaveLength(2)
        first.emit('CurrentProgramSceneChanged', {sceneName: 'old socket'})
        expect(tally()[0]).toContain('A')
        connector.disconnect(); await advance(30000)
        expect(clients).toHaveLength(2)
    })

    test('authentication failure has bounded exponential retries', async () => {
        const client = create(); client.connect.mockRejectedValue(new Error('Authentication failed'))
        connector.connect(); await flush()
        expect(connector.isConnected()).toBe(false)
        await advance(1000)
        clients[1].emit('ConnectionClosed', new Error('closed'))
        await advance(1999); expect(clients).toHaveLength(2)
        await advance(1); expect(clients).toHaveLength(3)
    })

    test('handshake timeout recovers instead of remaining connected indefinitely', async () => {
        create().connect.mockReturnValue(new Promise(() => {}))
        connector.connect(); await advance(8000)
        expect(first.disconnect).toHaveBeenCalledTimes(1)
        await advance(1000); expect(clients).toHaveLength(2)
    })

    test('unanswered heartbeat fails safe and reconnects', async () => {
        create(); await start()
        first.call.mockImplementation((type) => type === 'GetVersion' ? new Promise(() => {}) : Promise.resolve({}))
        await advance(5000); expect(connector.isConnected()).toBe(true)
        await advance(5000); expect(connector.isConnected()).toBe(false)
        expect(tally()).toEqual([null, null])
        await advance(1000); expect(clients).toHaveLength(2)
    })

    test('collection cooldown survives a dropped socket', async () => {
        create(); await start()
        first.emit('CurrentSceneCollectionChanging', {})
        first.emit('ConnectionClosed', {})
        await advance(2999); expect(clients).toHaveLength(1)
        await advance(1); expect(clients).toHaveLength(2)
    })

    test('collection replacement pauses ALL queries and ignores old responses', async () => {
        create(); await start()
        const old = deferred()
        first.call.mockImplementation((type) => type === 'GetSceneList' ? old.promise : Promise.resolve({studioModeEnabled: false}))
        first.emit('SceneListChanged', {}); await advance(50)
        first.emit('CurrentSceneCollectionChanging', {})
        const count = first.call.mock.calls.length
        first.emit('SceneItemCreated', {}); first.emit('StudioModeStateChanged', {studioModeEnabled: true})
        await advance(15000)
        expect(first.call).toHaveBeenCalledTimes(count)
        expect(connector.isConnected()).toBe(true)
        old.resolve({scenes: [{sceneName: 'OLD'}], currentProgramSceneName: 'OLD'})
        await flush(); expect(tally()).toEqual([null, null])
        first.call.mockImplementation(async (type: string) => type === 'GetSceneList'
            ? {scenes: [{sceneName: 'NEW'}], currentProgramSceneName: 'NEW'}
            : type === 'GetSceneItemList' ? {sceneItems: [sceneItem('NewCam')]} : {studioModeEnabled: false})
        first.emit('CurrentSceneCollectionChanged', {})
        await advance(2999); expect(first.call).toHaveBeenCalledTimes(count)
        await advance(1)
        await flush(); await advance(0)
        expect(tally()).toEqual([['NEW', 'obs-source:NewCam', 'obs-scene-source:NEW:NewCam'], []])
    })

    test('an event burst produces one refresh without blanking the last good snapshot', async () => {
        create(); await start(); first.call.mockClear()
        for (let i = 0; i < 100; i++) first.emit('SceneItemEnableStateChanged', {})
        expect(tally()[0]).toContain('obs-source:Cam1')
        await advance(50)
        expect(first.call.mock.calls.filter(([type]) => type === 'GetSceneList')).toHaveLength(1)
    })

    test('source changes during refresh discard the outdated snapshot', async () => {
        create(); await start()
        const pending = deferred(); const original = first.call.getMockImplementation()!
        first.call.mockImplementationOnce(() => pending.promise)
        first.emit('SceneListChanged', {}); await advance(50)
        first.emit('SceneItemEnableStateChanged', {})
        first.items.A = [sceneItem('Cam1', {sceneItemEnabled: false})]
        const published = communicator.notifyChannels.mock.calls.length
        pending.resolve({scenes: [{sceneName: 'A'}], currentProgramSceneName: 'A'})
        await flush()
        expect(communicator.notifyChannels).toHaveBeenCalledTimes(published)
        first.call.mockImplementation(original)
        await advance(100)
        expect(tally()[0]).toEqual(['A'])
    })

    test('visibility in a shared group updates both buses without rescanning or changing assignments', async () => {
        create()
        first.items.A=[sceneItem('Shared',{sceneItemId:1,sourceType:'OBS_SOURCE_TYPE_SCENE'})]
        first.items.B=[sceneItem('Shared',{sceneItemId:1,sourceType:'OBS_SOURCE_TYPE_SCENE'})]
        first.items.Shared=[sceneItem('Light',{sceneItemId:2,isGroup:true})]
        first.items.Light=[sceneItem('Cam',{sceneItemId:3})]
        await start()
        const channels=connector.selectableSourcesByScene
        first.call.mockClear()
        const set=(sceneName:string,sceneItemId:number,sceneItemEnabled:boolean)=>
            first.emit('SceneItemEnableStateChanged',{sceneName,sceneItemId,sceneItemEnabled})
        set('Light',3,false)
        expect(tally()[0]).not.toContain('obs-source:Cam')
        expect(tally()[1]).not.toContain('obs-source:Cam')
        set('A',1,false)
        set('Light',3,true)
        expect(tally()[0]).toEqual(['A'])
        expect(tally()[1]).toContain('obs-scene-source:B:Cam')
        set('A',1,true)
        expect(tally()[0]).toContain('obs-scene-source:A:Cam')
        await advance(100)
        expect(first.call).not.toHaveBeenCalled()
        expect(connector.selectableSourcesByScene).toBe(channels)
        set('Light',777,false); await advance(50)
        expect(first.call.mock.calls.filter(([t])=>t==='GetSceneList')).toHaveLength(1)
    })
    test('groups use the group endpoint, disabled children remain selectable, shared scenes are cached', async () => {
        create()
        first.items.A = [sceneItem('Shared', {sourceType: 'OBS_SOURCE_TYPE_SCENE'}), sceneItem('Lights', {isGroup: true, sceneItemEnabled: false})]
        first.items.B = [sceneItem('Shared', {sourceType: 'OBS_SOURCE_TYPE_SCENE'})]
        first.items.Shared = [sceneItem('Camera')]
        first.items.Lights = [sceneItem('HiddenCam')]
        await start()
        expect(first.call.mock.calls.filter(([type, data]) => type === 'GetSceneItemList' && data.sceneName === 'Shared')).toHaveLength(1)
        expect(first.call).toHaveBeenCalledWith('GetGroupSceneItemList', {sceneName: 'Lights'})
        expect(tally()[0]).toContain('obs-source:Camera')
        expect(tally()[0]).not.toContain('obs-source:HiddenCam')
        expect(connector.selectableSources).toContain('HiddenCam')
        expect(connector.selectableSourcesByScene.A).toContain('HiddenCam')
        expect(connector.selectableSourceCategories.Lights).toBe('group')
    })

    test('recursive scene references terminate and item requests never run in parallel', async () => {
        create()
        first.items.A = [sceneItem('B', {sourceType: 'OBS_SOURCE_TYPE_SCENE'})]
        first.items.B = [sceneItem('A', {sourceType: 'OBS_SOURCE_TYPE_SCENE'})]
        const original = first.call.getMockImplementation()!
        let active = 0; let maximum = 0
        first.call.mockImplementation(async (type, data) => {
            if (!type.includes('SceneItemList')) return original(type, data)
            active++; maximum = Math.max(maximum, active)
            await Promise.resolve(); const result = await original(type, data); active--; return result
        })
        await start()
        expect(maximum).toBe(1)
        expect(tally()[0]).toEqual([
            'A', 'obs-source:B', 'B', 'obs-source:A',
            'obs-scene-source:A:B', 'obs-scene-source:A:A',
        ])
    })

    test('new program events win over a delayed scene list and heartbeat', async () => {
        create(); const pending = deferred()
        first.call.mockImplementationOnce(() => Promise.resolve({studioModeEnabled: false}))
        first.call.mockImplementationOnce(() => pending.promise)
        connector.connect(); await flush(); await advance(0)
        first.emit('CurrentProgramSceneChanged', {sceneName: 'B'})
        pending.resolve({scenes: [{sceneName: 'A'}, {sceneName: 'B'}], currentProgramSceneName: 'A'})
        await flush(); expect(tally()[0]).toContain('B'); expect(tally()[0]).not.toContain('A')
        const heartbeat = deferred(); first.call.mockImplementationOnce(() => heartbeat.promise)
        await advance(5000); first.emit('CurrentProgramSceneChanged', {sceneName: 'B'})
        heartbeat.resolve({sceneName: 'A'}); await flush()
        expect(tally()[0]).toContain('B')
    })

    test('new preview events win over delayed initial preview status', async () => {
        create(); const pending = deferred(); const original = first.call.getMockImplementation()!
        first.call.mockImplementation((type, data) => type === 'GetCurrentPreviewScene' ? pending.promise : original(type, data))
        await start(); first.emit('CurrentPreviewSceneChanged', {sceneName: 'A'})
        pending.resolve({sceneName: 'B'}); await flush()
        expect(tally()[1]).toContain('A'); expect(tally()[1]).not.toContain('B')
        first.emit('StudioModeStateChanged', {studioModeEnabled: false})
        expect(tally()[1]).toEqual([])
    })

    test('record pause switches to preview and resume restores program', async () => {
        create('record'); await start()
        first.emit('RecordStateChanged', {outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED'})
        expect(tally()[0]).toContain('A')
        first.emit('RecordStateChanged', {outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_PAUSED'})
        expect(tally()).toEqual([[], ['A', 'obs-source:Cam1', 'obs-scene-source:A:Cam1']])
        first.emit('RecordStateChanged', {outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_RESUMED'})
        expect(tally()[0]).toContain('A')
    })

    test('output events take precedence over delayed output status responses', async () => {
        create('streamOrRecord'); const pending = deferred(); const original = first.call.getMockImplementation()!
        first.call.mockImplementation((type, data) => type.endsWith('Status') ? pending.promise : original(type, data))
        await start()
        first.emit('StreamStateChanged', {outputActive: true})
        first.emit('RecordStateChanged', {outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED'})
        pending.resolve({outputActive: false, outputPaused: false}); await flush()
        expect(tally()[0]).toContain('A')
    })

    test.each(['always', 'stream', 'record', 'streamOrRecord'] as ObsConfigurationLiveMode[])('queries only required outputs in %s mode', async mode => {
        create(mode); await start()
        const outputs = first.call.mock.calls.map(([type]) => type).filter(type => type.endsWith('Status'))
        expect(outputs).toEqual(mode === 'always' ? [] : mode === 'stream' ? ['GetStreamStatus'] : mode === 'record' ? ['GetRecordStatus'] : ['GetStreamStatus', 'GetRecordStatus'])
    })

    test('transient source query errors keep the good snapshot and retry at a bounded rate', async () => {
        create(); await start()
        first.call.mockRejectedValue(new Error('scene removed during query'))
        const count = first.call.mock.calls.length
        first.emit('SceneListChanged', {}); await advance(50)
        expect(tally()[0]).toContain('obs-source:Cam1')
        await advance(999); expect(first.call).toHaveBeenCalledTimes(count + 1)
        await advance(1); expect(first.call).toHaveBeenCalledTimes(count + 2)
        await advance(1000)
        expect(connector.isConnected()).toBe(false)
        expect(tally()).toEqual([null, null])
    })

    test('scene and source names matching object properties remain valid channels', async () => {
        create(); const original = first.call.getMockImplementation()!
        first.call.mockImplementation((type, data) => type === 'GetSceneList'
            ? Promise.resolve({scenes: [{sceneName: '__proto__'}], currentProgramSceneName: '__proto__'})
            : type === 'GetSceneItemList' ? Promise.resolve({sceneItems: [sceneItem('constructor')]}) : original(type, data))
        await start()
        expect(tally()[0]).toEqual([
            '__proto__', 'obs-source:constructor', 'obs-scene-source:__proto__:constructor',
        ])
        expect(connector.selectableSourceCategories.constructor).toBe('source')
    })
})

describe('opt-in native OBS tally compatibility', () => {
    const n = (name: string) => ({name})
    const snapshot = (visible = ['Cam1'], programScenes = ['A']) => ({
        protocol: 1, ready: true, collection: 'Main',
        scenes: [{name: 'A', all: [n('Cam1'), n('Cam2'), n('ME1')], visible: visible.map(n)},
            {name: 'B', all: [n('Cam2')], visible: [n('Cam2')]}],
        programScenes: programScenes.map(n), previewScenes: [n('B')],
    })
    beforeEach(() => {
        jest.useFakeTimers()
        jest.spyOn(console, 'log').mockImplementation(() => {})
        jest.spyOn(console, 'error').mockImplementation(() => {})
    })
    afterEach(async () => {
        connector.disconnect(); await flush()
        expect(jest.getTimerCount()).toBe(0)
        jest.useRealTimers(); jest.restoreAllMocks()
    })
    test.each([[false,false],[true,false],[false,true],[true,true]])('traffic baseline: 60 seconds, 100 scenes, edits=%s events=%s', async (edits, events) => {
        create(); connector.configuration.setNativeTally(true)
        let revision = 0
        let now = 100000, enabled = true, full = 0, compact = 0
        jest.spyOn(Date, 'now').mockImplementation(() => now)
        const names = ['A','B',...Array.from({length:98}, (_,i)=> 'S'+i)]
        const original = first.call.getMockImplementation()!
        first.call.mockImplementation(async (type,data) => {
            if (type === 'GetSceneList') return {scenes:names.map(sceneName=>({sceneName})),currentProgramSceneName:'A'}
            if (type === 'GetSceneItemList') return {sceneItems:[sceneItem('Cam1',{sceneItemId:1,sceneItemEnabled:enabled})]}
            if (type !== 'CallVendorRequest') return original(type,data)
            const busOnly = !!data?.requestData?.busOnly
            if (busOnly) compact++; else full++
            const visible = enabled ? [n('Cam1')] : []
            return {responseData:{...snapshot(),busRevision:events?revision:undefined,busOnly,scenes:busOnly?[]:names.map(name=>({name,all:[n('Cam1')],visible})),
                programViews:[{name:'A',visible}],previewViews:[{name:'B',visible:[n('Cam1')]}]}}
        })
        const drain = async () => { for(let i=0;i<18;i++)await flush() }
        await start(); await drain(); await advance(100); await drain()
        first.call.mockClear(); full=compact=0
        for(let i=1;i<=600;i++){
            if(edits && i%20===1){
                enabled=!enabled
                first.emit('SceneItemEnableStateChanged',{sceneName:'A',sceneItemId:1,sceneItemEnabled:enabled})
                await advance(0)
                expect(tally()[0].includes('obs-source:Cam1')).toBe(enabled)
            }
            if(events && i%10===1){
                if(edits && i%20===1) revision++
                first.emit('VendorEvent',{vendorName:'sunjooan-tally',eventType:'BusRevision',eventData:{revision}})
                await advance(0)
            }
            now+=100; await advance(100)
            if(i%20===1)await drain()
        }
        const count=(type:string)=>first.call.mock.calls.filter(x=>x[0]===type).length
        expect(full).toBe(2)
        expect(count('GetSceneList') + count('GetSceneItemList') + count('GetVersion')).toBe(0)
        expect((connector as any).traffic.partial).toBe(edits ? 30 : 0)

        if (!events) expect(full+compact).toBe(edits?630:600)
        else expect(full+compact).toBe(edits?92:62)
    })

    test('four listener pairs stay focused, refresh patches immediately and load the catalog on demand', async () => {
        create(); connector.configuration.setNativeTally(true)
        const emitter = communicator.emitter = Object.assign(new EventEmitter(), {channelReaders: 0})
        let ids = ['A','B','C','D'].map(x => [x, 'obs-scene-source:' + x + ':Cam' + x])
        communicator.configuration = {getTallies: () => ids.map(pair => ({getPatchChannelIds: () => pair}))}
        let now = 100000, revision = 1, reads = 0, full = 0, visible = true
        jest.spyOn(Date, 'now').mockImplementation(() => now)
        let targets: string[] = [], registrations = 0, expire = false
        const original = first.call.getMockImplementation()!
        first.call.mockImplementation(async (type,data) => {
            if (type !== 'CallVendorRequest') return original(type,data)
            const rows = data.requestData?.targets
            if (!rows && !data.requestData?.watchId) { full++; return {responseData: snapshot()} }
            if (data.requestData?.watchId && expire) {
                expire = false
                return {responseData:{expired:true}}
            }
            if (rows) registrations++
            reads++
            if (rows) targets = rows.map(r => r.name)
            return {responseData:{protocol:1,ready:true,collection:'Main',busOnly:true,watchId:7,focused:true,busRevision:revision,
                programViews:[{name:'A',visible:visible ? [n(targets.find(t => t.startsWith('Cam'))!)] : []}],
                previewViews:[{name:'B',visible:[n('CamB')]}]}}
        })
        await start()
        expect(targets).toEqual(['A','B','C','CamA','CamB','CamC','CamD','D'])
        expect(tally()[0]).toContain('obs-scene-source:A:CamA')
        expect(tally()[1]).toContain('obs-source:CamB')
        const pulse = () => first.emit('VendorEvent',{vendorName:'sunjooan-tally',eventType:'BusRevision',eventData:{revision}})
        for(let i=0;i<600;i++){
            if(i%10===0) pulse()
            now+=100; await advance(100)
        }
        expect(reads).toBe(21)
        expect(registrations).toBe(1)
        expire=true; revision++; pulse(); await advance(0); await advance(0)
        expect(registrations).toBe(2)
        expect(full).toBe(0)
        first.emit('SceneItemCreated',{sceneName:'Other'}); await advance(0); await advance(50)
        expect(first.call.mock.calls.some(([type])=>type==='GetSceneList')).toBe(false)
        visible=false; revision++; pulse(); await advance(0)
        expect(tally()[0]).toEqual(['A'])
        visible=true
        ids=[['obs-scene-source:A:Cam%3A1','obs-source:Cam:1']]
        emitter.emit('config.changed.tallies'); await advance(0)
        expect(targets).toEqual(['A','Cam:1'])
        expect(tally()[0]).toContain('obs-source:Cam:1')
        emitter.channelReaders++
        emitter.emit('obs.catalog.open'); await advance(0)
        expect(full).toBe(1)
        expect(communicator.notifyChannels).toHaveBeenCalled()
        expect(tally()[0]).toContain('obs-source:Cam:1')
        const before=reads
        now+=1600; await advance(1600); now+=100; await advance(100)
        expect(reads).toBe(before+2)
        ids=[]; emitter.emit('config.changed.tallies'); await advance(0)
        expect(full).toBe(2)
        connector.disconnect()
        expect(emitter.listenerCount('config.changed.tallies')).toBe(0)
    })

    test('assigned listeners retain full mode with an older bridge', async () => {
        create(); connector.configuration.setNativeTally(true)
        communicator.configuration = {getTallies: () => [{getPatchChannelIds: () => ['A']}]}
        const original = first.call.getMockImplementation()!
        first.call.mockImplementation(async (type,data) => type === 'CallVendorRequest'
            ? {responseData:snapshot()} : original(type,data))
        await start(); await advance(0)
        expect(tally()[0]).toContain('obs-source:Cam1')
        expect(communicator.notifyChannels).toHaveBeenCalled()
    })

    test('native vendor-only changes are immediate and missing pulses restore 100 ms polling', async () => {
        create(); connector.configuration.setNativeTally(true)
        let rev = 0, now = 100000, reads = 0
        jest.spyOn(Date,'now').mockImplementation(()=>now)
        const original = first.call.getMockImplementation()!
        first.call.mockImplementation(async (type,data) => {
            if (type !== 'CallVendorRequest') return original(type,data)
            reads++
            return {responseData:{...snapshot([rev?'Cam2':'Cam1']),busRevision:rev}}
        })
        await start(); await advance(0)
        expect(first.connect.mock.calls[0][2].eventSubscriptions & EventSubscription.Vendors).toBeTruthy()
        rev++
        const signal = {vendorName:'sunjooan-tally',eventType:'BusRevision',eventData:{revision:rev}}
        first.emit('VendorEvent', signal); await advance(0)
        expect(tally()[0]).toContain('obs-source:Cam2')
        const before = reads
        first.emit('VendorEvent',signal)
        first.emit('VendorEvent',{...signal,vendorName:'other',eventData:{revision:5}})
        now+=1400; await advance(1400)
        expect(reads).toBe(before)
        now+=100; await advance(100)
        now+=100; await advance(100)
        expect(reads).toBe(before+2)
    })

    test('default legacy mode never calls the native vendor', async () => {
        create(); communicator.emitter = {emit: jest.fn()}; await start(); await advance(1000)
        expect(communicator.emitter.emit).toHaveBeenCalledWith('obs.native-status', 'disabled')
        expect(first.call.mock.calls.some(call => call[0] === 'CallVendorRequest')).toBe(false)
    })
    test('native MIX, completion, preview and existing channel IDs remain usable', async () => {
        create(); connector.configuration.setNativeTally(true)
        let state = snapshot(['Cam1', 'Cam2'])
        const original = first.call.getMockImplementation()!
        first.call.mockImplementation((type, data) => type === 'CallVendorRequest'
            ? Promise.resolve({responseData: state}) : original(type, data))
        await start(); await advance(0)
        expect(tally()[0]).toEqual(expect.arrayContaining(['A', 'obs-source:Cam1', 'obs-source:Cam2', 'obs-scene-source:A:Cam2']))
        expect(tally()[1]).toContain('obs-scene-source:B:Cam2')
        expect(communicator.notifyChannels.mock.calls.slice(-1)[0][0].map((c: any) => c.id)).toContain('obs-scene-source:A:Cam2')
        state = snapshot(['Cam2']); await advance(100)
        expect(tally()[0]).not.toContain('obs-source:Cam1')
        expect(tally()[0]).toContain('obs-source:Cam2')
        state = snapshot(['Cam1'], ['B']); await advance(100)
        expect(tally()[0]).not.toContain('obs-source:Cam1') // inactive ME contributes no PGM
        expect(tally()[0]).toContain('obs-source:Cam2')
    })
    test('studio private PGM uses separate bus view from public preview', async () => {
        create(); connector.configuration.setNativeTally(true)
        const original = first.call.getMockImplementation()!
        const state = {...snapshot(['Cam2']),
            programViews: [{name: 'A', visible: [n('Cam1')]}],
            previewViews: [{name: 'B', visible: [n('Cam2')]}]}
        first.call.mockImplementation((type, data) => type === 'CallVendorRequest'
            ? Promise.resolve({responseData: state}) : original(type, data))
        await start(); await advance(0)
        expect(tally()[0]).toContain('obs-scene-source:A:Cam1')
        expect(tally()[0]).not.toContain('obs-source:Cam2')
        expect(tally()[1]).toContain('obs-source:Cam2')
        await advance(100); expect(tally()[0]).toContain('obs-source:Cam1')
    })
    test('coalesce bus events without waiting for a poll and refresh the inventory on edits', async () => {
        create(); connector.configuration.setNativeTally(true)
        const original = first.call.getMockImplementation()!
        const requests: boolean[] = []
        first.call.mockImplementation((type, data) => {
            if (type !== 'CallVendorRequest') return original(type, data)
            const busOnly = Boolean((data as any)?.requestData?.busOnly)
            requests.push(busOnly)
            const state = snapshot()
            return Promise.resolve({responseData: {...state, busOnly, scenes: busOnly ? [] : state.scenes,
                programViews: [{name: 'A', visible: [n('Cam1')]}], previewViews: [{name:'B',visible:[n('Cam2')]}]}})
        })
        await start()
        first.emit('CurrentProgramSceneChanged', {sceneName: 'A'})
        first.emit('CurrentPreviewSceneChanged', {sceneName: 'B'})
        await advance(0)
        expect(requests).toEqual([false, true])
        first.emit('SceneItemCreated', {})
        await advance(0)
        expect(requests).toEqual([false, true, false])
    })
    test('recover a previously active bridge quickly and back off on repeated errors', async () => {
        create(); connector.configuration.setNativeTally(true)
        const original = first.call.getMockImplementation()!
        let calls = 0
        first.call.mockImplementation((type, data) => {
            if (type !== 'CallVendorRequest') return original(type, data)
            ++calls
            if (calls === 1 || calls === 4) return Promise.resolve({responseData: snapshot(['Cam1'])})
            return Promise.reject(new Error('Temporary bridge failure'))
        })
        await start()
        await advance(100); expect(calls).toBe(2)
        await advance(499); expect(calls).toBe(2)
        await advance(1); expect(calls).toBe(3)
        await advance(999); expect(calls).toBe(3)
        await advance(1); expect(calls).toBe(4)
        await advance(100); expect(calls).toBe(5)
        await advance(500); expect(calls).toBe(6)
    })
    test('missing bridge keeps legacy tally and retries slowly', async () => {
        create(); connector.configuration.setNativeTally(true)
        const original = first.call.getMockImplementation()!
        first.call.mockImplementation((type, data) => type === 'CallVendorRequest'
            ? Promise.reject(new Error('Vendor not installed')) : original(type, data))
        await start()
        expect(tally()[0]).toContain('obs-source:Cam1'); expect(connector.isConnected()).toBe(true)
        const vendorCalls = () => first.call.mock.calls.filter(call => call[0] === 'CallVendorRequest').length
        expect(vendorCalls()).toBe(1); await advance(4999); expect(vendorCalls()).toBe(1)
        await advance(1); expect(vendorCalls()).toBe(2)
    })
    test('liveMode also applies to native program paths', async () => {
        create('stream'); connector.configuration.setNativeTally(true)
        const original = first.call.getMockImplementation()!
        first.call.mockImplementation((type, data) => type === 'CallVendorRequest'
            ? Promise.resolve({responseData: snapshot(['Cam1', 'Cam2'])}) : original(type, data))
        await start()
        expect(tally()[0]).toEqual([]); expect(tally()[1]).toContain('obs-source:Cam2')
        first.emit('StreamStateChanged', {outputActive: true}); expect(tally()[0]).toContain('obs-source:Cam2')
    })
    test('late response from old collection cannot resurrect native tally', async () => {
        create(); connector.configuration.setNativeTally(true)
        const pending = deferred(); const original = first.call.getMockImplementation()!
        first.call.mockImplementation((type, data) => type === 'CallVendorRequest' ? pending.promise : original(type, data))
        await start(); first.emit('CurrentSceneCollectionChanging')
        pending.resolve({responseData: snapshot(['Cam2'])}); await flush()
        expect(tally()).toEqual([null, null])
        expect((connector as any).nativeSnapshot).toBeNull()
    })
    test('CUT rejects a delayed native snapshot captured before newer bus events', async () => {
        create(); connector.configuration.setNativeTally(true)
        const original = first.call.getMockImplementation()!
        let state = snapshot()
        let pending: ReturnType<typeof deferred> | null = null
        first.call.mockImplementation((type, data) => type === 'CallVendorRequest'
            ? pending ? pending.promise : Promise.resolve({responseData: state}) : original(type, data))
        await start()
        pending = deferred()
        await advance(100)
        first.emit('CurrentProgramSceneChanged', {sceneName: 'B'})
        first.emit('CurrentPreviewSceneChanged', {sceneName: 'A'})
        const before = communicator.notifyProgramPreviewChanged.mock.calls.length
        pending.resolve({responseData: snapshot()})
        await flush()
        expect(communicator.notifyProgramPreviewChanged.mock.calls).toHaveLength(before)
        state = {...snapshot(['Cam2'], ['B']), previewScenes: [n('A')]}
        pending = null
        await advance(0)
        expect(tally()[0]).toContain('B')
        expect(tally()[0]).not.toContain('A')
        expect(tally()[1]).toContain('A')
    })
})
