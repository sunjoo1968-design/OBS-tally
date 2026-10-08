# OBS 표시 경로 탈리 설계
제작자 SunjooAn · 1.6.0-obs.1
옵션 getNativeTally(), 기본 false. 기존 OBS ID 생성과 liveMode 판정은 유지한다.
보조 플러그인 vendor sunjooan-tally / GetSnapshot, protocol 1. OBS UI 작업으로 일관된 현재 장면 컬렉션과 스튜디오/PGM/PVW를 읽는다. 장면 item visibility를 edge에 적용하고 composite active children을 탐색한다. private Fade의 view 이름은 노출하지 않고 실제 공개 소스/그룹을 추적한다. Fade 끝점은 video time으로 A/B를 필터한다. 모든 조회 참조는 RAII로 해제하고 lock 내 재귀를 피한다.
응답: protocol, version, author, collection, ready, scenes[{name,all:[{name}],visible:[{name}]}], programScenes/previewScenes:[{name}]. all에는 Source Switcher 비선택 입력도 열거한다. 최대 512개 장면, 경로 최대 128 단계, 8192 노드. 초과 시 ready=false로 실패를 명시한다.
Hub는 기능 ON일 때만 순차 요청하며 응답 완료 뒤 100ms 간격. 중첩 요청 금지, 연결 해제/컬렉션 교체/옵션 해제 시 timer와 snapshot 삭제. 미설치/손상 응답은 기존 방식으로 폴백하고 5초 뒤 재시도. 플러그인 오류가 OBS 연결 전체를 끊지 않는다. 기존 캐시를 교체하지 않고 native snapshot이 유효할 때 판정과 채널 목록만 합친다.
보조 기능 표시 상태: 사용 안 함/연결 중/실제 경로 판정/기존 방식 폴백. 기존 펌웨어 전송 programs/previews 규격 그대로 사용한다.
검증: 기존 모든 테스트, native parser 입력제한, 옵션 OFF 요청 없음, native PGM/PVW/mix/종료/폴백/컬렉션 경계, native actual Fade 픽셀 경로/참조, frontend/backend 빌드. 현장 설치와 firmware 변경은 제외한다.
