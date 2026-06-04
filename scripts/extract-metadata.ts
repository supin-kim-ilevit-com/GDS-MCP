/**
 * GDS 메타데이터 추출 스크립트
 *
 * data/design-system.json 을 생성한다. MCP 서버는 이 산출물을 읽기만 한다.
 * prepublishOnly 훅에서 실행되므로 배포 패키지는 항상 최신 메타데이터를 포함한다.
 *
 * --- 컬러 토큰 소스 연결 (택1) ---
 * A) Figma Variables API: FIGMA_TOKEN + FIGMA_FILE_KEY
 * B) Figma Variables API 응답 JSON: FIGMA_VARIABLES_FILE
 * C) Tokens Studio / Style Dictionary JSON: TOKENS_SOURCE
 *
 * 연결된 소스가 없으면 기존 data/design-system.json 을 유지한다.
 */
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, "../data/design-system.json");

interface ColorToken {
  name: string;
  value: string;
  type?: string;
  description?: string;
  collection?: string;
  mode?: string;
  figma?: {
    fileKey?: string;
    variableId?: string;
    variableKey?: string;
  };
}

interface DesignToken {
  name: string;
  value: string | number | boolean | Record<string, unknown>;
  type?: string;
  description?: string;
  collection?: string;
  mode?: string;
  figma?: {
    fileKey?: string;
    variableId?: string;
    variableKey?: string;
  };
}

interface TokenGroups {
  color: ColorToken[];
  spacing: DesignToken[];
  typography: DesignToken[];
  effect: DesignToken[];
  number: DesignToken[];
  string: DesignToken[];
  boolean: DesignToken[];
}

function emptyTokenGroups(): TokenGroups {
  return {
    color: [],
    spacing: [],
    typography: [],
    effect: [],
    number: [],
    string: [],
    boolean: [],
  };
}

function hasAnyTokens(groups: TokenGroups): boolean {
  return Object.values(groups).some((tokens) => tokens.length > 0);
}

function readPackageVersion(): string {
  const pkg = JSON.parse(readFileSync(join(__dirname, "../package.json"), "utf-8"));
  return pkg.version ?? "0.0.0";
}

function normalizeTokenName(input: string): string {
  return input
    .trim()
    .replace(/\s*\/\s*/g, "-")
    .replace(/\s+/g, "-")
    .replace(/_+/g, "-")
    .replace(/-+/g, "-")
    .toLowerCase();
}

function toHexByte(value: number): string {
  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

function figmaColorToHex(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const color = value as { r?: unknown; g?: unknown; b?: unknown; a?: unknown };
  if (
    typeof color.r !== "number" ||
    typeof color.g !== "number" ||
    typeof color.b !== "number"
  ) {
    return undefined;
  }
  const alpha = typeof color.a === "number" ? color.a : 1;
  const rgb = `${toHexByte(color.r)}${toHexByte(color.g)}${toHexByte(color.b)}`;
  return alpha < 1 ? `#${rgb}${toHexByte(alpha)}` : `#${rgb}`;
}

function stringifyTokenValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function isLikelyColorValue(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (/^#?[0-9a-f]{3,8}$/i.test(value.trim()) ||
      /^rgba?\(/i.test(value.trim()) ||
      /^hsla?\(/i.test(value.trim()))
  );
}

function isColorToken(path: string[], token: { $type?: unknown; type?: unknown }, value: unknown): boolean {
  const type = token.$type ?? token.type;
  if (typeof type === "string") return type.toLowerCase() === "color";
  return path.some((part) => ["color", "colors", "colour", "colours"].includes(part.toLowerCase()))
    || isLikelyColorValue(value);
}

function isSpacingToken(name: string, collection: string, scopes: unknown): boolean {
  const haystack = `${name} ${collection} ${Array.isArray(scopes) ? scopes.join(" ") : ""}`.toLowerCase();
  return (
    /\bsp[-_/ ]?\d+/i.test(name) ||
    ["spacing", "space", "gap", "padding", "margin", "radius", "corner"].some((word) =>
      haystack.includes(word)
    )
  );
}

/**
 * Style Dictionary 스타일의 토큰 트리를 ColorToken[] 로 평탄화.
 * 예: { color: { label: { normal: { value: "#30333d", comment: "..." } } } }
 *  -> [{ name: "label-normal", value: "#30333d", description: "..." }]
 */
function transformStyleDictionary(tree: Record<string, unknown>): TokenGroups {
  const out = emptyTokenGroups();
  function walk(node: unknown, path: string[]) {
    if (node && typeof node === "object" && ("value" in node || "$value" in node)) {
      const token = node as {
        value?: unknown;
        $value?: unknown;
        comment?: unknown;
        description?: unknown;
        $description?: unknown;
        type?: unknown;
        $type?: unknown;
      };
      const rawValue = token.value ?? token.$value;
      if (!isColorToken(path, token, rawValue)) return;
      out.color.push({
        name: normalizeTokenName(path.join("-")),
        value: stringifyTokenValue(rawValue),
        type: "COLOR",
        description:
          typeof token.comment === "string"
            ? token.comment
            : typeof token.description === "string"
              ? token.description
              : typeof token.$description === "string"
                ? token.$description
                : undefined,
      });
      return;
    }
    if (node && typeof node === "object") {
      for (const [k, v] of Object.entries(node)) {
        if (k.startsWith("$")) continue;
        walk(v, [...path, k]);
      }
    }
  }
  // color 서브트리만 대상으로 한다. Tokens Studio의 "$type": "color" 평탄 구조도 허용한다.
  if ("color" in tree) walk(tree.color, []);
  else walk(tree, []);
  return out;
}

interface FigmaMode {
  modeId: string;
  name: string;
}

interface FigmaCollection {
  id?: string;
  name: string;
  defaultModeId?: string;
  modes: FigmaMode[];
}

interface FigmaVariable {
  id: string;
  key?: string;
  name: string;
  description?: string;
  variableCollectionId: string;
  resolvedType: string;
  valuesByMode: Record<string, unknown>;
  hiddenFromPublishing?: boolean;
  scopes?: string[];
}

interface FigmaVariablesPayload {
  meta?: {
    variables?: Record<string, FigmaVariable>;
    variableCollections?: Record<string, FigmaCollection>;
  };
}

function transformFigmaVariables(payload: FigmaVariablesPayload, fileKey?: string): TokenGroups {
  const variables = Object.values(payload.meta?.variables ?? {});
  const collections = payload.meta?.variableCollections ?? {};
  const out = emptyTokenGroups();

  for (const variable of variables) {
    if (variable.hiddenFromPublishing) continue;
    const collection = collections[variable.variableCollectionId];
    const modes = collection?.modes ?? [];
    const modeById = new Map(modes.map((mode) => [mode.modeId, mode]));
    const hasMultipleModes = modes.length > 1;
    const baseName = normalizeTokenName(variable.name);

    for (const [modeId, rawValue] of Object.entries(variable.valuesByMode ?? {})) {
      const mode = modeById.get(modeId);
      const isDefaultMode = !collection?.defaultModeId || collection.defaultModeId === modeId;
      const modeName = mode?.name;
      const tokenName =
        hasMultipleModes && !isDefaultMode && modeName
          ? `${baseName}-${normalizeTokenName(modeName)}`
          : baseName;
      const common = {
        name: tokenName,
        type: variable.resolvedType,
        description: variable.description || undefined,
        collection: collection?.name,
        mode: modeName,
        figma: {
          fileKey,
          variableId: variable.id,
          variableKey: variable.key,
        },
      };

      if (variable.resolvedType === "COLOR") {
        const value = figmaColorToHex(rawValue);
        if (!value) continue;
        out.color.push({
          ...common,
          value,
        });
        continue;
      }

      if (variable.resolvedType === "FLOAT") {
        const value = typeof rawValue === "number" ? rawValue : stringifyTokenValue(rawValue);
        const group = isSpacingToken(variable.name, collection?.name ?? "", variable.scopes)
          ? out.spacing
          : out.number;
        group.push({
          ...common,
          value,
        });
        continue;
      }

      if (variable.resolvedType === "STRING") {
        out.string.push({
          ...common,
          value: stringifyTokenValue(rawValue),
        });
        continue;
      }

      if (variable.resolvedType === "BOOLEAN") {
        out.boolean.push({
          ...common,
          value: typeof rawValue === "boolean" ? rawValue : Boolean(rawValue),
        });
      }
    }
  }

  for (const tokens of Object.values(out)) {
    tokens.sort((a, b) => a.name.localeCompare(b.name));
  }

  return out;
}

function compactTokenGroups(groups: TokenGroups): Record<string, DesignToken[] | ColorToken[]> {
  return Object.fromEntries(
    Object.entries(groups).filter(([, tokens]) => tokens.length > 0)
  ) as Record<string, DesignToken[] | ColorToken[]>;
}

async function fetchFigmaVariables(fileKey: string, token: string): Promise<FigmaVariablesPayload> {
  const res = await fetch(`https://api.figma.com/v1/files/${fileKey}/variables/local`, {
    headers: { "X-Figma-Token": token },
  });
  if (!res.ok) {
    throw new Error(`Figma variables request failed: ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as FigmaVariablesPayload;
}

async function extractTokens(): Promise<TokenGroups> {
  const figmaToken = process.env.FIGMA_TOKEN;
  const figmaFileKey = process.env.FIGMA_FILE_KEY;
  if (figmaToken && figmaFileKey) {
    const payload = await fetchFigmaVariables(figmaFileKey, figmaToken);
    return transformFigmaVariables(payload, figmaFileKey);
  }

  const figmaVariablesFile = process.env.FIGMA_VARIABLES_FILE;
  if (figmaVariablesFile && existsSync(figmaVariablesFile)) {
    const payload = JSON.parse(readFileSync(figmaVariablesFile, "utf-8")) as FigmaVariablesPayload;
    return transformFigmaVariables(payload, figmaFileKey);
  }

  const tokensSource = process.env.TOKENS_SOURCE ?? join(__dirname, "../../gds/dist/tokens.json");
  if (!existsSync(tokensSource)) return emptyTokenGroups();
  const tree = JSON.parse(readFileSync(tokensSource, "utf-8")) as Record<string, unknown>;
  return transformStyleDictionary(tree);
}

async function main() {
  const tokens = await extractTokens();

  // 소스가 아직 연결되지 않았으면 기존(수동 관리) 파일을 유지한다.
  if (!hasAnyTokens(tokens) && existsSync(OUT)) {
    console.error("[extract] 토큰 소스 미연결 -> 기존 design-system.json 유지");
    return;
  }

  const existing = existsSync(OUT)
    ? JSON.parse(readFileSync(OUT, "utf-8"))
    : { components: [], guidelines: [] };

  const ds = {
    version: readPackageVersion(),
    components: existing.components ?? [],
    tokens: {
      color: [],
      ...compactTokenGroups(tokens),
    },
    guidelines: existing.guidelines ?? [],
  };

  writeFileSync(OUT, JSON.stringify(ds, null, 2) + "\n", "utf-8");
  console.error(
    `[extract] wrote ${Object.values(tokens).reduce((sum, list) => sum + list.length, 0)} tokens -> ${OUT}`
  );
}

main().catch((err) => {
  console.error("[extract] failed:", err);
  process.exit(1);
});
