# SJ-Tally 1.10.0 · SunjooAn

OBS 33 Windows x64. Native 허브가 GetSnapshot에 watchBus=true를 지정하면 UI 스레드에서 5초간 상태를 감시합니다. 요청이 들어올 때마다 만료 시간이 갱신됩니다. 80ms 타이머에서 busOnly 결과를 비교하고 변경 시 또는 약 1초마다 BusRevision 이벤트로 revision 번호만 보냅니다. 장면 모음 변경과 종료 시 감시를 중지합니다. 허브는 Vendors 구독 후 실제 알림을 받아야 조회 간격을 늘리며, 마지막 신호 후 1.5초가 지나면 100ms 조회로 복귀합니다.

1.10.0 배포 빌드는 OBS 33.0.3 헤더와 obs.dll 및 obs-frontend-api.dll에서 생성한 import library, LLVM-MinGW 20261215 UCRT x64를 사용했습니다. C++17, -O2 -static -shared -s, WIN32_LEAN_AND_MEAN, NOMINMAX, TALLY_VERSION을 지정합니다. CMake 빌드 시 기존처럼 OBS_SOURCE_DIR과 OBS_IMPORT_DIR을 지정합니다.

Controller 출력별 카메라 상태를 직접 조회합니다. controller_direct는 스냅샷 생성 중 직접 조회가 성공했는지 표시합니다.
제작자 SunjooAn. 현재 버전은 ../hub/package.json에서 빌드 시 읽습니다.
obs-websocket vendor `sunjooan-tally`, request `GetSnapshot`, protocol 1.
read-only: sources, transforms, transitions and camera settings are never modified.
Uses only the existing authenticated OBS WebSocket connection. No new network listener.
License: GPL-2.0-or-later. Official obs-websocket API header copyright retained under vendor/.
See ../../docs/OBS_CONTROLLER_COMPAT.md for operation, rollback, tests and limitations.
