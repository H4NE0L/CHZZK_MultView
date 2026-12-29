# 개발 및 빌드

Node.js 24 권장(최소 22). 저장소 루트에서 실행합니다.

```sh
npm ci
npm run verify       # 타입·빌드·단위·브라우저·백업·미디어·채팅 검사
npm run package
```

Chrome 확장 관리에서 **dist 폴더**를 압축 해제된 확장으로 로드합니다. 소스 폴더는 직접 로드하지 않습니다. 기존 설치를 업데이트할 때는 기존 설치 폴더에 ZIP 내용을 덮어쓰고 다시 로드해야 저장된 설정을 유지할 수 있습니다.

- `config/runtime.json`: 콘텐츠 프레임·멀티뷰·팝업의 스크립트 순서. 홈페이지 실행과 별도 페이지 실행에 같은 목록을 사용합니다.
- `src/viewer/template.ts`: 화면 마크업. 화면 상태와 이벤트는 viewer.js와 기능별 컨트롤러에서 관리합니다.
- `src/shared/runtime/scope.ts`: UI 수명에 속한 이벤트·감시자 해제. 스크린샷 갤러리·메인 화면·주요 채팅 패널에 적용합니다.
- `config/entries.json`: HTML·manifest 밖에서 동적으로 실행하는 스크립트와 Worker 진입점.
- `config/styles.json`: 기능별 CSS 조각을 합치는 순서. 출력 경로와 cascade를 유지합니다.
- `scripts/build.mjs`: Chrome 119 대상으로 진입점과 정적 importScripts 의존성만 배포합니다. ES import는 묶고 HTML·manifest를 생성하며 vendor 파일은 그대로 복사합니다.
- `config/testing.json` / `.test-build/`: 단위 검사에 필요한 모듈 export와 테스트 전용 별칭. dist와 ZIP에는 포함하지 않습니다.
- `scripts/verify.mjs`: 한 번 빌드한 산출물로 전체 검사를 순서대로 실행합니다. 녹화 인코더 검사를 병렬 실행하지 않습니다.
- `scripts/test.mjs`: 소스 대신 실제 dist 산출물을 검사합니다. `CHROMIUM_PATH`로 Chromium 실행 파일을 지정할 수 있습니다.
- `scripts/package.mjs`: dist만 ZIP으로 묶습니다. TS 원문·개발 의존성·소스맵은 포함하지 않습니다.

계획한 1~6단계의 코드 정리를 구현했습니다. 멀티뷰 내부 모듈은 ES import로 연결합니다. 콘텐츠 스크립트·팝업·저장소처럼 독립 실행 경계에서 필요한 기존 전역 API는 유지합니다. 공통 계약·세션·채팅 규칙·레이아웃 등에 TypeScript를 적용했으며 전체 JS 전환은 하지 않았습니다. 저장 키와 기존 기능을 유지하며, 전체 메모리 감소율은 측정하지 않았습니다.

브라우저 자동 검사는 모의 CHZZK 응답으로 수행합니다. 이 클라우드 Chromium은 확장 관리의 개발자 모드가 관리자 정책으로 제어되어 실제 MV3 등록 추가 검사를 완료하지 못했습니다. 로그인·실방송·DNR 적용·다른 확장과의 호환은 사용자 Chrome에서 확인해야 합니다.

## 문서 안내

- [아키텍처 및 구현 규칙](architecture.md): 실행 구조, 수명, 프레임·채팅·즐겨찾기 구현 규칙
- [테스트 및 실환경 검증](testing.md): 자동 검사와 실제 Chrome 확인 절차
- [채팅 부하 점검](chat-performance.md): 채팅 처리량과 장시간 메모리 측정

## 저장소와 배포 파일

GitHub main은 개발 소스입니다. `dist/`, `.test-build/`, `node_modules/`, `artifacts/`, 개인 `.backup` JSON은 Git에서 제외합니다. 설치용 ZIP은 `artifacts/CZ-Control-Room-v<manifest.version>.zip`에 생성하며 소스·검사·계측 자료를 포함하지 않습니다. GitHub Actions는 main에서 검사 후 ZIP artifact를 생성하고 설치 전용 release 브랜치를 갱신합니다. main과 release 두 브랜치를 유지합니다. GitHub Releases API로 Release를 등록하는 방식은 아닙니다. README의 직접 다운로드 링크는 release 브랜치의 설치 ZIP을 가리킵니다. release에는 SOURCE_COMMIT으로 빌드 기준 main 커밋을 기록합니다.

완료된 단계별 계획 문서와 이전 Python 패키징 진입점은 정리했습니다. 이전 문서는 Git 이력에 남아 있습니다. 검사·측정 스크립트, vendor 라이선스, 개인 백업은 유지합니다. 파일 수 감소를 실행 메모리 감소로 해석하지 않습니다.

## 로컬 폴더와 브랜치 정리

기존 프로젝트 경로에서 실행합니다. 기존 확장을 삭제하거나 새 경로에 다시 등록하지 마세요.

```sh
git switch main
git pull --ff-only --prune
npm ci
npm run build
npm run package
npm run clean -- --branches
```

`clean`은 `.test-build`와 artifacts 안의 구버전 CZ-Control-Room ZIP만 삭제합니다. 현재 버전 ZIP·dist·.backup·소스·node_modules와 알 수 없는 파일은 유지합니다. `--branches`는 main에 포함된 로컬 브랜치만 삭제하며 main/release/현재 브랜치를 제외합니다. 원격 브랜치를 삭제하는 명령은 아닙니다. 다음 테스트는 npm test가 필요한 테스트 산출물을 다시 생성합니다.

## 설치 파일 게시

main 반영 전에는 버전 올림/유지와 테스트 브랜치 병합·로컬/원격 정리 여부를 확인합니다. 문서를 현재 동작에 맞추되 README에는 최근 업데이트 목록을 추가하지 않습니다. 설치 ZIP을 별도로 전달할 필요는 없으며 설치 파일은 release 브랜치에서 제공합니다. 오디오 출력 장애와 같이 실환경에서 미해결인 항목은 변경 이력에 해결 완료로 기록하지 않습니다.

검사를 마치고 main에 커밋·push한 뒤 `npm run publish:install`을 실행합니다. 기존 HTTPS Git 인증을 사용하며 API 토큰을 따로 읽지 않습니다. main 커밋의 깨끗한 소스로 재빌드하고 별도 임시 Git index에서 설치 트리를 만들어 release에 게시합니다. 기본 작업 트리·개인 백업은 변경하지 않습니다. 갱신 전 main 기준과 release의 기존 SHA를 확인해 오래된 배포가 덮어쓰지 않도록 합니다. `-- --dry-run`으로 원격 게시 없이 트리를 점검할 수 있습니다.
