export type NativeScene = {name: string, all: string[], visible: string[]}
export type NativeSnapshot = {collection: string, scenes: NativeScene[], programScenes: string[], previewScenes: string[], programViews?: NativeScene[], previewViews?: NativeScene[]}
export function parseNativeSnapshot(value: any, previous: NativeSnapshot | null = null): NativeSnapshot {
    if (!value || value.protocol !== 1 || value.ready !== true || typeof value.collection !== 'string') throw new Error('OBS Tally Bridge is unavailable')
    const names = (items: any, limit: number): string[] => {
        if (!Array.isArray(items) || items.length > limit) throw new Error('Invalid native tally list')
        const result = items.map(item => {
            if (!item || typeof item.name !== 'string' || !item.name || item.name.length > 1024) throw new Error('Invalid native tally source')
            return item.name as string
        })
        return Array.from(new Set(result)).sort()
    }
    if (!Array.isArray(value.scenes) || value.scenes.length > 512) throw new Error('Invalid native tally scenes')
    if (value.busOnly && (!previous || previous.collection !== value.collection || !Array.isArray(value.programViews) || !Array.isArray(value.previewViews)))
        throw new Error('Missing inventory for bus update')
    const cached = value.busOnly ? previous?.scenes : undefined
    const sceneNames = new Set<string>(cached?.map(scene => scene.name))
    const scenes = cached || value.scenes.map((item: any) => {
        const name = names([item], 1)[0]
        if (sceneNames.has(name)) throw new Error('Duplicate native tally scene')
        sceneNames.add(name)
        return {name, all: names(item.all, 8192), visible: names(item.visible, 8192)}
    })
    const programScenes = names(value.programScenes, 512), previewScenes = names(value.previewScenes, 512)
    if ([...programScenes, ...previewScenes].some(name => !sceneNames.has(name))) throw new Error('Unknown native tally root')
    const views = (items: any): NativeScene[] | undefined => {
        if (items === undefined) return undefined // compatible with obs.1 bridge
        if (!Array.isArray(items) || items.length > 512) throw new Error('Invalid bus views')
        const used = new Set<string>()
        return items.map(item => {
            const name = names([item], 1)[0]
            if (!sceneNames.has(name) || used.has(name)) throw new Error('Invalid bus view root')
            used.add(name)
            return {name, all: [], visible: names(item.visible, 8192)}
        })
    }
    const programViews = views(value.programViews), previewViews = views(value.previewViews)
    // Legacy bridges omit both views. Never combine a partial bus with another frame.
    if (programViews || previewViews) {
        const matches = (roots: string[], rows?: NativeScene[]) => {
            const expected = new Set(roots)
            return rows && rows.length === expected.size && rows.every(row => expected.has(row.name))
        }
        if (!matches(programScenes, programViews) || !matches(previewScenes, previewViews))
            throw new Error('Inconsistent native tally bus views')
    }
    return {collection: value.collection, scenes, programScenes, previewScenes, programViews, previewViews}
}
