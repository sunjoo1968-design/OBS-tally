# wifi-tally OBS 호환 개발판

제작자 **SunjooAn** · 버전 **1.6.0-obs.1** · 2026-10-08

## 권장 구성

기존 현장 안정판 1.5.12를 보관하고 별도 폴더에서 이 개발판을 검증합니다. 리스너에 기존 펌웨어를 그대로 사용하고, vMix/ATEM 연결 방식도 그대로 사용합니다. 새로운 기능은 OBS 연결부의 선택 옵션입니다. 기존 채널 ID와 배정, UDP/웹 탈리 상태 규격은 유지합니다.

OBS Tally Bridge는 OBS의 실제 표시 경로를 읽습니다. 장면·그룹·Source Switcher 및 private Fade 내부까지 탐색하므로 특정 카메라 이름이나 Lua 컨트롤러 버전에 의존하지 않습니다. 기존 소스 토글러와 새 Camera MIX Controller를 혼용할 수 있습니다. 별도 탈리 신호 장면이나 투명 카메라 복제는 만들지 않습니다.

## 설치와 사용

1. ZIP을 새로운 폴더에 풉니다. 기존 현장 안정판 폴더에 덮어쓰지 않습니다.
2. 방송이 없는 시간에 OBS를 사용자가 종료한 뒤, `obs-plugin/obs-plugins/64bit/obs-tally-bridge.dll`을 OBS 설치 폴더의 `obs-plugins/64bit`에 복사합니다. OBS 재실행이 필요합니다. 배포 프로그램은 설치나 OBS 재시작을 자동 수행하지 않습니다.
3. 기존 허브를 종료한 뒤 개발판 `hub/vtally-web-obs.exe`를 실행합니다. 두 허브는 기본 포트 3000을 함께 사용하므로 동시에 실행하지 않습니다. 트레이에도 제작자와 버전이 표시됩니다.
4. 기존 배정을 이행하려면 **기존 `wifi-tally.json`의 복사본**을 개발판 `hub` 폴더에 넣습니다. 원본 파일은 보관합니다. 로그인/OBS 접속 정보는 공개 ZIP에 들어 있지 않습니다.
5. Configuration → OBS 설정에서 **실제 표시 경로 판정 (Camera MIX / Source Switcher)**을 체크하고 저장합니다. 기본값은 OFF입니다.
6. 연동 상태가 **실제 표시 경로 판정 중**인지 확인합니다. `보조 플러그인 미연결 / 기존 방식 사용 중`이면 DLL 위치, OBS 재실행, WebSocket 접속을 확인합니다. 브리지는 기존 인증된 obs-websocket 5.x 연결을 사용하며 새 포트를 열지 않습니다.
7. 기존 장면·부속 소스 배정은 유지합니다. ME2에서 같은 카메라를 원본 소스로 직접 사용한다면 해당 카메라 탈리에 **실제 PGM 장면 또는 ME2 출력 아래의 원본 카메라 소스 항목**을 추가하고 기존의 OR(어느 하나) 배정 기능을 사용합니다. 이렇게 하면 기존 카메라 장면과 새 하단 배치를 함께 지원합니다. 방송 경로에 없는 입력 관리 장면 자체를 PGM 대상으로 배정하지 않습니다.

ME1의 기존 장면과 ME2의 원본 소스는 서로 다른 OBS 객체일 수 있습니다. 이름이 비슷하다는 이유로 같은 물리 카메라라고 자동 추정하지 않습니다. 기존 다중 채널 배정을 사용하면 장면 이름이 다른 환경에서도 혼용할 수 있습니다.

## 판정과 복귀

- CUT은 현재 표시 카메라만 ON으로 판정합니다.
- Fade MIX 중 두 카메라가 영상에 기여하면 모두 ON이며 완료 후 이전 카메라를 제외합니다.
- 하위 ME가 선택되어 있어도 실제 PGM 경로에 포함되지 않으면 PGM ON으로 판정하지 않습니다.
- Preview와 기존 always/stream/record/streamOrRecord 규칙을 유지합니다.
- 브리지가 없거나 응답이 유효하지 않으면 기존 방식으로 돌아가고 5초 간격으로 브리지를 재시도합니다. 이 폴백 상태에서는 private MIX를 정확히 해석하는 기능은 제공되지 않습니다.
- 복귀는 새 옵션을 끄거나 개발판을 종료하고 기존 1.5.12 허브를 실행합니다. 펌웨어 재설치는 필요하지 않습니다.

판정은 픽셀 가림 분석이 아니라 OBS 표시 경로 기준입니다. 기본 갱신은 요청 완료 후 100ms 간격이며, 매우 짧은 MIX는 중간 상태가 샘플링되지 않을 수 있습니다. Fade의 끝점은 영상 시간을 기준으로 해석하며, 다른 종류의 전환은 플러그인이 보고하는 활성 자식을 보수적으로 사용합니다.

## 검증 결과와 범위

- 전체 허브 회귀: 27개 suite, 272개 통과, 기존 1개 제외.
- 실제 별도 libobs/D3D11: private Fade의 25/50/75%, CUT, 중첩 자막, 비방송 ME 제외, Source Switcher 판정 확인.
- native 경로 조회 2,000회 전후 OBS 할당 수: 4,818 → 4,818.
- Windows 실행 파일의 실제 WebSocket/HTTP 통신 시험: 기존 및 vendor 확장 모드, MIX 완료, 500회 이벤트 합치기, 장면 모음 교체, 재접속, 배정 저장·재실행 확인. OBS 서버는 별도 시험용 서버이며 현장 OBS와 수신기는 사용하지 않았습니다.
- 백엔드, 프런트엔드, native DLL, 트레이 실행 파일 빌드 완료.

현장 OBS의 vendor 등록부터 실제 리스너 LED까지 이어지는 최종 시험은 방송이 없는 시간에 필요합니다. 현재 배포는 이 확인을 위한 **개발판**입니다. 기존 펌웨어와 안정판 실행 파일은 변경하지 않았습니다.

## 빌드

Node/npm, .NET 8, MSVC 2022 BuildTools, CMake 3.28 이상, Windows x64 / OBS 32.2.2가 필요합니다.
`scripts/build-obs-compat.ps1`로 빌드합니다. package.json에서 버전을 읽어 UI와 트레이, DLL에 반영합니다.
`npm run build:backend`, `npm run build:frontend`는 생성 버전 메타데이터를 먼저 갱신합니다.

`python source/obs-tally-bridge/tests/native-tally.py`는 설치된 OBS DLL을 읽어 별도 프로세스에서 실행합니다.
`node source/hub/scripts/verify-native-runtime.cjs 실행파일경로 런타임폴더`는 임시 설정과 포트로 검증합니다.

원래 wifi-tally의 MIT 라이선스와 외부 구성요소 표기를 보존합니다. 보조 native 플러그인은 OBS/obs-websocket API를 사용하며 GPL v2 또는 이후 버전으로 배포합니다. 해당 라이선스는 `source/obs-tally-bridge/LICENSE`와 vendor 헤더에 기록합니다.
