# SJ-Tally 1.11.0 · SunjooAn

GetSnapshot 요청의 targets는 중복을 제거한 {name} 객체 배열로 최대 512개입니다. 응답의 watchId는 현재 연결의 다음 조회부터 재사용하고, expired 응답이나 재연결 또는 배정 변경 시 다시 등록합니다. 집중 모드는 현재 활성 경로의 programViews와 previewViews만 반환합니다. 여러 허브가 연결되면 유효한 대상의 합집합에 대해 변경 신호를 보냅니다.

OBS 33 Windows x64. Native 허브가 GetSnapshot에 watchBus=true를 지정하면 UI 스레드에서 5초간 상태를 감시합니다. 요청이 들어올 때마다 만료 시간이 갱신됩니다. 80ms 타이머에서 busOnly 결과를 비교하고 변경 시 또는 약 1초마다 BusRevision 이벤트로 revision 번호만 보냅니다. 장면 모음 변경과 종료 시 감시를 중지합니다. 허브는 Vendors 구독 후 실제 알림을 받아야 조회 간격을 늘리며, 마지막 신호 후 1.5초가 지나면 100ms 조회로 복귀합니다.

1.11.0 배포 빌드는 OBS 33.0.3 헤더와 obs.dll 및 obs-frontend-api.dll에서 생성한 import library, LLVM-MinGW 20261215 UCRT x64를 사용했습니다. C++17, -O2 -static -shared -s, WIN32_LEAN_AND_MEAN, NOMINMAX, TALLY_VERSION을 지정합니다. CMake 빌드 시 기존처럼 OBS_SOURCE_DIR과 OBS_IMPORT_DIR을 지정합니다.

Controller 출력별 카메라 상태를 직접 조회합니다. controller_direct는 스냅샷 생성 중 직접 조회가 성공했는지 표시합니다.
제작자 SunjooAn. 현재 버전은 ../hub/package.json에서 빌드 시 읽습니다.
obs-websocket vendor `sunjooan-tally`, request `GetSnapshot`, protocol 1.
read-only: sources, transforms, transitions and camera settings are never modified.
Uses only the existing authenticated OBS WebSocket connection. No new network listener.
License: GPL-2.0-or-later. Official obs-websocket API header copyright retained under vendor/.
See ../../docs/OBS_CONTROLLER_COMPAT.md for operation, rollback, tests and limitations.

### 집중 감시 회귀 시험

- tests/focused-bench.cpp는 별도 프로세스에서 libobs로 장면 300개를 만들고 프런트엔드의 장면 목록과 PGM/PVW 선택을 모의합니다. 실제 방송 OBS에 연결하지 않습니다. 기본 OBS 설치 경로의 bin/64bit를 DLL 검색 경로에 추가하고 위 빌드 설정에서 -shared를 빼고 -I로 브리지 폴더를 포함하세요. 테스트에는 assert가 필요합니다.
- 비교 기준은 obs-link-tally-v1.10.0 태그의 bridge.cpp를 임시 빌드 폴더에 old.cpp로 저장하고 해당 폴더를 include 검색 경로에 추가합니다. -DVERSION=110과 -DVERSION=111로 각각 빌드해 같은 임시 폴더에서 실행하세요. 750회씩 5회 처리 시간 및 목록 호출 수가 출력되고 sample*.json이 생성됩니다.
- 허브의 build:backend 실행 후 source/hub에서 node ../obs-tally-bridge/tests/focused-loop.cjs <임시폴더>를 실행합니다. 초기 연결 이후 6초 대기 및 6초간 24회 전환 시험입니다. 브리지 응답을 로컬 MessagePack 웹소켓으로 재생하고 알림 타이밍을 모의합니다. 바이트는 웹소켓 페이로드 기준이며 실제 네트워크 지연과 물리 리스너 지연은 포함하지 않습니다.
