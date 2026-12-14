# OBS Link Tally 1.8.0-obs.1

Controller 출력별 카메라 상태를 직접 조회합니다. controller_direct는 스냅샷 생성 중 직접 조회가 성공했는지 표시합니다.
제작자 SunjooAn. 현재 버전은 ../hub/package.json에서 빌드 시 읽습니다.
obs-websocket vendor `sunjooan-tally`, request `GetSnapshot`, protocol 1.
read-only: sources, transforms, transitions and camera settings are never modified.
Uses only the existing authenticated OBS WebSocket connection. No new network listener.
License: GPL-2.0-or-later. Official obs-websocket API header copyright retained under vendor/.
See ../../docs/OBS_CONTROLLER_COMPAT.md for operation, rollback, tests and limitations.
