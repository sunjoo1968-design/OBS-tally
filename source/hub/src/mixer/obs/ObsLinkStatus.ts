export type ObsTraffic = {requests: number, responses: number, full: number, compact: number, scans: number, partial: number, started: number}
export type ObsLinkStatus = {traffic?: ObsTraffic, state: string, bridge: string, controller: string, multiview: string, compatibility?: string, connected?: boolean, lastSuccess?: number, latencyMs?: number, failures?: number, busOnly?: boolean}
export function readObsLinkStatus(value: any): ObsLinkStatus {
    const text = (key: string): string => {
        if (!Object.prototype.hasOwnProperty.call(value || {}, key)) return '미보고 (이전 플러그인)'
        const result = value[key]
        if (typeof result !== 'string' || result.length > 160) return '잘못된 버전 정보'
        return result || '미설치'
    }
    const compatible = value?.suite_contract === 2 && value?.['camera-mix-hybrid_contract'] === 2 && value?.['obs-multiview-plus_contract'] === 2
    const compatibility = compatible ? '연동 규격 2 호환 확인' : '전체 호환 미확인: 미설치 또는 이전 모듈을 확인하세요'
    return {compatibility, state: 'active', bridge: text('version'), controller: text('camera-mix-hybrid'), multiview: text('obs-multiview-plus')}
}
