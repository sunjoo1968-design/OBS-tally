# 2026-12-21 긴급패치 이후 개발 재개

기존 개발 PC가 복구되면 먼저 프로젝트 전체와 미커밋 파일, 설정을 별도 디스크에 백업한다. 고장 전 로컬 변경을 잃지 않도록 기존 폴더에서 reset 또는 덮어쓰기를 하지 않는다. 새 폴더에서 다음 명령으로 시작한다.

~~~powershell
git lfs install
git clone https://github.com/sunjoo1968-design/OBS-tally.git
git clone https://github.com/sunjoo1968-design/source-toggler.git
git clone https://github.com/sunjoo1968-design/sj-update-catalog.git
git -C OBS-tally merge-base --is-ancestor 93a673d HEAD
git -C source-toggler merge-base --is-ancestor 5b46b8b HEAD
git -C sj-update-catalog merge-base --is-ancestor 3acdcb2 HEAD
~~~

세 검사 각각 종료 코드 0이면 패치 이력을 포함한다. 이전 작업은 별도 브랜치에서 비교해 필요한 변경만 통합한다. 비공개 Tally는 GitHub 권한이 필요하다.

Windows x64, Node 22.22.0, .NET SDK 8.0.319를 사용했다. 임시 노트북 PowerShell에서는 아래 한 줄로 현재 창에만 Node와 npm 경로를 추가한다.

~~~powershell
$env:Path="D:\codex-project\node-v22.22.0-win-x64;$env:Path"
~~~

OBS-tally/source/hub에서 npm.cmd ci --legacy-peer-deps 후 npm.cmd run build:backend 및 npm.cmd test -- --watchAll=false --runInBand --silent로 확인한다. 프론트엔드 빌드 시 NODE_OPTIONS에 --openssl-legacy-provider를 사용했다. 네이티브 브리지는 1.9.0의 바이너리를 유지했다. source-toggler/streamdeck에서는 build.ps1과 node collection-test.cjs로 확인한다.

방송 외 시간에 현장 설정을 백업하고 장면 모음 소형→대형→소형 반복, 전환 중 연결 단절, PGM/PVW와 실물 카메라 CUT/MIX, Stream Deck 표시 복구를 확인한다. 실패 시 방송 투입을 보류하고 허브 백업과 Stream Deck 2.2.1로 복구한다.
