export type ChannelSaveObject = {
    id: string
    name?: string
    category?: ChannelCategory
    contextId?: string
    contextName?: string
    contextType?: ChannelContextType
}

export type ChannelCategory = "scene" | "group" | "source"
export type ChannelContextType = "scene" | "mix"

class Channel {
    id: string
    name?: string
    category?: ChannelCategory
    contextId?: string
    contextName?: string
    contextType?: ChannelContextType

    constructor(
        id: string,
        name?: string,
        category?: ChannelCategory,
        contextId?: string,
        contextName?: string,
        contextType?: ChannelContextType,
    ) {
        this.id = id.toString()
        this.name = name
        this.category = category
        this.contextId = contextId
        this.contextName = contextName
        this.contextType = contextType
    }

    toJson(): ChannelSaveObject {
        return {
            id: this.id,
            name: this.name,
            category: this.category,
            contextId: this.contextId,
            contextName: this.contextName,
            contextType: this.contextType,
        }
    }
    toString() {
        return this.name || this.id
    }

    static fromJson = function(valueObject: ChannelSaveObject) {
        const channel = new Channel(
            valueObject.id,
            valueObject.name,
            valueObject.category,
            valueObject.contextId,
            valueObject.contextName,
            valueObject.contextType,
        )
        return channel
    }
}

export default Channel
