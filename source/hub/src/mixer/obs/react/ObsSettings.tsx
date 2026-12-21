import { ObsLinkStatus } from '../ObsLinkStatus'
import { APP_VERSION } from '../../../appMetadata'
import React, { useEffect, useMemo, useState } from 'react'
import { Checkbox, FormControlLabel, Typography } from '@material-ui/core'
import MixerSettingsWrapper from '../../../components/config/MixerSettingsWrapper'
import ValidatingInput from '../../../components/config/ValidatingInput'
import ExternalLink from '../../../components/ExternalLink'
import { useObsConfiguration } from '../../../hooks/useConfiguration'
import { socket } from '../../../hooks/useSocket'
import { ObsConfigurationLiveMode } from '../ObsConfiguration'
import ObsLiveModeSelect from './ObsLiveModeSelect'

const OBS_CONNECTOR_ID = "obs"

type ObsSettingsProps = {
    id: typeof OBS_CONNECTOR_ID,
    label: string,
}

function ObsSettings(props: ObsSettingsProps) {
    const configuration = useObsConfiguration()
    const [ip, setIp] = useState<string|null>(null)
    const [ipValid, setIpValid] = useState(true)
    const [port, setPort] = useState<string|null>(null)
    const [portValid, setPortValid] = useState(true)
    const [password, setPassword] = useState<string|null>(null)
    const [liveMode, setLiveMode] = useState<ObsConfigurationLiveMode|null>(null)
    const [nativeTally, setNativeTally] = useState(false)
    const [nativeStatus, setNativeStatus] = useState('waiting')
    const [linkStatus, setLinkStatus] = useState<ObsLinkStatus|null>(null)
    useEffect(() => {
        socket.on('obs.native-status', setNativeStatus)
        socket.on('obs.link-status', setLinkStatus)
        const disconnected = () => { setLinkStatus(null); setNativeStatus('waiting') }
        const statusSocket = socket as typeof socket & {off(event: 'disconnect', callback: () => void): void}
        statusSocket.on('disconnect', disconnected)
        socket.emit('events.obs.link-state.request')
        return () => {
            socket.off('obs.native-status', setNativeStatus); socket.off('obs.link-status', setLinkStatus)
            statusSocket.off('disconnect', disconnected)
        }
    }, [])
    useEffect(() => {
        if (configuration) socket.emit('events.obs.link-state.request')
    }, [configuration])
    const nativeLabels: {[status: string]: string} = {
        active: '실제 표시 경로 판정 중', fallback: '보조 플러그인 미연결 / 기존 방식 사용 중',
        waiting: 'OBS 보조 플러그인 연결 대기', disabled: '기존 장면·소스 판정 사용 중',
    }
    const liveModeValid = liveMode !== null
    const isLoading = !configuration
    const isValid = ipValid && portValid && liveModeValid

    useMemo(() => {
        // when default settings change
        if (configuration) {
            setLiveMode(configuration.getLiveMode())
            setNativeTally(configuration.getNativeTally())
        }
    }, [configuration])

    const handleSave = () => {
        if (configuration === undefined) {
            console.error("Not saving, because there is an invalid value in the form.")
        } else if (props.id !== OBS_CONNECTOR_ID) {
            console.warn(`Changing id prop of ObsSettings is not supported. But got ${props.id}.`)
        } else {
            const config = configuration.clone()
            config.setIp(ip)
            config.setPort(port)
            config.setPassword(password)
            config.setLiveMode(liveMode)
            config.setNativeTally(nativeTally)

            socket.emit('config.change.obs', config.toJson(), props.id)
        }
    }

    return (
        <MixerSettingsWrapper 
            title="OBS Studio Configuration"
            testId="obs"
            description={<>Connects to OBS Studio over network using <ExternalLink href="https://github.com/obsproject/obs-websocket">obs-websocket 5.x</ExternalLink>.</>}
            canBeSaved={isValid}
            isLoading={isLoading}
            onSave={handleSave}
        >
            { configuration && (<>
                <ValidatingInput label="Obs IP" testId="obs-ip" object={configuration} propertyName="ip" onValid={(newIp) => { setIp(newIp); setIpValid(true) }} onInvalid={() => setIpValid(false)} />
                <ValidatingInput label="Obs Port" testId="obs-port" object={configuration} propertyName="port" onValid={(newPort) => { setPort(newPort); setPortValid(true) }} onInvalid={() => setPortValid(false)} />
                <ValidatingInput label="Obs Password" testId="obs-password" object={configuration} propertyName="password" onValid={(newPassword) => { setPassword(newPassword) }} onInvalid={() => {}} />
                <FormControlLabel control={<Checkbox checked={nativeTally} onChange={(_, checked) => setNativeTally(checked)} />} label="실제 표시 경로 판정 (Camera MIX / Source Switcher)" />
                <Typography variant="body2">기존 장면·소스 배정을 유지합니다. OBS Tally Bridge 설치 시 비공개 MIX 경로도 판정하며, 미연결 시 기존 방식으로 동작합니다.</Typography>
                <Typography variant="body2">연동 상태: {nativeLabels[nativeStatus] || nativeLabels.waiting} (저장된 설정 기준)</Typography>
                <Typography variant="subtitle2">SJ-Tally 연결·버전</Typography>
                <Typography variant="body2">OBS 연결: {linkStatus?.connected ? '연결됨' : '연결 대기 / 미연결'}</Typography>
                <Typography variant="body2">Tally 허브: {APP_VERSION}</Typography>
                {linkStatus && <>
                    <Typography variant="body2">{linkStatus.compatibility || '연결 확인 대기'}</Typography>
                    <Typography variant="body2">마지막 정상 수신 {linkStatus.lastSuccess ? new Date(linkStatus.lastSuccess).toLocaleTimeString() : '대기 중'} · 연속 오류 {linkStatus.failures || 0}회</Typography>
                    {linkStatus.traffic && <Typography variant="body2">
                        현재 연결 누적 · 요청 {linkStatus.traffic.requests} · 성공 응답 {linkStatus.traffic.responses}
                        <br/>브리지 요청 · 전체 {linkStatus.traffic.full} · 출력 경로 {linkStatus.traffic.compact}
                        <br/>장면 목록 조회 {linkStatus.traffic.scans} · 표시 상태 부분 갱신 {linkStatus.traffic.partial}
                    </Typography>}
                    {linkStatus.latencyMs !== undefined && <Typography variant="body2">브리지 응답 {linkStatus.latencyMs} ms · {linkStatus.busOnly ? '출력 경로' : '전체 목록'}</Typography>}
                    <button type="button" onClick={() => {
                        const blob = new Blob([JSON.stringify({version: APP_VERSION, time: new Date().toISOString(), status: linkStatus}, null, 2)], {type: 'application/json'})
                        const link = document.createElement('a')
                        link.href = URL.createObjectURL(blob)
                        link.download = 'SJ-Tally-status.json'
                        link.click()
                        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
                    }}>진단 상태 저장</button>
                    <Typography variant="body2">OBS Tally: {linkStatus.bridge}</Typography>
                    <Typography variant="body2">Controller: {linkStatus.controller}</Typography>
                    <Typography variant="body2">Multiview: {linkStatus.multiview}</Typography>
                </>}
                <ObsLiveModeSelect label="On-Air Status" testId="obs-liveMode" value={liveMode} onChange={setLiveMode} />
            </>)}
        </MixerSettingsWrapper>
    )
}

ObsSettings.defaultProps = {
    id: OBS_CONNECTOR_ID,
    label: "OBS Studio",
}

export default ObsSettings
