# OBS Studio PGM 복제 장면 검증
SunjooAn · 1.6.0-obs.2 · 2026-10-08
원인: private PGM scene duplicate가 공개 장면 이름 판정에서 제외됨. 직접 장면이 PGM이어도 programScenes에 원래 장면이 없어 PVW만 활성화될 수 있음.
개선: 외부 PGM 전환의 scene endpoints만 원래 이름에 매핑. 내부 MIX private view의 이름 충돌은 매핑하지 않음. 실제 버스별 visible snapshot을 분리. 기존 obs.1 bridge 응답도 허브 parser에서 호환.
검증: 실제 obs_scene_duplicate PRIVATE_REFS 장면 이름/카메라 판정, Preview 원본 item 비활성화 후 PGM 복제본 유지, active private MIX view 이름 충돌 제외, 2000회 조회 할당 5276→5276. 전체 27 suite 273 pass/기존1 skip.
현장 간헐 깜빡임 재확인은 필요. 현장 DLL/실행 프로그램을 자동 교체하거나 재시작하지 않음.
