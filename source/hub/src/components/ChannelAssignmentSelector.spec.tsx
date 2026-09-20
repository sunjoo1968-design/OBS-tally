import React from 'react'
import { fireEvent, render } from '@testing-library/react'
import '@testing-library/jest-dom'
import Channel from '../domain/Channel'
import ChannelAssignmentSelector from './ChannelAssignmentSelector'

const channels = [
    new Channel('Scene A', 'Entire scene', 'scene', 'Scene A', 'Scene A', 'scene'),
    new Channel('obs-scene-source:Scene%20A:Cam1', 'Cam1', 'source', 'Scene A', 'Scene A', 'scene'),
    new Channel('Scene B', 'Entire scene', 'scene', 'Scene B', 'Scene B', 'scene'),
    new Channel('obs-scene-source:Scene%20B:Cam2', 'Cam2', 'source', 'Scene B', 'Scene B', 'scene'),
]

test('selects a context before assigning one subordinate source', () => {
    const onChange = jest.fn()
    const {getByTestId} = render(<ChannelAssignmentSelector channels={channels} onChange={onChange} />)

    fireEvent.change(getByTestId('channel-context-selector'), {target: {value: 'Scene B'}})
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.change(getByTestId('channel-source-selector'), {target: {value: 'obs-scene-source:Scene%20B:Cam2'}})
    expect(onChange).toHaveBeenCalledWith('obs-scene-source:Scene%20B:Cam2')
})

test('shows a saved legacy assignment without changing it', () => {
    const onChange = jest.fn()
    const {getByTestId, getByText} = render(
        <ChannelAssignmentSelector channels={channels} value="obs-source:OldCam" onChange={onChange} />
    )

    expect(getByTestId('channel-context-selector')).toHaveValue('__saved-legacy-assignment__')
    expect(getByTestId('channel-source-selector')).toHaveValue('obs-source:OldCam')
    expect(getByText('obs-source:OldCam')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
})

test('keeps the flat selector for mixers without contextual channels', () => {
    const flatChannels = [new Channel('1', 'Camera 1'), new Channel('2', 'Camera 2')]
    const {getByRole, queryByTestId} = render(<ChannelAssignmentSelector channels={flatChannels} value="2" />)

    expect(queryByTestId('channel-context-selector')).not.toBeInTheDocument()
    expect(getByRole('combobox')).toHaveValue('2')
})

test('serializes and restores channel context metadata', () => {
    const restored = Channel.fromJson(channels[1].toJson())

    expect(restored.contextId).toBe('Scene A')
    expect(restored.contextName).toBe('Scene A')
    expect(restored.contextType).toBe('scene')
})
