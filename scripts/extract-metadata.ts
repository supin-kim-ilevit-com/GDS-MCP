/**
 * GDS 메타데이터 추출 스크립트
 *
 * 이 스크립트는 디자인 시스템의 진짜 소스(SSOT)로부터 메타데이터를 뽑아
 * data/design-system.json 을 생성하는 책임을 진다.
 * MCP 서버(src/index.ts)는 이 산출물을 "읽기만" 한다.
 *
 * publish 직전 prepublishOnly 훅에서 실행되므로,
 * 배포되는 패키지는 항상 최신 메타데이터를 포함하게 된다.
 *
 * --- 실제 소스 연결 (택1 또는 조합) ---
 * 1) Style Dictionary 토큰 JSON   -> tokens
 * 2) Storybook argTypes (story export 파싱) -> components.props / variants
 * 3) API Extractor .api.md / .api.json -> components.props (타입 정확)
 *
 * 아래는 스캐폴드다. 실제 GDS 레포 경로/포맷에 맞춰 채운다.
 */
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, "../data/design-system.json");

interface DesignSystem {
  version: string;
  components: unknown[];
  tokens: Record<string, Record<string, string>>;
  guidelines: { id: string; title: string; content: string }[];
}

function readPackageVersion(): string {
  const pkg = JSON.parse(
    readFileSync(join(__dirname, "../package.json"), "utf-8")
  );
  return pkg.version ?? "0.0.0";
}

// TODO: Style Dictionary 산출물 경로를 실제 GDS 빌드 결과로 교체
function extractTokens(): DesignSystem["tokens"] {
  // 예: const sd = JSON.parse(readFileSync("../gds/dist/tokens.json", "utf-8"));
  //     return transformToCategoryMap(sd);
  return {};
}

// TODO: Storybook argTypes 또는 API Extractor 결과를 파싱
function extractComponents(): DesignSystem["components"] {
  return [];
}

function main() {
  // 실제 추출이 아직 연결되지 않았다면, 수동 관리 중인 기존 파일을 유지한다.
  // (개발 초기에 샘플 데이터를 덮어쓰지 않도록 하는 안전장치)
  const tokens = extractTokens();
  const components = extractComponents();

  if (
    Object.keys(tokens).length === 0 &&
    components.length === 0 &&
    existsSync(OUT)
  ) {
    console.error(
      "[extract] 추출 소스가 아직 연결되지 않았습니다. 기존 design-system.json을 유지합니다."
    );
    return;
  }

  const ds: DesignSystem = {
    version: readPackageVersion(),
    components,
    tokens,
    guidelines: [],
  };

  writeFileSync(OUT, JSON.stringify(ds, null, 2) + "\n", "utf-8");
  console.error(`[extract] wrote ${OUT}`);
}

main();
