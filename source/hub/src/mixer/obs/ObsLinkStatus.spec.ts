import {readObsLinkStatus} from './ObsLinkStatus'
describe('OBS Link status', () => {
    it('reports older bridge metadata without changing protocol compatibility', () => {
        const status=readObsLinkStatus({version:'1.6.0-obs.5'})
        expect(status.controller).toContain('미보고')
        expect(status.compatibility).toContain('미확인')
    })
    it('distinguishes missing from reported module', () => {
        expect(readObsLinkStatus({'camera-mix-hybrid':''}).controller).toBe('미설치')
    })
    it('validates bounded untrusted metadata', () => {
        expect(readObsLinkStatus({version:'x'.repeat(161)}).bridge).toContain('잘못된')
        expect(readObsLinkStatus({version:42}).bridge).toContain('잘못된')
    })
    it('confirms only the explicitly reported common contract', () => {
        const data={suite_contract:2,'camera-mix-hybrid_contract':2,'obs-multiview-plus_contract':2}
        expect(readObsLinkStatus(data).compatibility).toContain('호환 확인')
        expect(readObsLinkStatus({...data,'obs-multiview-plus_contract':1}).compatibility).toContain('미확인')
    })
})
