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

test('bus-only update uses only matching inventories and keeps current visibility', () => {
    const previous = parseNativeSnapshot(valid())
    const update = {...valid(), busOnly: true, scenes: [], programViews: [{name: '__proto__', visible: [{name: 'new'}]}], previewViews: []}
    const next = parseNativeSnapshot(update, previous)
    expect(next.scenes).toBe(previous.scenes)
    expect(next.programViews![0].visible).toEqual(['new'])
    expect(() => parseNativeSnapshot(update)).toThrow()
    expect(() => parseNativeSnapshot({...update, collection: 'Other'}, previous)).toThrow()
    expect(() => parseNativeSnapshot({...update, programViews: undefined}, previous)).toThrow()
})

test('rejects a missing or swapped program bus before updating lamps', () => {
    const base = valid()
    expect(() => parseNativeSnapshot({...base, programViews: [], previewViews: []})).toThrow()
    expect(() => parseNativeSnapshot({...base, scenes: [...base.scenes, {name: 'B', all: [], visible: []}],
        programViews: [{name: 'B', visible: []}], previewViews: []})).toThrow()
})
