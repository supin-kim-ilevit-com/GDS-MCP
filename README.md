# GDS MCP

Levit 디자인 시스템(GDS) 메타데이터를 AI 코딩 도구(Claude Code, Cursor 등)에 노출하는 MCP 서버입니다.

컴포넌트 스펙·디자인 토큰·가이드라인을 **단일 진실 공급원(SSOT)** 으로 두고, AI 도구가 항상 최신 스펙을 조회하도록 만들어 존재하지 않는 prop을 환각하거나 토큰을 하드코딩하는 문제를 줄이는 것이 목표입니다.

## 제공 도구

| Tool | 설명 |
| --- | --- |
| `search_components` | 컴포넌트를 이름/키워드로 검색 |
| `get_component_spec` | 특정 컴포넌트의 props·variant·예시 반환 |
| `get_design_tokens` | 카테고리별 디자인 토큰 값 반환 |
| `get_guideline` | 접근성·사용 규칙 등 가이드라인 조회 |

## 동작 방식

서버(`src/index.ts`)는 `data/design-system.json`을 **읽기만** 합니다.
그 파일은 `scripts/extract-metadata.ts`가 디자인 시스템의 실제 소스
(Style Dictionary 토큰 / Storybook argTypes / API Extractor)로부터 생성합니다.

```
GDS 수정 → release 발행 → CI에서 extract + build → GitHub Packages publish → 팀원은 npx로 최신 실행
```

`prepublishOnly` 훅이 publish 직전에 `extract`와 `build`를 자동 실행하므로,
배포되는 패키지에는 항상 최신 메타데이터가 포함됩니다.

## 로컬 개발

```bash
npm install
npm run dev      # tsx로 서버 직접 실행
npm run build    # dist/ 생성
```

## 팀원 사용법

private 패키지이므로 `read:packages` 스코프를 가진 personal access token이 필요합니다.
홈 디렉토리 `~/.npmrc`에 추가:

```
@supin-kim-ilevit-com:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<개인 PAT>
```

MCP 클라이언트 설정(예: Claude Code)에 등록:

```json
{
  "mcpServers": {
    "gds": {
      "command": "npx",
      "args": ["-y", "@supin-kim-ilevit-com/gds-mcp"]
    }
  }
}
```

## 메타데이터 소스 연결 (TODO)

`scripts/extract-metadata.ts`의 `extractTokens` / `extractComponents`를
실제 GDS 빌드 산출물 경로에 맞춰 채우면 됩니다. 소스가 연결되기 전까지는
`data/design-system.json`의 샘플 데이터로 동작합니다.
