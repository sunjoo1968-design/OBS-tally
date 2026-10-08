# ME1 소스 복제 탈리 수정 — PDCA 결과

제작자 SunjooAn · 1.6.0-obs.4 · 2026-10-08

## Plan

ME1에서 Camera MIX Hybrid의 소스 복제를 켜면 Preview 녹색만 인식되고 PGM 적색이 빠지는 문제를 OBS 브리지에서 수정합니다. 현장 안정판, 허브 배정, 리스너 펌웨어, UDP, vMix, ATEM을 유지합니다. 설치는 방송 외 시간에 사용자가 수행합니다.

## Do

Hybrid의 camera_mix_hybrid_original_uuid를 통해 복제된 카메라 장면/view의 원본을 확인합니다. 원본 장면 내부의 scene-item ID와 이름·타입으로 하위 소스의 기존 배정 이름을 대응합니다. OBS가 복제 시 ID를 다시 생성하면 같은 원본 장면 내부에서 유일한 이름·타입으로 대응합니다. 표시 여부는 복제 PGM의 children/visibility를 따릅니다.

일반 private MIX view는 이름이 같다는 이유만으로 public 카메라 장면에 대응하지 않습니다. CUT은 실제 active target만 포함해 전환 후 이전 카메라가 Preview 경로에 남는 것을 막습니다. 기존 Fade 양쪽 경로 및 종료 게이트를 유지합니다.

## Check

- MSVC x64 Release 빌드 통과.
- 실제 OBS 32.2.2 / Hybrid 0.1.0 vendor 응답: PGM 카메라 1·PVW 카메라 2 및 반대 조합의 장면/소스 이름과 각 busViews 확인.
- full PRIVATE_COPY에서 PGM 유지, Preview 변경 독립, 다음 TAKE 반영 확인.
- native ME2, CUT/MIX, Source Switcher, 중첩 자막, 비활성 ME, 이름 충돌 검증 통과.
- 2000회 Hybrid 스냅샷 전후 OBS 할당 수 8414 → 8414.
- 실제 Hybrid 테스트 OBS 정상 종료 exit=0 및 별도 OBS 조회 중 종료 5회/조회 없는 종료 1회 모두 exit=0.
- 허브 테스트 27 suites / 273 passes / 기존 1 skip.

## Act 및 배포

OBS 플러그인만 교체하는 obs-tally-bridge-1.6.0-obs.4-hybrid-fix.zip을 제공합니다. 기존 obs.3 허브와 호환되므로 허브·리스너·Hybrid 교체가 필요하지 않습니다. 기존 릴리스는 삭제하지 않습니다. 현장 OBS/허브 및 물리 LED는 자동 조작하지 않았습니다. 설치 후 ME1 TAKE의 적색과 Preview 녹색을 직접 확인합니다.
