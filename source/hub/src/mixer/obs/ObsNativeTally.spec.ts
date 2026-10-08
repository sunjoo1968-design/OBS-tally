import { parseNativeSnapshot } from './ObsNativeTally'
const valid = () => ({protocol: 1, ready: true, collection: 'Main', scenes: [{name: '__proto__', all: [{name: 'constructor'}], visible: [{name: 'constructor'}]}], programScenes: [{name: '__proto__'}], previewScenes: []})
test('native snapshot preserves arbitrary names without prototype keys', () => {
    expect(parseNativeSnapshot(valid()).scenes[0].visible).toEqual(['constructor'])
})
test.each([null, {}, {...valid(), ready: false}, {...valid(), protocol: 2}, {...valid(), programScenes: [{name: 'Missing'}]}, {...valid(), scenes: [valid().scenes[0], valid().scenes[0]]}])('invalid native data rejects to legacy mode', input => {
    expect(() => parseNativeSnapshot(input)).toThrow()
})
test('oversized source list rejects', () => {
    const data = valid(); data.scenes[0].all = Array(8193).fill({name: 'Camera'})
    expect(() => parseNativeSnapshot(data)).toThrow()
})
