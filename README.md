## SJ-Tally 1.11.1 · SunjooAn

SJ-Manager를 먼저 0.2.14 이상으로 업데이트하세요. OBS 33 Windows x64용 허브와 OBS 브리지를 별도 ZIP으로 제공합니다. 이번 버전의 통합 ZIP은 없습니다.

- 허브 설치 및 업데이트 전에는 허브를 종료하세요. 최초 설치 시 상위 폴더를 선택하면 SJ-Tally\hub가 생성됩니다. 브리지 함께 설치를 선택할 수 있습니다.
- 허브는 기존 설정과 사용자 펌웨어를 유지하며 없는 리스너 파일만 보충합니다. 이미 1.11.1이라면 허브 재설치로 보충할 수 있습니다. 장비에는 기록하지 않습니다.
- 브리지는 OBS를 종료하고 브리지 카드에서 독립 설치·업데이트하세요. 허브 다운로드가 필요 없습니다. 1.11.0과 1.11.1의 통신 방식은 같습니다.
- 기존 Native 설정, 리스너 배정 및 감시 주기를 변경하지 않았습니다. 방송 전 실제 장비를 점검하세요.

[브리지 소스와 라이선스](https://github.com/sunjoo1968-design/OBS-tally/tree/obs-link-tally-v1.11.1/source/obs-tally-bridge)

## SJ-Tally 1.11.0 · SunjooAn

OBS 33 Windows x64. 방송 후 OBS와 허브를 종료하고 SJ-Manager 0.2.10 이상에서 버전 확인 → SJ-Tally Hub 업데이트를 누르세요. 허브와 브리지가 각각 1.11.0인지 확인하세요. 0.2.10으로 신규 설치 시 내장된 1.10.0 설치 후 한 번 더 버전 확인과 업데이트가 필요합니다.

- Native 모드에서 리스너에 배정한 장면과 소스를 브리지에 등록합니다. 배정 변경과 재연결 시 자동 갱신합니다. 중첩 장면, 그룹, 공유 소스를 판별하기 위해 현재 송출·미리보기 경로는 계속 확인합니다.
- 집중 감시 중 전체 장면 정기 조회를 생략합니다. 배정 화면에 필요한 목록은 별도로 가져옵니다. 구형 브리지, 미배정 또는 지원 범위를 벗어난 배정에는 기존 조회 방식을 사용합니다. 기존 Native 선택과 리스너 설정, 펌웨어는 유지합니다.
- OBS 33.0.3 라이브러리의 격리 시험에서 장면 300개, 감시 대상 8개, 상태 확인 750회 기준 전체 장면 목록 호출이 750회에서 0회로 감소했습니다. 브리지 응답을 재생한 6초 웹소켓 모의 시험에서 대기 데이터 6,990→2,160바이트, 전환·표시 변경 24회 시 52,836→19,584바이트를 확인했습니다. 실제 방송 전 탈리와 장면 전환을 확인하세요.
- 복구 시 OBS와 허브를 종료하고 SJ-Backup으로 시작하는 허브 백업 폴더의 두 실행 파일과 SJ-Manager-Backups의 sj-tally 백업에 있는 DLL 및 data/manifest.json을 원래 위치에 각각 복사하세요.

[브리지 소스 및 라이선스](https://github.com/sunjoo1968-design/OBS-tally/tree/obs-link-tally-v1.11.0/source/obs-tally-bridge)

## SJ-Tally 1.10.0 · SunjooAn

SJ-Manager 0.2.10 이상에서 OBS 33과 허브를 종료한 뒤 버전 확인 → SJ-Tally Hub 업데이트를 누르세요. 최초 설치에도 같은 패키지를 사용합니다. 기존 허브 경로와 설정, 펌웨어 및 배정은 유지합니다. 구형 매니저로 허브만 교체했다면 매니저 업데이트 후 브리지 업데이트를 누르세요.

- 기존 Native 사용 시 브리지가 OBS 내부에서 약 80ms마다 상태를 비교하고 변경 번호와 주기적인 연결 확인 신호를 전송합니다. 장면 전환과 소스 표시 변경은 즉시 조회합니다. 구형 브리지 또는 알림 중단 감지 시 100ms 조회로 복귀합니다. Native 사용 설정은 변경하지 않습니다.
- 장면 100개, 60초 모의 시험에서 1.9.2 대비 대기 요청 600→62건, 표시 변경 30회 시 630→92건입니다. 브리지 알림을 포함한 별도 6초 모의 시험에서 대기 데이터 23,777→3,103바이트, 24회 변경 시 31,158→24,619바이트였습니다. 실제 방송 장비 성능은 별도 점검이 필요합니다.
- 복구 시 OBS와 허브를 종료하고 허브의 SJ-Backup 폴더에서 실행 파일 두 개를, SJ-Manager-Backups의 sj-tally 백업에서 DLL과 data/manifest.json을 각 원래 위치에 복사하세요.

[브리지 소스 및 라이선스](https://github.com/sunjoo1968-design/OBS-tally/tree/obs-link-tally-v1.10.0/source/obs-tally-bridge)

## SJ-Tally Hub v1.9.2

- Native 모드의 기본 100ms 조회와 전환 이벤트 즉시 처리를 유지합니다. 전체 구조의 정기 조회는 2초에서 30초로 조정하고 구조 변경과 재연결 시 다시 조회합니다.
- 소스 표시 변경은 저장된 장면 정보에 즉시 반영하고 대상을 확인할 수 없으면 다시 조회합니다. 정상 Native 응답으로 연결을 확인하고 OBS 설정 화면에 통신 통계를 추가했습니다.
- 장면 100개, 60초 모의 시험에서 소스 표시를 30회 바꿨을 때 요청 3,672→630건, 정지 상태에서 612→600건을 확인했습니다. 실제 장비의 지연은 측정하지 않았습니다.

방송 종료 후 OBS와 허브를 종료하고 SJ-Manager에서 버전 확인 후 SJ-Tally Hub를 업데이트하세요. 실행 파일 두 개만 교체하며 설정과 브리지, 펌웨어는 유지합니다. 복구 시 허브를 종료하고 백업한 두 실행 파일을 원래 위치로 복사하세요. 신규 PC는 1.9.1 전체 설치 후 허브를 업데이트하세요. 방송 전 카메라 표시를 확인하세요.

SunjooAn

## SJ-Manager 0.2.7 이상으로 설치

OBS 33과 허브를 종료한 뒤 [SJ-Manager](https://github.com/sunjoo1968-design/sj-manager/releases/latest)에서 SJ-Tally 최초 설치를 누르세요. GitHub 로그인이나 ZIP 선택이 필요 없습니다. 기존 허브가 다른 위치에 있다면 먼저 허브 폴더를 지정하세요.

# SJ-Tally 1.9.1 · SunjooAn · OBS 33 Windows x64

장면 모음 변경 후 3초 동안 조회를 보류합니다. 연결 확인에 GetVersion을 사용합니다. Native 기본 100ms 간격을 유지합니다. 브리지 DLL과 리스너 펌웨어는 1.9.0과 동일합니다.

방송 종료 후 허브를 종료하고 기존 hub 폴더를 백업하세요. 새 hub 파일을 덮어쓰되 wifi-tally.json은 기존 파일을 유지하세요. 1.9.0 사용자는 브리지를 교체할 필요가 없습니다. 실장비에서 방송 전 전환과 카메라 표시를 확인하세요.

> SJ-Tally 1.9.0 · SunjooAn · OBS 33 Windows x64 · 패키지 sj1

카메라 카드에서 연결 여부, 마지막 수신 시각과 채널 배정을 확인하세요. 장치가 다시 보고하면 주소와 점등 상태를 갱신합니다. 테스트 점등은 방송 전 확인용입니다. 지연 측정은 연결된 장치의 로컬망 ICMP 왕복 시간으로, LED가 실제로 켜질 때까지 걸리는 시간과 다릅니다. ICMP 차단 시 측정 불가로 표시됩니다. 펌웨어와 기존 UDP 패킷은 유지합니다.
> 설치 위치는 plugins/sj-tally/sj-tally.dll 입니다. 이전 obs-tally-bridge 폴더와 중복 설치하지 마세요. sj1 ZIP의 Install-SJ33.ps1로 이전합니다. 아래 과거 배포 경로보다 이 안내를 우선합니다.

# SJ-Tally

SunjooAn · v1.9.0 · OBS 33 전용 · Windows x64

프로그램·프리뷰 장면과 실제 표시 경로가 일치하지 않는 응답을 거부하고 기존 OBS 조회로 복귀합니다.

버스 변경 즉시 조회, 장면 목록 분리 및 연결 진단 내보내기를 지원합니다.

브리지와 연결된 뒤 일시적인 오류가 나면 0.5초부터 최대 5초까지 재시도 간격을 늘립니다. 기존 허브 배포판은 1.7.2-obs33.1입니다. 이전 버전의 설치 및 배포 기록은 아래에 보존합니다. 이번 버전은 ZIP 내 설치 안내를 따르세요.

---

> **OBS33.0.0 정식용 1.7.2-obs33.1 / SunjooAn**: [새 설치·보존 안내](docs/OBS33.md), [검증 결과](docs/OBS33-VALIDATION.md). 기존 OBS32 버전은 유지합니다. 아래 이전 배포 표기는 변경 이력입니다.

> **최신 컷 전환 수정판: SunjooAn · 1.7.1-cutfix.1** — [설치 및 변경 안내](docs/OBS-TALLY-CUTFIX-1.7.1.md). 공통 허브와 OBS 32/33 중 해당 브릿지를 함께 교체합니다. 기존 안정판은 유지합니다.

> **OBS 33 RC1 시험판**: [새 설치 및 호환 안내](docs/OBS33.md). 이전 배포는 OBS 32 Legacy로 보존합니다. 제작자 SunjooAn · 1.7.0-obs33.rc1

# Sunjoo OBS Link Tally

제작자 **SunjooAn** · 버전 **1.6.0-obs.6** · Windows x64

OBS·vMix·ATEM 무선 탈리 허브입니다. 개발 소스와 릴리스를 공개합니다. Controller 0.1.2 / Multiview 0.5.4과 OBS 소스 복제 PGM·PVW 연동을 검증했습니다.

## 설치와 실행
1. 기존 wifi-tally.json과 트레이 옵션을 백업하고 방송이 없는 시간에 사용자가 기존 허브·OBS를 종료합니다.
2. 설치 ZIP의 hub 폴더를 새 위치에 풀고 vtally-web-obs.exe를 실행합니다. firmware 폴더는 같은 위치에 유지합니다. 웹 주소는 http://localhost:3000/입니다.
3. ZIP의 obs-plugin/obs-plugins 폴더를 OBS 설치 폴더에 합칩니다. obs-tally-bridge.dll 파일명과 기존 WebSocket vendor는 호환성을 위해 유지합니다. OBS 등록 이름은 Sunjoo OBS Link Tally입니다.
4. OBS WebSocket 연결과 기존 카메라 배정을 설정합니다. 복제 화면을 추적하려면 OBS의 native 실제 경로 옵션을 ON으로 사용합니다. OFF는 기존 장면·부속 소스 방식을 유지합니다.

기존 배정·UDP 규격·vMix/ATEM과 리스너 펌웨어는 변경하지 않았습니다. **이번 허브 업데이트를 위해 리스너 펌웨어를 다시 설치할 필요가 없습니다.** OBS 기본 장면·그룹 및 ME1/ME2 출력을 지원합니다. MIX 기여 중 양쪽 카메라, 종료 후 선택된 카메라만 표시하며 PGM 적색이 PVW 녹색보다 우선합니다.

## 검증 및 개발
[통합 안내](docs/OBS_LINK_SUITE.md) · [이번 검증 결과](docs/04-report/obs-link-tally.md) · [OBS 호환 개발 기록](docs/OBS_CONTROLLER_COMPAT.md)

Jest 27 suite/273 성공/기존 1 skip, 패키징 허브의 기존/native OBS 방식과 재접속·배정 저장, 실제 OBS 종료 6회, 복제 경로 2000 조회 참조 수명 검증을 통과했습니다. firmware/도구 13개 파일이 1.5.12 보관본과 해시가 같습니다. 실제 장치·장시간 방송 운용은 별도 확인이 필요합니다.

source/hub/package.json에서 버전을 관리합니다. scripts/build-obs-compat.ps1로 네이티브 bridge, 허브·트레이를 빌드하고 scripts/package-obs-link.ps1이 최종 ZIP을 생성합니다. 정리한 node_modules·SDK·빌드 도구는 재빌드 시 다시 준비합니다. 예전 1.5.12 빌드·리스너 조사 문서는 이력으로 보존합니다.

## 보관과 라이선스
이전 비 Hybrid 1.5.12는 로컬 archive/pre-obs-link/Tally-1.5.12.zip에 보관했습니다. 지난 GitHub 릴리스와 Git 이력은 유지합니다. 현장 설치본·개인 설정·사용자 3D 작업은 자동 변경하지 않았습니다.

원본 wifi-tally: Copyright (c) 2020 dev at xopn.de, MIT LICENSE 보존. OBS native bridge는 별도 GPL-2.0-or-later이며 설치 ZIP에 해당 소스를 제공합니다. 기존 listener 저작권과 라이선스도 유지합니다.

## 1.9.0 허브를 1.9.1로 업데이트

GitHub CLI를 이용하는 경우 방송과 허브를 종료하세요. PowerShell에서 실제 hub 폴더를 지정합니다. 첫 명령은 버전만 확인합니다. 두 번째 명령은 공개 릴리스의 SHA-256 확인 후 두 실행 파일을 백업하고 교체합니다. 이 버전 전용이며 상시 자동 실행하지 않습니다. 설정과 OBS 플러그인은 건드리지 않습니다.

~~~powershell
.\scripts\Update-Hub191.ps1 -Hub 'D:\SJ-Tally\hub'
.\scripts\Update-Hub191.ps1 -Hub 'D:\SJ-Tally\hub' -Apply
~~~
