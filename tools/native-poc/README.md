# 전투 코어 네이티브 PoC

게임의 TypeScript 함수를 직접 가져와 30Hz에서 방향 이동, 점프, 방어력·보호막·체력, 스킬 쿨다운을 시뮬레이션한다. 각 60틱 동안 기본 점프, 이단 점프, 기본 점프 순으로 실행한다. 공중 점프 허용 횟수, 착지와 재점프, 피해 반올림, 보호막 소진, 쿨다운이 끝나는 틱, 처치 후 공격 차단을 확인한다.

Node에서 별도로 계산한 체크포인트 19개와 초기화 후 재실행 결과를 확인한다. Windows에서는 C 호스트가 scriptc 정적 라이브러리를 직접 호출하고, WASM에서는 Node의 WASI Preview 1 호스트가 같은 함수를 호출한다. 각 대상의 186개 스냅샷을 Node 결과와 허용 오차 없이 비교한다. 보호막이 소진되면 스냅샷의 잔여 보호막 값은 `-1`이다.

## 실행

Windows x64, Node.js 24, scriptc 0.4.17, Zig 0.16.0을 사용한다. 저장소 밖에 빌드 도구를 설치한다. [scriptc 플랫폼 지원](https://scriptc.dev/docs/platforms) · [Zig 다운로드](https://ziglang.org/download/)

```powershell
$toolchain = Join-Path $env:TEMP 'run-and-raid-aot-scriptc-0.4.17'
npm install --prefix $toolchain --no-save --package-lock=false scriptc@0.4.17 @scriptc/runtime-win32-x64-msvc@0.4.17 @scriptc/runtime-wasm32-wasi@0.4.17
$zig = 'C:\path\to\zig.exe'
node tools/native-poc/check.mjs $toolchain $zig
```

Node 기준값만 확인할 때는 `node tools/native-poc/check.mjs --node-only`를 실행한다. 빌드 산출물은 실행 때 출력하는 임시 폴더에 생성된다.

## 범위

`reset / step / read`는 단일 전투 상태를 가진 검증용 인터페이스다. 위치는 조준 방향과 주어진 속도를 사용해 계산하고, 공격 대상은 사거리 안에 고정한다. 전체 매치·리플레이, 가속·충돌, 영웅 로딩, 동시 인스턴스, 브라우저 WASI 어댑터, Unity·Unreal 연동은 별도 검증 대상이다.
