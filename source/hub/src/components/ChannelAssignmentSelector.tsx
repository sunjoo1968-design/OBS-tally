import { FormControl, makeStyles, Select, Typography } from '@material-ui/core'
import React, { useEffect, useMemo, useState } from 'react'
import Channel, { ChannelContextType } from '../domain/Channel'
import ChannelSelector from './ChannelSelector'
import uniqueId from './uniqueId'

const legacyContextId = '__saved-legacy-assignment__'

const useStyles = makeStyles(theme => ({
    root: {
        display: 'grid',
        gridTemplateColumns: '1fr',
        gap: theme.spacing(1.25),
        width: '100%',
    },
    control: {
        minWidth: 0,
        width: '100%',
    },
    label: {
        color: theme.palette.grey[300],
        fontSize: '0.68rem',
        fontWeight: 700,
        lineHeight: 1,
        marginBottom: theme.spacing(0.75),
        textTransform: 'uppercase',
    },
    select: {
        minHeight: '42px',
        paddingTop: `${theme.spacing(1.25)}px !important`,
        paddingBottom: `${theme.spacing(1.25)}px !important`,
        paddingLeft: `${theme.spacing(1.5)}px !important`,
        paddingRight: `${theme.spacing(4)}px !important`,
        boxSizing: 'border-box',
    },
}))

type Context = {
    id: string
    name: string
    type: ChannelContextType
}

type ChannelAssignmentSelectorProps = {
    channels?: Channel[]
    value?: string
    onChange?: (value: string|null) => void
}

const sourceLabel = (channel: Channel) => channel.category === 'scene'
    ? '(entire scene)'
    : (channel.name || `Channel ${channel.id}`)

const ChannelAssignmentSelector = ({channels = [], value, onChange}: ChannelAssignmentSelectorProps) => {
    const classes = useStyles()
    const contextualChannels = useMemo(() => channels.filter(channel => !!channel.contextId), [channels])
    const selectedChannel = contextualChannels.find(channel => channel.id === value)
    const hasLegacyValue = !!value && !selectedChannel
    const [contextId, setContextId] = useState(selectedChannel?.contextId || (hasLegacyValue ? legacyContextId : ''))
    const [idPrefix] = useState(() => uniqueId())

    useEffect(() => {
        if (selectedChannel?.contextId) setContextId(selectedChannel.contextId)
        else if (hasLegacyValue) setContextId(legacyContextId)
        else if (!value) setContextId('')
    }, [selectedChannel?.contextId, hasLegacyValue, value])

    if (contextualChannels.length === 0) {
        return <ChannelSelector channels={channels} value={value} onChange={onChange} />
    }

    const contexts = Array.from(contextualChannels.reduce((items, channel) => {
        if (!items.has(channel.contextId)) {
            items.set(channel.contextId, {
                id: channel.contextId,
                name: channel.contextName || channel.contextId,
                type: channel.contextType || 'scene',
            })
        }
        return items
    }, new Map<string, Context>()).values()).sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}))
    if (hasLegacyValue) contexts.unshift({id: legacyContextId, name: 'Saved legacy assignment', type: 'scene'})
    const sources = (contextId === legacyContextId && value
        ? [new Channel(value, value, 'source', legacyContextId, 'Saved legacy assignment', 'scene')]
        : contextualChannels)
        .filter(channel => channel.contextId === contextId)
        .sort((a, b) => {
            if (a.category === 'scene') return -1
            if (b.category === 'scene') return 1
            return sourceLabel(a).localeCompare(sourceLabel(b))
        })
    const contextType = contexts.find(context => context.id === contextId)?.type || contexts[0]?.type || 'scene'
    const selectedSourceId = contextId === legacyContextId && value
        ? value
        : (selectedChannel?.contextId === contextId ? selectedChannel.id : '')

    const handleContextChange = (event) => {
        const nextContextId = event.target.value.toString()
        setContextId(nextContextId)
        if (!nextContextId && onChange) onChange(null)
    }
    const handleSourceChange = (event) => {
        const nextChannelId = event.target.value.toString()
        if (nextChannelId && onChange) onChange(nextChannelId)
    }

    return <div className={classes.root} data-testid="channel-assignment-selector">
        <FormControl className={classes.control} size="small">
            <Typography className={classes.label} component="label" htmlFor={`${idPrefix}-context`}>
                {contextType === 'mix' ? 'Mix / Output' : 'Scene'}
            </Typography>
            <Select
                native
                variant="outlined"
                inputProps={{id: `${idPrefix}-context`, 'aria-label': contextType === 'mix' ? 'Mix / Output' : 'Scene', 'data-testid': 'channel-context-selector'}}
                classes={{select: classes.select}}
                value={contextId}
                onChange={handleContextChange}
            >
                <option value="">(unpatched)</option>
                {contexts.map(context => <option key={context.id} value={context.id}>{context.name}</option>)}
            </Select>
        </FormControl>
        <FormControl className={classes.control} size="small" disabled={!contextId}>
            <Typography className={classes.label} component="label" htmlFor={`${idPrefix}-source`}>Source</Typography>
            <Select
                native
                variant="outlined"
                inputProps={{id: `${idPrefix}-source`, 'aria-label': 'Source', 'data-testid': 'channel-source-selector'}}
                classes={{select: classes.select}}
                value={selectedSourceId}
                onChange={handleSourceChange}
            >
                <option value="">Select a source</option>
                {sources.map(channel => <option key={channel.id} value={channel.id}>{sourceLabel(channel)}</option>)}
            </Select>
        </FormControl>
    </div>
}

export default ChannelAssignmentSelector
