const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const net = require('net')
const {spawn} = require('child_process')
const WebSocket = require('ws')
const {encode, decode} = require('@msgpack/msgpack')
const io = require('socket.io-client')

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(check, timeout = 10000) {
    const deadline = Date.now() + timeout
    while (!check()) {
        if (Date.now() >= deadline) throw new Error('Runtime verification timed out')
        await pause(20)
    }
}
async function freePort() {
    const server = net.createServer()
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const port = server.address().port
    await new Promise(resolve => server.close(resolve))
    return port
}

async function main() {
    assert(process.argv[2], 'Usage: node scripts/verify-runtime.cjs path/to/vtally-server.exe [runtime-folder]')
    const executable = path.resolve(process.argv[2])
    const workingDirectory = path.resolve(process.argv[3] || process.cwd())
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'vtally-runtime-check-'))
    const configFile = path.join(temporary, 'wifi-tally.json')
    const server = new WebSocket.Server({host: '127.0.0.1', port: 0})
    await new Promise(resolve => server.once('listening', resolve))
    let child, browserSocket, obsSocket, state, tallyState, webCommand, log = ''
    let scene = 'Main', enabled = true, connections = 0, mixing = false
    const requests = []
    const send = (socket, message) => socket.send(socket.protocol === 'obswebsocket.msgpack' ? encode(message) : JSON.stringify(message))
    server.on('connection', socket => {
        obsSocket = socket; connections++
        send(socket, {op: 0, d: {obsWebSocketVersion: '5.0.0', rpcVersion: 1}})
        socket.on('message', raw => {
            const {op, d} = socket.protocol === 'obswebsocket.msgpack' ? decode(raw) : JSON.parse(raw.toString())
            if (op === 1) send(socket, {op: 2, d: {negotiatedRpcVersion: 1}})
            if (op !== 6) return
            requests.push(d.requestType)
            const names = values => values.map(name => ({name}))
            const responseData = d.requestType === 'CallVendorRequest'
                ? {responseData: {protocol: 1, ready: true, version:require('../package.json').version, suite_contract:2, 'camera-mix-hybrid':'Sunjoo OBS Link Controller 0.1.2', 'obs-multiview-plus':'Sunjoo OBS Link Multiview 0.5.4', 'camera-mix-hybrid_contract':2, 'obs-multiview-plus_contract':2, collection: scene, scenes: [{name: scene,
                    all: names(['Camera', 'SecondCamera']), visible: names(enabled ? mixing ? ['Camera', 'SecondCamera'] : ['Camera'] : [])}],
                    programScenes: names([scene]), previewScenes: []}}
                : d.requestType === 'GetSceneList'
                ? {scenes: [{sceneName: scene}], currentProgramSceneName: scene}
                : d.requestType === 'GetSceneItemList'
                    ? {sceneItems: [{sourceName: 'Camera', isGroup: false, sceneItemEnabled: enabled}]}
                    : d.requestType === 'GetStudioModeEnabled' ? {studioModeEnabled: false} : {sceneName: scene}
            send(socket, {op: 7, d: {...d, requestStatus: {result: true, code: 100}, responseData}})
        })
    })
    function event(eventType, eventData = {}) {
        send(obsSocket, {op: 5, d: {eventType, eventIntent: 1, eventData}})
    }
    const obsPort = server.address().port
    const httpPort = await freePort()
    const url = `http://127.0.0.1:${httpPort}`
    fs.writeFileSync(configFile, JSON.stringify({
        tallyPort: 0, // isolated test socket: OS selects an unused UDP port
        mixer: 'obs', obs: {ip: '127.0.0.1', port: obsPort, liveMode: 'always', nativeTally: true},
        tallies: [{name: 'SmokeCam', type: 'web', channelIds: ['obs-scene-source:Camera-01:Camera'], channelMatchMode: 'or'}],
    }))
    async function stop() {
        if (browserSocket) { browserSocket.close(); browserSocket = null }
        if (child && child.exitCode === null && child.signalCode === null) {
            const exited = new Promise(resolve => child.once('exit', resolve))
            child.kill(); await exited
        }
        child = null
    }
    async function start() {
        state = null; tallyState = null; webCommand = null
        child = spawn(executable, ['--env=production'], {
            cwd: workingDirectory, windowsHide: true,
            env: {...process.env, CONFIG_FILE: configFile, PORT: String(httpPort), VTALLY_NO_BROWSER: 'true'},
        })
        child.on('error', error => { log += error.message })
        child.stdout.on('data', data => { log = (log + data).slice(-12000) })
        child.stderr.on('data', data => { log = (log + data).slice(-12000) })
        browserSocket = io(url, {transports: ['websocket'], reconnection: false, timeout: 8000})
        // The initial attempt may race the process startup; reconnect explicitly once it is listening.
        await until(() => log.includes(`localhost:${httpPort}`))
        if (!browserSocket.connected) { browserSocket.close(); browserSocket = io(url, {transports: ['websocket'], reconnection: false}) }
        browserSocket.on('program.state', data => { state = data })
        browserSocket.on('tally.state', data => { tallyState = data })
        browserSocket.on('webTally.state', data => { webCommand = data.command })
        await until(() => browserSocket.connected)
        browserSocket.emit('events.program.subscribe')
        browserSocket.emit('events.tally.subscribe')
        browserSocket.emit('events.webTally.subscribe', 'SmokeCam')
        await until(() => state?.programs?.includes('obs-source:Camera'))
        await until(() => webCommand === 'on-air')
    }
    try {
        await start()
        let linkStatus=null
        browserSocket.on('obs.link-status',data=>{linkStatus=data})
        browserSocket.emit('events.config.subscribe')
        browserSocket.emit('events.obs.link-state.request')
        await until(()=>linkStatus?.state==='active'&&linkStatus?.connected===true)
        assert(linkStatus.bridge===require('../package.json').version)
        assert(linkStatus.controller.includes('0.1.2')&&linkStatus.multiview.includes('0.5.4'))
        assert(linkStatus.compatibility.includes('호환 확인'))
        const late=io(url,{transports:['websocket'],reconnection:false})
        try{
            await until(()=>late.connected)
            let replay=null;late.on('obs.link-status',data=>{replay=data})
            late.emit('events.obs.link-state.request')
            await until(()=>replay?.connected===true)
            assert(replay.controller===linkStatus.controller&&replay.compatibility===linkStatus.compatibility)
        }finally{late.close()}
        console.log('PASS packaged Link health: connected, exact module versions/contracts, late-client replay')

        const manifest = await (await fetch(`${url}/asset-manifest.json`)).json()
        const bundle = await (await fetch(`${url}${manifest.files['main.js']}`)).text()
        assert(bundle.includes(require('../package.json').version) && bundle.includes('SunjooAn'), 'Wrong frontend version')
        const firmware = await (await fetch(`${url}/api/firmware/status`)).json()
        assert(firmware.targets.current.firmwareExists && firmware.targets['nodemcu-v3'].firmwareExists)
        assert(firmware.targets['legacy-nodemcu'].programFilesReady)
        assert(!requests.includes('GetRecordStatus') && !requests.includes('GetStreamStatus'))
        console.log(`PASS: packaged HTTP, frontend version, firmware targets and OBS v5 ${obsSocket.protocol} cross-scene source tally`)

        await until(() => requests.includes('CallVendorRequest'))
        await pause(300)
        mixing = true
        await until(() => state?.programs?.includes('obs-source:SecondCamera'))
        assert(state.programs.includes('obs-source:Camera'))
        mixing = false
        await until(() => !state?.programs?.includes('obs-source:SecondCamera'))
        console.log('PASS: packaged native vendor MIX both cameras, completion previous camera OFF')

        const before = requests.filter(type => type === 'GetSceneList').length
        enabled = false
        for (let i = 0; i < 500; i++) event('SceneItemEnableStateChanged')
        await until(() => state?.programs?.length === 1)
        await pause(200)
        assert.strictEqual(requests.filter(type => type === 'GetSceneList').length, before + 1)
        console.log('PASS: 500 events coalesced into one refresh, source visibility updated')

        event('CurrentSceneCollectionChanging')
        await until(() => state?.programs === null)
        const count = requests.length
        event('SceneItemCreated'); await pause(200)
        assert.strictEqual(requests.length, count)
        scene = 'Replacement'; enabled = true
        event('CurrentSceneCollectionChanged')
        await until(() => state?.programs?.includes('Replacement') && state.programs.includes('obs-source:Camera'))
        console.log('PASS: collection replacement pauses requests and restores tally')

        obsSocket.terminate()
        await until(() => state?.programs === null)
        await until(() => connections === 2 && state?.programs?.includes('obs-source:Camera'))
        console.log('PASS: abrupt socket loss clears stale tally and reconnects')

        const assigned = ['obs-source:Camera', 'Replacement']
        browserSocket.emit('tally.patch.channels', 'SmokeCam', 'web', assigned, 'and')
        await until(() => {
            const saved = JSON.parse(fs.readFileSync(configFile, 'utf8')).tallies[0]
            return saved.channelMatchMode === 'and' && JSON.stringify(saved.channelIds) === JSON.stringify(assigned)
        })
        await stop(); log = ''; await start()
        await until(() => !!tallyState)
        assert.deepStrictEqual(tallyState.tallies[0].channelIds, assigned)
        assert.strictEqual(tallyState.tallies[0].channelMatchMode, 'and')
        console.log('PASS: channel assignments persist across packaged process restart')
    } catch (error) {
        console.error(log)
        throw error
    } finally {
        await stop()
        server.clients.forEach(socket => socket.terminate())
        await new Promise(resolve => server.close(resolve))
        fs.readdirSync(temporary).forEach(name => fs.unlinkSync(path.join(temporary, name)))
        fs.rmdirSync(temporary)
    }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
