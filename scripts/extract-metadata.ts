/**
 * GDS 메타데이터 추출 스크립트
 *
 * data/design-system.json 을 생성한다. MCP 서버는 이 산출물을 읽기만 한다.
 * prepublishOnly 훅에서 실행되므로 배포 패키지는 항상 최신 메타데이터를 포함한다.
 *
 * --- 컬러 토큰 소스 연결 (택1) ---
 * A) Figma 변수 export (Tokens Studio 또는 Figma Variables -> JSON)
 * B) Style Dictionary 산출물 (예: gds/dist/tokens.json)
 *
 * 두 경우 모두 "name -> hex" 매핑을 만들어 ColorToken[] 로 변환하면 된다.
 * 아래 transformStyleDictionary 가 B 케이스의 예시 변환이다.
 */
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, "../data/design-system.json");

interface ColorToken {
  name: string;
  value: string;
  description?: string;
}

function readPackageVersion(): string {
  const pkg = JSON.parse(readFileSync(join(__dirname, "../package.json"), "utf-8"));
  return pkg.version ?? "0.0.0";
}

/**
 * Style Dictionary 스타일의 토큰 트리를 ColorToken[] 로 평탄화.
 * 예: { color: { gray: { "10": { value: "#F7F8F9", comment: "..." } } } }
 *  -> [{ name: "gray-10", value: "#F7F8F9", description: "..." }]
 */
function transformStyleDictionary(tree: Record<string, any>): ColorToken[] {
  const out: ColorToken[] = [];
  function walk(node: any, path: string[]) {
    if (node && typeof node === "object" && "value" in node) {
      out.push({
        name: path.join("-"),
        value: String(node.value),
        description: node.comment ?? node.description,
      });
      return;
    }
    if (node && typeof node === "object") {
      for (const [k, v] of Object.entries(node)) walk(v, [...path, k]);
    }
  }
  // color 서브트리만 대상으로 한다.
  if (tree.color) walk(tree.color, []);
  return out;
}

// TODO: 실제 GDS 빌드 산출물 경로로 교체
const TOKENS_SOURCE = join(__dirname, "../../gds/dist/tokens.json");

function extractColorTokens(): ColorToken[] {
  if (!existsSync(TOKENS_SOURCE)) return [];
  const tree = JSON.parse(readFileSync(TOKENS_SOURCE, "utf-8"));
  return transformStyleDictionary(tree);
}

function main() {
  const colors = extractColorTokens();

  // 소스가 아직 연결되지 않았으면 기존(수동 관리) 파일을 유지한다.
  if (colors.length === 0 && existsSync(OUT)) {
    console.error("[extract] 토큰 소스 미연결 -> 기존 design-system.json 유지");
    return;
  }

  const existing = existsSync(OUT)
    ? JSON.parse(readFileSync(OUT, "utf-8"))
    : { components: [], guidelines: [] };

  const ds = {
    version: readPackageVersion(),
    components: existing.components ?? [],
    tokens: { color: colors },
    guidelines: existing.guidelines ?? [],
  };

  writeFileSync(OUT, JSON.stringify(ds, null, 2) + "\n", "utf-8");
  console.error(`[extract] wrote ${colors.length} color tokens -> ${OUT}`);
}

main();
