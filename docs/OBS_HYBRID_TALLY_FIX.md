# OBS Tally Bridge 1.6.0-obs.4 / SunjooAn

Camera MIX Hybrid 0.1.0의 ME1에서 OBS 소스 복제를 켰을 때 PGM 적색 탈리가 빠지는 문제를 수정한 **OBS 플러그인 전용 패키지**입니다.

## 변경 내용

Hybrid 복제 출력에 기록된 원본 UUID로 카메라 장면과 하위 소스를 기존 배정 이름에 대응합니다. 켜짐·꺼짐 판단은 복제된 PGM 화면에서 읽으므로 Preview 변경이 PGM 탈리를 바꾸지 않습니다. OBS가 복제 시 재생성하는 scene-item ID도 대응합니다. 원본 UUID가 확인된 장면 안에서만 이름·타입을 사용하며, 이름이 비슷한 내부 MIX view를 임의로 카메라 장면에 대응하지 않습니다.

CUT에서 내부 전환 소스가 이전 카메라를 잠시 열거하더라도 실제 출력 대상만 탈리 경로에 포함합니다. MIX 두 카메라 경로 및 기존 종료 보호 기능을 유지합니다.

## 설치

1. 방송이 없는 시간에 사용자가 OBS를 정상 종료합니다.
2. 압축 안의 `obs-plugins/64bit/obs-tally-bridge.dll`을 기존 OBS의 동일 파일에 덮어씁니다.
3. OBS를 다시 실행합니다. 탈리 설정의 **실제 경로 표시**를 ON으로 유지합니다.
4. ME1에서 소스 복제를 켜고 카메라를 TAKE하여 PGM 적색, 다음 Preview 녹색을 확인합니다.

**허브, 리스너 펌웨어, Camera MIX Hybrid Lua/DLL은 교체할 필요가 없습니다.** 기존 OBS 장면·소스 배정도 유지합니다. 1.6.0-obs.3 허브와 호환되며 기존 리스너, UDP, vMix, ATEM 코드를 변경하지 않았습니다. 설치된 브리지 버전은 OBS 로그의 [OBS Tally Bridge] SunjooAn · 1.6.0-obs.4 표시로 확인할 수 있습니다.

## 검증

- 실제 OBS 32.2.2 / Hybrid 0.1.0의 WebSocket 응답에서 카메라 1 PGM·카메라 2 PVW 및 그 반대 장면·소스 배정 확인.
- Preview 변경 후 복제 PGM 유지, 다음 TAKE의 새 카메라 반영 확인.
- ME2, Source Switcher, CUT/MIX, 중첩 자막, 비활성 ME 및 내부 이름 충돌 회귀 검사 통과.
- 2000회 Hybrid 스냅샷 전후 OBS 할당 수 8414 → 8414.
- 실제 Hybrid OBS 정상 종료 exit=0 및 조회 중 종료 5회·조회 없는 종료 1회 확인.
- 허브 회귀 테스트 27 suites / 273 passes / 기존 1 skip.

현장 OBS/허브를 자동 종료하거나 설치 파일을 교체하지 않았습니다. 물리 리스너의 LED 확인은 설치 후 위 절차로 진행합니다.

## 소스 및 라이선스

제작자 SunjooAn. Native bridge는 GPL-2.0-or-later이며 소스와 LICENSE를 포함합니다. 기존 wifi-tally의 MIT 및 OBS/obs-websocket의 제작자·라이선스 표기를 유지합니다. 버전은 `source/hub/package.json` 한 곳에서 관리합니다. 빌드에는 공식 OBS 32.2.2 SDK 및 Windows x64 import libraries가 필요하며, CMake의 OBS_SOURCE_DIR/OBS_IMPORT_DIR에 각 경로를 지정합니다.

