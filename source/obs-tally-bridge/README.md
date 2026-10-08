# OBS Tally Bridge
제작자 SunjooAn. 현재 버전은 ../hub/package.json에서 빌드 시 읽습니다.
obs-websocket vendor `sunjooan-tally`, request `GetSnapshot`, protocol 1.
read-only: sources, transforms, transitions and camera settings are never modified.
Uses only the existing authenticated OBS WebSocket connection. No new network listener.
License: GPL-2.0-or-later. Official obs-websocket API header copyright retained under vendor/.
See ../../docs/OBS_CONTROLLER_COMPAT.md for operation, rollback, tests and limitations.
