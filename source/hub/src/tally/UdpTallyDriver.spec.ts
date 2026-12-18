import { EventEmitter } from 'events'
import UdpTallyDriver from './UdpTallyDriver'
import CommandCreator from './CommandCreator'

jest.mock('dgram', () => ({__esModule: true, default: {createSocket: jest.fn()}}))
const dgram = require('dgram').default

describe('OBS listener CUT preview confirmation', () => {
    let driver: UdpTallyDriver
    let container: any
    let configuration: any
    let socket: any
    let tally: any
    const update = (state: 'preview' | 'on-air' | 'release' | 'unknown') => {
        container.lastPrograms = state === 'unknown' ? null : state === 'on-air' ? ['CAM'] : []
        container.lastPreviews = state === 'preview' ? ['CAM'] : []
        driver.updateTallyState(tally, container.lastPrograms, container.lastPreviews)
    }
    beforeEach(() => {
        jest.useFakeTimers()
        tally = {name: 'CAM', port: 7411, address: '127.0.0.1', isActive: () => true}
        container = {addUdpTallyDriver: jest.fn(), getUdpTallies: () => [], get: () => tally}
        configuration = {getMixerSelection: () => 'obs', getTallyPort: () => 0,
            getTallyKeepAlivesPerSecond: () => 10, getTallyConfiguration: () => ({})}
        socket = new EventEmitter()
        socket.bind = () => { socket.emit('listening') }
        socket.address = () => ({address: '127.0.0.1', port: 0})
        socket.send = jest.fn()
        dgram.createSocket.mockReturnValue(socket)
        jest.spyOn(console, 'log').mockImplementation(() => {})
        jest.spyOn(CommandCreator, 'getState').mockImplementation((_, programs, previews) =>
            programs === null ? 'unknown' : programs.includes('CAM') ? 'on-air' : previews?.includes('CAM') ? 'preview' : 'release')
        jest.spyOn(CommandCreator, 'createStateCommand').mockImplementation((t, p, v) => CommandCreator.getState(t, p, v))
        driver = new UdpTallyDriver(configuration, container)
    })
    afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); jest.restoreAllMocks() })
    test('reconnect preserves assignment and cancels previous preview', () => {
        tally.channelId='CAM'
        container.getOrCreate=()=>tally
        container.update=jest.fn()
        update('preview')
        ;(driver as any).tallyReported('CAM',{address:'192.168.0.10',port:7411})
        expect(container.update).toHaveBeenCalledWith(tally)
        expect(tally.channelId).toBe('CAM')
        expect(tally.lastReportMs).toBeGreaterThan(0)
        jest.advanceTimersByTime(150)
        expect(socket.send).not.toHaveBeenCalled()
    })
    test('brief green then CUT sends red immediately without sending green', () => {
        update('preview'); jest.advanceTimersByTime(40); update('on-air')
        expect(socket.send.mock.calls.map((call: any) => call[0])).toEqual(['on-air'])
        jest.advanceTimersByTime(500)
        expect(socket.send.mock.calls.map((call: any) => call[0])).toEqual(['on-air'])
    })
    test('stable preview confirms once after 120ms; keep-alives cannot postpone it', () => {
        update('preview'); jest.advanceTimersByTime(80); update('preview')
        jest.advanceTimersByTime(39); expect(socket.send).not.toHaveBeenCalled()
        jest.advanceTimersByTime(1); expect(socket.send.mock.calls[0][0]).toBe('preview')
        update('on-air'); expect(socket.send.mock.calls[1][0]).toBe('on-air')
    })
    test.each(['release', 'unknown'] as const)('%s cancels pending green', state => {
        update('preview'); jest.advanceTimersByTime(50); update(state)
        jest.advanceTimersByTime(500)
        expect(socket.send.mock.calls.map((call: any) => call[0])).toEqual([state])
    })
    test('removed or replaced listener cannot receive pending preview', () => {
        update('preview'); container.get = () => undefined
        jest.advanceTimersByTime(120); expect(socket.send).not.toHaveBeenCalled()
    })
    test('vMix and ATEM preview timing is unchanged', () => {
        configuration.getMixerSelection = () => 'atem'
        update('preview'); expect(socket.send.mock.calls[0][0]).toBe('preview')
    })
    test('rapid repeated cuts never allow a cancelled preview to send later', () => {
        for (let i = 0; i < 100; i++) { update('preview'); jest.advanceTimersByTime(5); update('on-air') }
        jest.advanceTimersByTime(200)
        expect(socket.send).toHaveBeenCalledTimes(100)
        expect(socket.send.mock.calls.every((call: any) => call[0] === 'on-air')).toBe(true)
    })
})
