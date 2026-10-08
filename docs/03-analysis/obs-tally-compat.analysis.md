# OBS 탈리 호환 확장 검증
SunjooAn · 1.6.0-obs.1 · 2026-10-08
계획: 기존 ID/배정 및 OBS 모드 보존, 옵션 OFF 기본, native MIX/PGM/PVW 판정, 연결·컬렉션 수명 정리, 제작자/버전 통일, 별도 배포.
구현: OBS 전용 vendor bridge와 opt-in connector, 연동 상태 UI, generated version metadata. 펌웨어/vMix/ATEM 구현 변경 없음.
검증: 전체 27 suite 272 PASS/기존 1 skip. 별도 libobs actual Fade, CUT, Source Switcher, inactive ME, 2000조회 4818→4818 할당. packaged 서버 실 WebSocket/HTTP 기본 및 native protocol, 500이벤트 합치기, 컬렉션교체, 재접속/배정저장/재실행 PASS. frontend/backend/native/.NET 빌드 PASS.
변경 전부터 존재한 3D 모델 작업은 제외. 기존 펌웨어 파일 13개는 배포 복사본과 SHA256 일치. ZIP SHA256 manifest 검증 PASS.
남은 운영 검증: 실제 OBS frontend vendor 등록과 실제 리스너 LED를 함께 확인하는 현장 테스트. 현장 OBS와 수신기를 사용하지 않았으므로 개발판으로 배포 준비하고 자동 설치하지 않음.
설계 차이: 100ms 간격은 요청 완료 기준으로 적용. 실환경 매우 짧은 MIX를 놓칠 수 있음을 안내. 비선형 전환은 active sources 기준 보수적 판정. 저장된 manager 장면을 실제 PGM으로 추정하지 않으며 서로 다른 장면/소스 객체를 같은 물리 카메라로 자동 추정하지 않음. 기존 OR 배정으로 혼용.
