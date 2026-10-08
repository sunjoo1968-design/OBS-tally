# OBS 종료 크래시 수정
SunjooAn · 1.6.0-obs.3 · 2026-10-08
사용자 Crash 2026-10-08 16-46-03.txt의 crashed thread: pthread_mutex_unlock → proc_handler_call → obs-tally-bridge → free_module → obs_shutdown.
원인: module_unload의 vendor unregister가 cached _ph를 사용하나 obs-websocket의 API는 먼저 파괴될 수 있음. API header ensure_ph는 NULL 여부만 확인하므로 dangling pointer가 유효한 것으로 처리됨.
수정: frontend EXIT에서 stopping atomic gate를 닫고 provider가 살아 있는 시점에 요청을 해제. vendor/_ph 초기화. snapshot 및 snapshotUi는 종료 게이트에서 ready=false로 즉시 반환. module_unload는 provider API를 호출하지 않음. EXIT 후 frontend API callback 제거 호출도 생략.
실증: .build-tools/obs-shutdown-sandbox 복사본, 별도 프로필/장면/임시 포트/임시 인증. portable OBS 32.2.2 및 obs-websocket 5.7.4. actual Vendor GetSnapshot 10ms polling 중 정상 WM_CLOSE 5회(각 30~34회 응답), polling 없이 1회. 모든 종료 exit=0. close helper는 PID의 실행 파일이 해당 sandbox의 obs64.exe인지 검증한 뒤 그 PID의 main window에만 종료 요청.
로그 순서: bridge Shutdown gate closed; request unregistered → obs-websocket module_unload Shutting down → Finished shutting down. 종료 순서 수정이 실제 적용됨을 확인.
기존 native graph 2000회 조회 5276→5276. 허브 전체27suite 273PASS/기존1skip. portable 종료 로그 allocator leak count 1은 브리지 제외 비교실행에서도 1로 같음; 이 값으로 브리지 누수 0을 주장하지 않음.
현장 OBS 프로세스/설정/DLL, 리스너 펌웨어와 vMix/ATEM은 변경하지 않음. 플러그인-only ZIP은 obs.2 허브와 호환.
