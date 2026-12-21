import { readObsLinkStatus, ObsLinkStatus } from './ObsLinkStatus'
import OBSWebSocket, { EventSubscription, OBSRequestTypes, OBSResponseTypes } from 'obs-websocket-js'
import Channel from '../../domain/Channel'
import { MixerCommunicator } from '../../lib/MixerCommunicator'
import { Connector } from '../interfaces'
import ObsConfiguration from './ObsConfiguration'
import { NativeSnapshot, parseNativeSnapshot } from './ObsNativeTally'

const requestTimeoutMs = 5000
const connectTimeoutMs = 8000
const heartbeatMs = 5000
const obsSourceChannelPrefix = 'obs-source:'
const obsSceneSourceChannelPrefix = 'obs-scene-source:'
type SourceCategory = 'group' | 'source'
type SceneSourceSnapshot = { all: string[], visible: string[] }
class StaleObsRequest extends Error {}

const sceneSourceChannelId = (sceneName: string, sourceName: string) =>
    `${obsSceneSourceChannelPrefix}${encodeURIComponent(sceneName)}:${encodeURIComponent(sourceName)}`

class ObsConnector implements Connector {
    configuration: ObsConfiguration
    communicator: MixerCommunicator
    visibleSourcesByScene: {[sceneName: string]: string[]} = Object.create(null)
    selectableSourcesByScene: {[sceneName: string]: string[]} = Object.create(null)
    selectableSources: string[] = []
    selectableSourceCategories: {[sourceName: string]: SourceCategory} = Object.create(null)
    reconnectTimeout: NodeJS.Timeout | null = null
    obs: OBSWebSocket | null = null
    connected = false
    private nativeTimer: NodeJS.Timeout | null = null
    private nativeSnapshot: NativeSnapshot | null = null
    private nativeStatus = 'disabled'
    private linkStatusKey = ''
    private publishLinkStatus(value: ObsLinkStatus) {
        value = {...value, connected: this.connected}
        const key = JSON.stringify(value)
        if (key === this.linkStatusKey) return
        this.linkStatusKey = key
        this.communicator.emitter?.emit('obs.link-status', value)
    }
    private nativeBusy = false
    private inventoryDue = 0
    private lastSuccess = 0
    private lastReport = 0
    private failures = 0

    private requestBusRefresh(client: OBSWebSocket) {
        if (this.nativeStatus !== 'active' || this.nativeBusy || !this.canRequest(client)) return
        if (this.nativeTimer) clearTimeout(this.nativeTimer)
        this.nativeTimer = null
        this.scheduleNative(client, 0)
    }

    private nativeRetryMs = 5000
    private nativeInventory = ''
    private stopped = true
    private resumeTimer: ReturnType<typeof setTimeout> | null = null
    private collectionChanging = false
    private collectionEpoch = 0
    private previewScenes: string[] = []
    private programScenes: string[] = []
    private isStreaming = false
    private isRecording = false
    private programRevision = 0
    private previewRevision = 0
    private streamRevision = 0
    private recordRevision = 0
    private sourceRevision = 0
    private reconnectDelay = 1000
    private connectTimer: NodeJS.Timeout | null = null
    private heartbeatTimer: NodeJS.Timeout | null = null
    private refreshTimer: NodeJS.Timeout | null = null
    private sceneRefresh: Promise<void> | null = null
    private refreshDirty = false
    private sceneFailures = 0
    private pendingRequests = new Set<() => void>()

    constructor(configuration: ObsConfiguration, communicator: MixerCommunicator) {
        this.configuration = configuration
        this.communicator = communicator
    }

    connect() {
        if (!this.stopped) return
        this.stopped = false
        this.nativeStatus = this.configuration.getNativeTally() ? 'waiting' : 'disabled'
        this.communicator.emitter?.emit('obs.native-status', this.nativeStatus)
        this.publishLinkStatus({state: this.nativeStatus, bridge: '확인 대기', controller: '확인 대기', multiview: '확인 대기'})
        this.startConnection()
    }

    private isCurrent(client: OBSWebSocket) {
        return !this.stopped && this.obs === client
    }

    private canRequest(client: OBSWebSocket, epoch = this.collectionEpoch) {
        return this.isCurrent(client) && this.connected && !this.collectionChanging && epoch === this.collectionEpoch
    }

    private startConnection() {
        if (this.stopped) return
        this.reconnectTimeout = null
        const client = new OBSWebSocket()
        this.obs = client
        this.collectionChanging = false
        this.sceneFailures = 0
        this.isStreaming = false
        this.isRecording = false
        this.resetScenes()
        client.on('ConnectionError', error => this.failConnection(client, error))
        client.on('ConnectionClosed', error => this.failConnection(client, error))
        client.on('ExitStarted', () => this.failConnection(client, new Error('OBS is shutting down.')))
        client.on('CurrentProgramSceneChanged', data => {
            if (!this.canRequest(client)) return
            this.programRevision++
            this.requestBusRefresh(client)
            this.programScenes = [data.sceneName]
            this.notifyChanged()
        })
        client.on('CurrentPreviewSceneChanged', data => {
            if (!this.canRequest(client)) return
            this.previewRevision++
            this.requestBusRefresh(client)
            this.previewScenes = [data.sceneName]
            this.notifyChanged()
        })
        const refresh = () => {
            if (!this.canRequest(client)) return
            this.sourceRevision++
            this.inventoryDue = 0
            this.requestBusRefresh(client)
            this.scheduleSceneRefresh()
        }
        client.on('SceneListChanged', refresh)
        client.on('SceneCreated', refresh)
        client.on('SceneRemoved', refresh)
        client.on('SceneNameChanged', refresh)
        client.on('InputNameChanged', refresh)
        client.on('SceneItemCreated', refresh)
        client.on('SceneItemRemoved', refresh)
        client.on('SceneItemEnableStateChanged', refresh)
        client.on('CurrentSceneCollectionChanging', () => {
            if (!this.isCurrent(client)) return
            // OBS explicitly forbids requests while replacing scene collections.
            this.collectionChanging = true
            this.collectionEpoch++
            this.cancelRequests()
            this.clearRefresh()
            this.clearNative()
            this.resetScenes()
        })
        client.on('CurrentSceneCollectionChanged', () => {
            if (!this.isCurrent(client)) return
            this.collectionChanging = true
            const epoch = ++this.collectionEpoch
            this.cancelRequests()
            this.clearRefresh()
            this.clearNative()
            if (this.resumeTimer) clearTimeout(this.resumeTimer)
            this.resumeTimer = setTimeout(async () => {
                if (!this.isCurrent(client) || epoch !== this.collectionEpoch) return
                this.collectionChanging = false
                try {
                    await this.request(client, 'GetVersion', epoch)
                    if (!this.canRequest(client, epoch)) return
                    this.scheduleSceneRefresh(0)
                    this.scheduleNative(client, 0)
                    void this.updatePreviewScene(client)
                    this.updateOutputStates()
                } catch (error) {
                    if (this.canRequest(client, epoch)) this.failConnection(client, error as Error)
                }
            }, 3000)
        })
        client.on('StudioModeStateChanged', data => {
            if (!this.canRequest(client)) return
            this.previewRevision++
            if (data.studioModeEnabled) void this.updatePreviewScene(client)
            else {
                this.previewScenes = []
                this.notifyChanged()
            }
        })
        client.on('StreamStateChanged', data => {
            if (!this.isCurrent(client)) return
            this.streamRevision++
            this.isStreaming = data.outputActive
            this.notifyChanged()
        })
        client.on('RecordStateChanged', data => {
            if (!this.isCurrent(client)) return
            this.recordRevision++
            this.isRecording = data.outputActive && data.outputState !== 'OBS_WEBSOCKET_OUTPUT_PAUSED'
            this.notifyChanged()
        })

        this.connectTimer = setTimeout(() => this.failConnection(client, new Error('OBS handshake timed out.')), connectTimeoutMs)
        console.log(`Connecting to OBS at ${this.configuration.getIp()}:${this.configuration.getPort().toNumber()}`)
        client.connect(
            `ws://${this.configuration.getIp()}:${this.configuration.getPort().toNumber()}`,
            this.configuration.getPassword() || undefined,
            {rpcVersion: 1, eventSubscriptions: EventSubscription.General | EventSubscription.Config |
                EventSubscription.Scenes | EventSubscription.Inputs | EventSubscription.Outputs |
                EventSubscription.SceneItems | EventSubscription.Ui},
        ).then(() => {
            if (!this.isCurrent(client)) return
            if (this.connectTimer) clearTimeout(this.connectTimer)
            this.connectTimer = null
            this.connected = true
            this.setNativeStatus(this.nativeStatus)
            this.communicator.notifyMixerIsConnected()
            this.scheduleSceneRefresh(0)
            void this.updatePreviewScene(client)
            this.updateOutputStates()
            this.scheduleNative(client, 0)
            this.scheduleHeartbeat(client)
            console.log('Connected to OBS')
        }).catch(error => this.failConnection(client, error))
    }

    private cancelRequests() {
        this.pendingRequests.forEach(cancel => cancel())
        this.pendingRequests.clear()
    }

    private request<T extends keyof OBSRequestTypes>(client: OBSWebSocket, type: T, epoch = this.collectionEpoch, data?: OBSRequestTypes[T]): Promise<OBSResponseTypes[T]> {
        if (!this.canRequest(client, epoch)) return Promise.reject(new StaleObsRequest())
        return new Promise((resolve, reject) => {
            const cancel = () => {
                clearTimeout(timer)
                this.pendingRequests.delete(cancel)
                reject(new StaleObsRequest())
            }
            const timer = setTimeout(() => {
                const error = new Error(`OBS request timed out: ${type}`)
                reject(error)
                this.failConnection(client, error)
            }, requestTimeoutMs)
            this.pendingRequests.add(cancel)
            client.call(type, data).then(result => {
                if (this.canRequest(client, epoch)) resolve(result)
                else reject(new StaleObsRequest())
            }, reject).finally(() => {
                clearTimeout(timer)
                this.pendingRequests.delete(cancel)
            })
        })
    }

    private setNativeStatus(status: string) {
        if (status !== 'active') this.publishLinkStatus({state: status, lastSuccess: this.lastSuccess, failures: this.failures, bridge: '확인 대기', controller: '확인 대기', multiview: '확인 대기'})
        if (this.nativeStatus === status) return
        this.nativeStatus = status
        this.communicator.emitter?.emit('obs.native-status', status)
    }

    private clearNative() {
        this.nativeBusy = false
        this.inventoryDue = this.lastReport = this.lastSuccess = this.failures = 0
        this.nativeRetryMs = 5000
        if (this.nativeTimer) clearTimeout(this.nativeTimer)
        this.nativeTimer = null
        this.nativeSnapshot = null
        this.nativeInventory = ''
        this.setNativeStatus(this.configuration.getNativeTally() ? 'waiting' : 'disabled')
    }

    private scheduleNative(client: OBSWebSocket, delay = 100) {
        if (!this.configuration.getNativeTally() || !this.canRequest(client) || this.nativeTimer || this.nativeBusy) return
        if (this.nativeStatus === 'disabled') this.setNativeStatus('waiting')
        this.nativeTimer = setTimeout(async () => {
            this.nativeTimer = null
            const epoch = this.collectionEpoch
            this.nativeBusy = true
            const started = Date.now()
            const programRevision = this.programRevision
            const previewRevision = this.previewRevision
            const sourceRevision = this.sourceRevision
            let nextDelay = 100
            try {
                const previous = this.nativeSnapshot
                const compact = previous?.programViews && previous.previewViews && started < this.inventoryDue
                const response = await this.request(client, 'CallVendorRequest', epoch, {vendorName: 'sunjooan-tally', requestType: 'GetSnapshot',
                    ...(compact ? {requestData: {busOnly: true}} : {})})
                if (!this.canRequest(client, epoch)) return
                // A response captured before the latest bus/item event must not
                // overwrite newer CUT state. Retry without the normal poll wait.
                if (programRevision !== this.programRevision || previewRevision !== this.previewRevision || sourceRevision !== this.sourceRevision) {
                    nextDelay = 0
                    return
                }
                const data = response.responseData
                if (data?.busOnly === true && !compact) throw new Error("Missing full OBS inventory")
                if (data?.busOnly === true && ( !previous || data.collection !== previous.collection ||
                    !Array.isArray(data.programViews) || !Array.isArray(data.previewViews))) {
                    this.inventoryDue = 0
                    nextDelay = 0
                    return
                }
                this.nativeSnapshot = parseNativeSnapshot(data, data?.busOnly ? previous : null)
                if (!data.busOnly) this.inventoryDue = Date.now() + 2000
                this.lastSuccess = Date.now()
                this.failures = 0
                this.nativeRetryMs = 500
                this.setNativeStatus('active')
                if (!this.lastReport || this.lastSuccess - this.lastReport >= 1000) {
                    this.lastReport = this.lastSuccess
                    this.publishLinkStatus({...readObsLinkStatus(data), lastSuccess: this.lastSuccess,
                        latencyMs: this.lastSuccess - started, failures: 0, busOnly: data.busOnly === true})
                }
                if (data.busOnly) { this.notifyChanged(); return }
                const inventory = JSON.stringify(this.nativeSnapshot.scenes.map(scene => [scene.name, scene.all]))
                if (inventory !== this.nativeInventory) {
                    this.nativeInventory = inventory
                    this.scheduleSceneRefresh(0)
                }
                this.notifyChanged()
            } catch (error) {
                if (!this.canRequest(client, epoch)) return
                this.nativeSnapshot = null
                this.nativeInventory = ''
                nextDelay = this.nativeRetryMs
                this.nativeRetryMs = Math.min(5000, this.nativeRetryMs * 2)
                this.lastReport = 0
                ++this.failures
                this.setNativeStatus('fallback')
                this.notifyChanged()
                this.logRequestError(error)
            } finally {
                if (this.canRequest(client, epoch)) {
                    this.nativeBusy = false
                    this.scheduleNative(client, nextDelay)
                }
            }
        }, delay)
    }

    private resetScenes() {
        this.programRevision++
        this.previewRevision++
        this.streamRevision++
        this.recordRevision++
        this.programScenes = []
        this.previewScenes = []
        this.visibleSourcesByScene = Object.create(null)
        this.selectableSourcesByScene = Object.create(null)
        this.selectableSources = []
        this.selectableSourceCategories = Object.create(null)
        this.communicator.notifyProgramPreviewChanged(null, null)
    }

    private clearRefresh() {
        if (this.refreshTimer) clearTimeout(this.refreshTimer)
        this.refreshTimer = null
        this.sceneRefresh = null
        this.refreshDirty = false
    }

    private failConnection(client: OBSWebSocket, error: any) {
        if (!this.isCurrent(client)) return
        this.obs = null
        this.connected = false
        if (this.connectTimer) clearTimeout(this.connectTimer)
        if (this.resumeTimer) clearTimeout(this.resumeTimer)
        if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer)
        this.connectTimer = this.heartbeatTimer = null
        this.cancelRequests()
        this.clearRefresh()
        this.clearNative()
        this.resetScenes()
        this.communicator.notifyMixerIsDisconnected()
        client.removeAllListeners()
        void client.disconnect().catch(() => {})
        console.error('OBS connection lost:', error?.message || error?.code || 'Socket closed')
        this.reconnectTimeout = setTimeout(() => this.startConnection(), this.collectionChanging ? Math.max(3000, this.reconnectDelay) : this.reconnectDelay)
        this.reconnectDelay = Math.min(this.reconnectDelay * 2, 10000)
    }

    private scheduleHeartbeat(client: OBSWebSocket) {
        this.heartbeatTimer = setTimeout(async () => {
            this.heartbeatTimer = null
            if (!this.isCurrent(client)) return
            if (!this.collectionChanging) {
                try {
                    await this.request(client, 'GetVersion')
                    this.reconnectDelay = 1000
                } catch (error) { this.logRequestError(error) }
            }
            if (this.isCurrent(client)) this.scheduleHeartbeat(client)
        }, heartbeatMs)
    }

    private async updatePreviewScene(client: OBSWebSocket) {
        const revision = this.previewRevision
        const epoch = this.collectionEpoch
        try {
            const studio = await this.request(client, 'GetStudioModeEnabled', epoch)
            const scenes = studio.studioModeEnabled
                ? [(await this.request(client, 'GetCurrentPreviewScene', epoch)).sceneName] : []
            if (!this.canRequest(client, epoch) || revision !== this.previewRevision) return
            this.previewScenes = scenes
            this.notifyChanged()
        } catch (error) { this.logRequestError(error) }
    }

    private updateOutputStates() {
        const client = this.obs
        if (!client) return
        const mode = this.configuration.getLiveMode()
        const epoch = this.collectionEpoch
        // Never query FFmpeg/output status in always mode (previous crash mitigation).
        if (mode === 'stream' || mode === 'streamOrRecord') {
            const revision = this.streamRevision
            void this.request(client, 'GetStreamStatus').then(data => {
                if (!this.canRequest(client, epoch) || revision !== this.streamRevision) return
                this.isStreaming = data.outputActive
                this.notifyChanged()
            }).catch(error => this.logRequestError(error))
        }
        if (mode === 'record' || mode === 'streamOrRecord') {
            const revision = this.recordRevision
            void this.request(client, 'GetRecordStatus').then(data => {
                if (!this.canRequest(client, epoch) || revision !== this.recordRevision) return
                this.isRecording = data.outputActive && !data.outputPaused
                this.notifyChanged()
            }).catch(error => this.logRequestError(error))
        }
    }

    private logRequestError(error: any) {
        if (!(error instanceof StaleObsRequest)) console.error('OBS request failed:', error?.message || error)
    }

    private scheduleSceneRefresh(delay = 50) {
        this.refreshDirty = true
        if (this.refreshTimer || this.sceneRefresh) return
        this.refreshTimer = setTimeout(() => {
            this.refreshTimer = null
            const client = this.obs
            if (!client || !this.canRequest(client)) return
            this.refreshDirty = false
            const task = this.updateScenes(client)
            this.sceneRefresh = task
            let retryDelay = 100
            void task.catch(error => {
                this.logRequestError(error)
                retryDelay = 1000
                if (this.canRequest(client)) {
                    if (++this.sceneFailures >= 3) this.failConnection(client, error)
                    else this.refreshDirty = true
                }
            }).finally(() => {
                if (this.sceneRefresh !== task) return
                this.sceneRefresh = null
                if (this.refreshDirty && this.canRequest(client)) this.scheduleSceneRefresh(retryDelay)
            })
        }, delay)
    }

    private async updateScenes(client: OBSWebSocket) {
        const revision = this.programRevision
        const sourceRevision = this.sourceRevision
        const epoch = this.collectionEpoch
        const data = await this.request(client, 'GetSceneList')
        const names = data.scenes.map(scene => String(scene.sceneName))
        const sources = new Set<string>()
        const categories: {[name: string]: SourceCategory} = Object.create(null)
        const visible: {[name: string]: string[]} = Object.create(null)
        const selectable: {[name: string]: string[]} = Object.create(null)
        const cache = new Map<string, any[]>()
        // Query each scene/group only once per refresh, sequentially to bound OBS load.
        const collect = async (name: string, group: boolean, path: Set<string>): Promise<SceneSourceSnapshot> => {
            if (path.has(name)) return {all: [], visible: []}
            if (path.size >= 64) throw new Error('OBS nested scene depth exceeds 64.')
            const key = `${group}:${name}`
            let items = cache.get(key)
            if (!items) {
                items = (await this.request(client, group ? 'GetGroupSceneItemList' : 'GetSceneItemList', epoch, {sceneName: name})).sceneItems
                cache.set(key, items)
            }
            const nextPath = new Set(path).add(name)
            const all: string[] = []
            const visible: string[] = []
            for (const item of items) {
                const source = String(item.sourceName || '')
                if (!source) continue
                const isGroup = item.isGroup === true || item.sourceKind === 'group'
                const nested = isGroup || item.sourceType === 'OBS_SOURCE_TYPE_SCENE' || item.sourceKind === 'scene'
                sources.add(source)
                categories[source] = isGroup ? 'group' : 'source'
                const children = nested ? await collect(source, isGroup, nextPath) : {all: [], visible: []}
                all.push(source, ...children.all)
                if (item.sceneItemEnabled === false) continue
                visible.push(`${obsSourceChannelPrefix}${source}`)
                if (nested) visible.push(source, ...children.visible)
            }
            return {
                all: Array.from(new Set(all)),
                visible: Array.from(new Set(visible)),
            }
        }
        for (const name of names) {
            const snapshot = await collect(name, false, new Set())
            selectable[name] = snapshot.all
            visible[name] = snapshot.visible
        }
        if (!this.canRequest(client, epoch) || sourceRevision !== this.sourceRevision) return
        for (const scene of this.nativeSnapshot?.scenes || []) {
            if (!names.includes(scene.name)) continue
            selectable[scene.name] = Array.from(new Set([...selectable[scene.name], ...scene.all]))
            for (const source of scene.all) { sources.add(source); categories[source] = categories[source] || 'source' }
        }
        // Publish a complete snapshot; never erase the cache while reads are in flight.
        this.visibleSourcesByScene = visible
        this.selectableSourcesByScene = selectable
        this.selectableSources = Array.from(sources).sort((a, b) => a.localeCompare(b))
        this.selectableSourceCategories = categories
        this.sceneFailures = 0
        this.communicator.notifyChannels([
            ...names.flatMap(sceneName => [
                new Channel(sceneName, 'Entire scene', 'scene', sceneName, sceneName, 'scene'),
                ...selectable[sceneName].map(sourceName => new Channel(
                    sceneSourceChannelId(sceneName, sourceName),
                    sourceName,
                    categories[sourceName],
                    sceneName,
                    sceneName,
                    'scene',
                )),
            ]),
        ])
        if (revision === this.programRevision && data.currentProgramSceneName) this.programScenes = [data.currentProgramSceneName]
        this.reconnectDelay = 1000
        this.notifyChanged()
    }

    private notifyChanged() {
        if (!this.connected || this.collectionChanging || this.stopped) return
        const expand = (scenes: string[]) => Array.from(new Set(scenes.flatMap(scene => {
            const visible = this.visibleSourcesByScene[scene] || []
            const contextual = visible
                .filter(channelId => channelId.startsWith(obsSourceChannelPrefix))
                .map(channelId => sceneSourceChannelId(scene, channelId.slice(obsSourceChannelPrefix.length)))
            // Legacy global source IDs stay active for existing saved configurations.
            return [scene, ...visible, ...contextual]
        })))
        const native = this.configuration.getNativeTally() ? this.nativeSnapshot : null
        const nativeExpand = (roots: string[], views = native?.scenes) => Array.from(new Set(roots.flatMap(root => {
            const scene = views?.find(item => item.name === root)
            return [root, ...(scene?.visible || []).flatMap(source => [
                `${obsSourceChannelPrefix}${source}`, sceneSourceChannelId(root, source),
                ...(native?.scenes.some(item => item.name === source) ? [source] : []),
            ])]
        }))).sort()
        const programs = native ? nativeExpand(native.programScenes, native.programViews || native.scenes) : expand(this.programScenes)
        const mode = this.configuration.getLiveMode()
        const previewOnly = mode === 'stream' ? !this.isStreaming : mode === 'record' ? !this.isRecording
            : mode === 'streamOrRecord' ? !this.isStreaming && !this.isRecording : false
        this.communicator.notifyProgramPreviewChanged(previewOnly ? [] : programs, previewOnly ? programs : native ? nativeExpand(native.previewScenes, native.previewViews || native.scenes) : expand(this.previewScenes))
    }

    disconnect() {
        this.stopped = true
        const client = this.obs
        this.obs = null
        this.connected = false
        if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout)
        if (this.connectTimer) clearTimeout(this.connectTimer)
        if (this.resumeTimer) clearTimeout(this.resumeTimer)
        if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer)
        this.reconnectTimeout = this.connectTimer = this.heartbeatTimer = null
        this.cancelRequests()
        this.clearRefresh()
        this.clearNative()
        this.resetScenes()
        this.communicator.notifyMixerIsDisconnected()
        if (client) {
            client.removeAllListeners()
            void client.disconnect().catch(() => {})
        }
    }

    isConnected() { return this.connected }
    static readonly ID: 'obs' = 'obs'
}

export default ObsConnector
