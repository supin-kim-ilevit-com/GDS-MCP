#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

interface ColorToken {
  name: string;
  value: string; // hex, e.g. "#3B82F6"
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
    styleId?: string;
    styleKey?: string;
  };
}

interface PropSpec {
  name: string;
  type: string;
  required: boolean;
  description?: string;
}

interface CodePattern {
  name: string;
  description: string;
  example: string;
}

interface ScreenGuide {
  nodeId: string;
  title: string;
  observations?: string[];
  guidance?: string[];
}

interface CodeUsage {
  status?: string;
  usageType?: string;
  implementationStatus?: string;
  recommendedUsage?: string;
  componentName?: string;
  importPath?: string;
  prerequisites?: string[];
  api?: string[];
  figmaContract?: string[];
  currentCode?: string[];
  gaps?: string[];
  recommendedGdsWork?: string[];
  migrationNotes?: string[];
  whenToUse?: string[];
  avoid?: string[];
  notes?: string[];
  screenGuides?: ScreenGuide[];
  sourceRefs?: string[];
  flatPattern?: CodePattern;
  compoundPattern?: CodePattern;
}

interface ComponentSpec {
  name: string;
  description: string;
  aliases?: string[];
  props: PropSpec[];
  variants?: string[];
  examples?: string[];
  usage?: string; // 사용 규칙
  codeUsage?: CodeUsage;
}

interface Guideline {
  id: string;
  title: string;
  content: string;
}

interface DesignSystem {
  version: string;
  components: ComponentSpec[];
  tokens: {
    color: ColorToken[];
    spacing?: DesignToken[];
    typography?: DesignToken[];
    effect?: DesignToken[];
    number?: DesignToken[];
    string?: DesignToken[];
    boolean?: DesignToken[];
    [category: string]: DesignToken[] | ColorToken[] | undefined;
  };
  guidelines: Guideline[];
}

function loadDesignSystem(): DesignSystem {
  const path = join(__dirname, "../data/design-system.json");
  try {
    return JSON.parse(readFileSync(path, "utf-8")) as DesignSystem;
  } catch (err) {
    // stdout은 JSON-RPC 채널이므로 로그는 반드시 stderr로 보낸다.
    console.error(`[gds-mcp] failed to load metadata at ${path}:`, err);
    process.exit(1);
  }
}

const ds = loadDesignSystem();

function includesIgnoreCase(value: string | undefined, query: string): boolean {
  return value?.toLowerCase().includes(query.toLowerCase()) ?? false;
}

function formatColorToken(t: ColorToken): string {
  const meta = [t.collection, t.mode].filter(Boolean).join(" / ");
  return `- ${t.name}: ${t.value}${meta ? ` (${meta})` : ""}${
    t.description ? ` — ${t.description}` : ""
  }`;
}

function formatToken(category: string, t: DesignToken | ColorToken): string {
  const meta = [t.collection, t.mode].filter(Boolean).join(" / ");
  return `- ${category}/${t.name}: ${String(t.value)}${meta ? ` (${meta})` : ""}${
    t.description ? ` — ${t.description}` : ""
  }`;
}

function formatComponentSummary(c: ComponentSpec): string {
  const aliases = c.aliases?.length ? ` (aliases: ${c.aliases.join(", ")})` : "";
  return `- ${c.name}${aliases}: ${c.description}${
    c.variants?.length ? ` (variants: ${c.variants.join(", ")})` : ""
  }`;
}

function formatCodePattern(title: string, pattern: CodePattern): string {
  return [
    `### ${title}: ${pattern.name}`,
    pattern.description,
    "```tsx",
    pattern.example.trim(),
    "```",
  ].join("\n");
}

function formatCodeUsage(c: ComponentSpec): string {
  if (!c.codeUsage) return "이 컴포넌트에는 아직 코드 사용 가이드가 없습니다.";
  const codeParts: string[] = [];
  if (c.codeUsage.status) codeParts.push(`상태: ${c.codeUsage.status}`);
  if (c.codeUsage.usageType) codeParts.push(`사용 유형: ${c.codeUsage.usageType}`);
  if (c.codeUsage.implementationStatus) {
    codeParts.push(`구현 상태: ${c.codeUsage.implementationStatus}`);
  }
  if (c.codeUsage.recommendedUsage) {
    codeParts.push(`권장 사용: ${c.codeUsage.recommendedUsage}`);
  }
  if (c.codeUsage.importPath) codeParts.push(`import: ${c.codeUsage.importPath}`);
  if (c.codeUsage.componentName) codeParts.push(`component: ${c.codeUsage.componentName}`);
  if (c.codeUsage.prerequisites?.length) {
    codeParts.push(
      `전제 조건:\n${c.codeUsage.prerequisites.map((item) => `- ${item}`).join("\n")}`
    );
  }
  if (c.codeUsage.api?.length) {
    codeParts.push(`주요 API:\n${c.codeUsage.api.map((item) => `- ${item}`).join("\n")}`);
  }
  if (c.codeUsage.figmaContract?.length) {
    codeParts.push(
      `Figma 계약:\n${c.codeUsage.figmaContract.map((item) => `- ${item}`).join("\n")}`
    );
  }
  if (c.codeUsage.currentCode?.length) {
    codeParts.push(
      `현재 코드:\n${c.codeUsage.currentCode.map((item) => `- ${item}`).join("\n")}`
    );
  }
  if (c.codeUsage.gaps?.length) {
    codeParts.push(`구현 gap:\n${c.codeUsage.gaps.map((item) => `- ${item}`).join("\n")}`);
  }
  if (c.codeUsage.recommendedGdsWork?.length) {
    codeParts.push(
      `권장 GDS 보강 작업:\n${c.codeUsage.recommendedGdsWork
        .map((item) => `- ${item}`)
        .join("\n")}`
    );
  }
  if (c.codeUsage.migrationNotes?.length) {
    codeParts.push(
      `마이그레이션 notes:\n${c.codeUsage.migrationNotes.map((item) => `- ${item}`).join("\n")}`
    );
  }
  if (c.codeUsage.whenToUse?.length) {
    codeParts.push(
      `언제 사용할지:\n${c.codeUsage.whenToUse.map((item) => `- ${item}`).join("\n")}`
    );
  }
  if (c.codeUsage.avoid?.length) {
    codeParts.push(`피해야 할 사용:\n${c.codeUsage.avoid.map((item) => `- ${item}`).join("\n")}`);
  }
  if (c.codeUsage.notes?.length) {
    codeParts.push(`notes:\n${c.codeUsage.notes.map((note) => `- ${note}`).join("\n")}`);
  }
  if (c.codeUsage.screenGuides?.length) {
    codeParts.push(
      `화면별 가이드:\n${c.codeUsage.screenGuides
        .map((guide) => {
          const sections = [`- ${guide.title} (${guide.nodeId})`];
          if (guide.observations?.length) {
            sections.push(`  - 확인된 화면: ${guide.observations.join(" / ")}`);
          }
          if (guide.guidance?.length) {
            sections.push(`  - 사용 가이드: ${guide.guidance.join(" / ")}`);
          }
          return sections.join("\n");
        })
        .join("\n")}`
    );
  }
  if (c.codeUsage.sourceRefs?.length) {
    codeParts.push(
      `소스 근거:\n${c.codeUsage.sourceRefs.map((item) => `- ${item}`).join("\n")}`
    );
  }
  if (c.codeUsage.flatPattern) {
    codeParts.push(formatCodePattern("Flat Pattern", c.codeUsage.flatPattern));
  }
  if (c.codeUsage.compoundPattern) {
    codeParts.push(formatCodePattern("Compound Pattern", c.codeUsage.compoundPattern));
  }
  return codeParts.join("\n\n");
}

function allTokens(): Array<{ category: string; token: DesignToken | ColorToken }> {
  return Object.entries(ds.tokens).flatMap(([category, tokens]) =>
    (tokens ?? []).map((token) => ({ category, token }))
  );
}

/**
 * hex 표기를 비교 가능한 형태로 정규화한다.
 *  - 앞의 # 제거, 소문자화
 *  - 3자리 단축형(#abc)을 6자리로 확장
 *  - 8자리(alpha 포함)는 그대로 두되 소문자화
 * 입력값과 저장값 양쪽에 같은 함수를 적용해 비교하면
 * "#FFF" 와 "#ffffff" 같은 표기 차이를 흡수할 수 있다.
 */
function normalizeHex(input: string): string {
  let h = input.trim().toLowerCase().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/.test(h)) {
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  }
  return h;
}

function findComponent(name: string): ComponentSpec | undefined {
  const target = name.toLowerCase();
  return ds.components.find(
    (x) =>
      x.name.toLowerCase() === target ||
      x.aliases?.some((alias) => alias.toLowerCase() === target)
  );
}

const server = new McpServer({
  name: "levit-gds",
  version: ds.version,
});

// 1) "우리 GDS에 컬러 토큰 어떤 게 있어?" -> 전체 목록
server.registerTool(
  "list_tokens",
  {
    description:
      "Levit 디자인 시스템의 토큰을 카테고리별로 조회합니다. color, spacing, typography, effect 등 전체 토큰을 탐색할 때 사용하세요.",
    inputSchema: {
      category: z
        .string()
        .optional()
        .describe("토큰 카테고리 (예: color, spacing, typography, effect). 생략하면 전체."),
      filter: z.string().optional().describe("토큰 이름, 값, 설명, collection, mode 키워드 필터."),
    },
  },
  async ({ category, filter }) => {
    const entries = allTokens().filter((entry) => {
      if (category && entry.category.toLowerCase() !== category.toLowerCase()) return false;
      if (!filter) return true;
      const token = entry.token;
      return (
        includesIgnoreCase(token.name, filter) ||
        includesIgnoreCase(String(token.value), filter) ||
        includesIgnoreCase(token.description, filter) ||
        includesIgnoreCase(token.collection, filter) ||
        includesIgnoreCase(token.mode, filter)
      );
    });
    if (entries.length === 0) {
      return {
        content: [{ type: "text", text: "일치하는 토큰이 없습니다." }],
      };
    }
    return {
      content: [
        {
          type: "text",
          text: entries.map(({ category, token }) => formatToken(category, token)).join("\n"),
        },
      ],
    };
  }
);

server.registerTool(
  "get_token",
  {
    description:
      "카테고리와 토큰 이름으로 디자인 토큰의 정확한 값과 메타데이터를 조회합니다.",
    inputSchema: {
      name: z.string().describe("토큰 이름 (예: Cool Gray/50, SP-04)"),
      category: z.string().optional().describe("토큰 카테고리. 생략하면 전체 카테고리에서 검색."),
    },
  },
  async ({ name, category }) => {
    const matches = allTokens().filter(
      (entry) =>
        (!category || entry.category.toLowerCase() === category.toLowerCase()) &&
        entry.token.name.toLowerCase() === name.toLowerCase()
    );
    if (matches.length === 0) {
      return {
        content: [{ type: "text", text: `"${name}" 토큰을 찾을 수 없습니다.` }],
        isError: true,
      };
    }
    return { content: [{ type: "text", text: JSON.stringify(matches, null, 2) }] };
  }
);

server.registerTool(
  "list_color_tokens",
  {
    description:
      "Levit 디자인 시스템의 모든 컬러 토큰을 이름·값·설명과 함께 목록으로 반환합니다. 어떤 색상이 정의되어 있는지 전체를 파악할 때 사용하세요.",
    inputSchema: {
      filter: z
        .string()
        .optional()
        .describe("이름 키워드로 필터링 (예: 'gray'). 생략하면 전체 반환."),
    },
  },
  async ({ filter }) => {
    const f = filter?.toLowerCase();
    const list = f
      ? ds.tokens.color.filter((t) => t.name.toLowerCase().includes(f))
      : ds.tokens.color;
    if (list.length === 0) {
      return {
        content: [{ type: "text", text: `"${filter}"와 일치하는 컬러 토큰이 없습니다.` }],
      };
    }
    const text = list.map(formatColorToken).join("\n");
    return { content: [{ type: "text", text }] };
  }
);

// 2) "Cool Gray/50 값이 뭐야?" -> 이름으로 단건 조회
server.registerTool(
  "get_color_token",
  {
    description: "컬러 토큰 이름으로 정확한 값과 설명을 조회합니다 (예: Cool Gray/50).",
    inputSchema: { name: z.string().describe("토큰 이름 (예: Cool Gray/50, Label/Normal)") },
  },
  async ({ name }) => {
    const matches = ds.tokens.color.filter(
      (x) => x.name.toLowerCase() === name.toLowerCase()
    );
    if (matches.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: `"${name}" 토큰을 찾을 수 없습니다. list_color_tokens로 전체 목록을 확인하세요.`,
          },
        ],
        isError: true,
      };
    }
    return { content: [{ type: "text", text: JSON.stringify(matches, null, 2) }] };
  }
);

// 3) "이 #30333d 무슨 토큰이야?" -> 값으로 역검색
server.registerTool(
  "find_token_by_value",
  {
    description:
      "hex 색상 값으로 어떤 컬러 토큰인지 역검색합니다. 디자인 시안이나 코드에서 발견한 hex가 어떤 토큰에 해당하는지 확인할 때 사용하세요. #FFF / #FFFFFF / 대소문자 차이를 자동으로 흡수합니다.",
    inputSchema: {
      hex: z.string().describe("찾을 hex 값 (예: #30333d 또는 30333d)"),
    },
  },
  async ({ hex }) => {
    const target = normalizeHex(hex);
    const matches = ds.tokens.color.filter(
      (t) => normalizeHex(t.value) === target
    );
    if (matches.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: `#${target} 와 일치하는 컬러 토큰이 없습니다. 토큰화되지 않은 값일 수 있습니다 (하드코딩 의심). 가장 가까운 토큰을 쓰도록 검토하세요.`,
          },
        ],
      };
    }
    const text = matches
      .map(
        (t) =>
          `${t.name} (${t.value})${t.description ? `\n  ${t.description}` : ""}`
      )
      .join("\n");
    return {
      content: [
        {
          type: "text",
          text:
            matches.length > 1
              ? `해당 값에 매핑된 토큰이 여러 개입니다:\n${text}`
              : text,
        },
      ],
    };
  }
);

// 4) 컴포넌트 사용 규칙 검색
server.registerTool(
  "list_components",
  {
    description:
      "Levit 디자인 시스템에 정의된 컴포넌트 목록을 반환합니다. 특정 컴포넌트 이름을 모를 때 먼저 사용하세요.",
    inputSchema: {
      filter: z
        .string()
        .optional()
        .describe("컴포넌트 이름이나 설명 키워드로 필터링합니다."),
    },
  },
  async ({ filter }) => {
    const list = filter
      ? ds.components.filter(
          (c) =>
            includesIgnoreCase(c.name, filter) ||
            c.aliases?.some((alias) => includesIgnoreCase(alias, filter)) ||
            includesIgnoreCase(c.description, filter)
        )
      : ds.components;
    if (list.length === 0) {
      return {
        content: [{ type: "text", text: `"${filter}"와 일치하는 컴포넌트가 없습니다.` }],
      };
    }
    return { content: [{ type: "text", text: list.map(formatComponentSummary).join("\n") }] };
  }
);

server.registerTool(
  "get_component_usage",
  {
    description:
      "특정 컴포넌트의 사용 규칙(usage)과 스펙을 반환합니다. 컴포넌트를 언제·어떻게 써야 하는지 확인할 때 사용하세요.",
    inputSchema: { name: z.string().describe("Figma에서 확인된 컴포넌트 이름") },
  },
  async ({ name }) => {
    const c = findComponent(name);
    if (!c) {
      return {
        content: [{ type: "text", text: `"${name}" 컴포넌트를 찾을 수 없습니다.` }],
        isError: true,
      };
    }
    const parts: string[] = [`# ${c.name}\n${c.description}`];
    if (c.usage) parts.push(`\n## 사용 규칙\n${c.usage}`);
    if (c.variants?.length) parts.push(`\n## variants\n${c.variants.join(", ")}`);
    if (c.props.length) {
      parts.push(
        `\n## props\n` +
          c.props
            .map(
              (p) =>
                `- ${p.name}${p.required ? " (필수)" : ""}: ${p.type}${
                  p.description ? ` — ${p.description}` : ""
                }`
            )
            .join("\n")
      );
    }
    if (c.codeUsage) parts.push(`\n## 코드 사용\n${formatCodeUsage(c)}`);
    if (c.examples?.length) parts.push(`\n## 예시\n${c.examples.join("\n")}`);
    return { content: [{ type: "text", text: parts.join("\n") }] };
  }
);

server.registerTool(
  "get_component_code_usage",
  {
    description:
      "특정 컴포넌트의 실제 코드 사용법만 반환합니다. import, props 기반 flat pattern, 조립형 compound pattern 예시가 필요할 때 사용하세요.",
    inputSchema: { name: z.string().describe("Figma에서 확인된 컴포넌트 이름") },
  },
  async ({ name }) => {
    const c = findComponent(name);
    if (!c) {
      return {
        content: [{ type: "text", text: `"${name}" 컴포넌트를 찾을 수 없습니다.` }],
        isError: true,
      };
    }
    return {
      content: [{ type: "text", text: `# ${c.name} 코드 사용\n${formatCodeUsage(c)}` }],
    };
  }
);

server.registerTool(
  "list_guidelines",
  {
    description:
      "Levit 디자인 시스템 가이드라인 목록을 반환합니다. 접근성, 컬러 사용, 컴포넌트 원칙 같은 문서를 찾을 때 사용하세요.",
    inputSchema: {
      filter: z.string().optional().describe("가이드라인 제목이나 본문 키워드로 필터링합니다."),
    },
  },
  async ({ filter }) => {
    const list = filter
      ? ds.guidelines.filter(
          (g) =>
            includesIgnoreCase(g.id, filter) ||
            includesIgnoreCase(g.title, filter) ||
            includesIgnoreCase(g.content, filter)
        )
      : ds.guidelines;
    if (list.length === 0) {
      return {
        content: [{ type: "text", text: `"${filter}"와 일치하는 가이드라인이 없습니다.` }],
      };
    }
    const text = list.map((g) => `- ${g.id}: ${g.title}`).join("\n");
    return { content: [{ type: "text", text }] };
  }
);

server.registerTool(
  "get_guideline",
  {
    description: "가이드라인 ID로 상세 내용을 조회합니다.",
    inputSchema: { id: z.string().describe("가이드라인 ID (예: a11y-color-contrast)") },
  },
  async ({ id }) => {
    const g = ds.guidelines.find((x) => x.id.toLowerCase() === id.toLowerCase());
    if (!g) {
      return {
        content: [{ type: "text", text: `"${id}" 가이드라인을 찾을 수 없습니다.` }],
        isError: true,
      };
    }
    return { content: [{ type: "text", text: `# ${g.title}\n${g.content}` }] };
  }
);

server.registerTool(
  "search_design_system",
  {
    description:
      "컬러 토큰, 컴포넌트, 가이드라인을 한 번에 키워드 검색합니다. 어떤 도구를 써야 할지 모를 때 먼저 사용하세요.",
    inputSchema: {
      query: z.string().describe("검색어 (예: Cool Gray, SP-04, Label, #30333d)"),
      limit: z.number().int().positive().max(50).optional().describe("섹션별 최대 결과 수. 기본값 10."),
    },
  },
  async ({ query, limit = 10 }) => {
    const q = query.trim();
    const normalized = normalizeHex(q);
    const tokenEntries = allTokens()
      .filter(
        ({ token }) =>
          includesIgnoreCase(token.name, q) ||
          includesIgnoreCase(String(token.value), q) ||
          includesIgnoreCase(token.description, q) ||
          includesIgnoreCase(token.collection, q) ||
          includesIgnoreCase(token.mode, q) ||
          (typeof token.value === "string" && normalizeHex(token.value) === normalized)
      )
      .slice(0, limit);
    const components = ds.components
      .filter(
        (c) =>
          includesIgnoreCase(c.name, q) ||
          c.aliases?.some((alias) => includesIgnoreCase(alias, q)) ||
          includesIgnoreCase(c.description, q) ||
          includesIgnoreCase(c.usage, q) ||
          includesIgnoreCase(c.codeUsage?.usageType, q) ||
          includesIgnoreCase(c.codeUsage?.implementationStatus, q) ||
          includesIgnoreCase(c.codeUsage?.recommendedUsage, q) ||
          includesIgnoreCase(c.codeUsage?.componentName, q) ||
          includesIgnoreCase(c.codeUsage?.importPath, q) ||
          c.codeUsage?.prerequisites?.some((item) => includesIgnoreCase(item, q)) ||
          c.codeUsage?.api?.some((item) => includesIgnoreCase(item, q)) ||
          c.codeUsage?.figmaContract?.some((item) => includesIgnoreCase(item, q)) ||
          c.codeUsage?.currentCode?.some((item) => includesIgnoreCase(item, q)) ||
          c.codeUsage?.gaps?.some((item) => includesIgnoreCase(item, q)) ||
          c.codeUsage?.recommendedGdsWork?.some((item) => includesIgnoreCase(item, q)) ||
          c.codeUsage?.migrationNotes?.some((item) => includesIgnoreCase(item, q)) ||
          c.codeUsage?.whenToUse?.some((item) => includesIgnoreCase(item, q)) ||
          c.codeUsage?.avoid?.some((item) => includesIgnoreCase(item, q)) ||
          c.codeUsage?.notes?.some((note) => includesIgnoreCase(note, q)) ||
          c.codeUsage?.screenGuides?.some(
            (guide) =>
              includesIgnoreCase(guide.nodeId, q) ||
              includesIgnoreCase(guide.title, q) ||
              guide.observations?.some((item) => includesIgnoreCase(item, q)) ||
              guide.guidance?.some((item) => includesIgnoreCase(item, q))
          ) ||
          c.codeUsage?.sourceRefs?.some((item) => includesIgnoreCase(item, q)) ||
          includesIgnoreCase(c.codeUsage?.flatPattern?.description, q) ||
          includesIgnoreCase(c.codeUsage?.flatPattern?.example, q) ||
          includesIgnoreCase(c.codeUsage?.compoundPattern?.description, q) ||
          includesIgnoreCase(c.codeUsage?.compoundPattern?.example, q) ||
          c.variants?.some((v) => includesIgnoreCase(v, q)) ||
          c.props.some(
            (p) =>
              includesIgnoreCase(p.name, q) ||
              includesIgnoreCase(p.type, q) ||
              includesIgnoreCase(p.description, q)
          )
      )
      .slice(0, limit);
    const guidelines = ds.guidelines
      .filter(
        (g) =>
          includesIgnoreCase(g.id, q) ||
          includesIgnoreCase(g.title, q) ||
          includesIgnoreCase(g.content, q)
      )
      .slice(0, limit);

    const parts: string[] = [];
    if (tokenEntries.length)
      parts.push(
        `## Tokens\n${tokenEntries
          .map(({ category, token }) => formatToken(category, token))
          .join("\n")}`
      );
    if (components.length)
      parts.push(`## Components\n${components.map(formatComponentSummary).join("\n")}`);
    if (guidelines.length)
      parts.push(`## Guidelines\n${guidelines.map((g) => `- ${g.id}: ${g.title}`).join("\n")}`);

    return {
      content: [
        {
          type: "text",
          text: parts.length ? parts.join("\n\n") : `"${query}"와 일치하는 디자인 시스템 항목이 없습니다.`,
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[gds-mcp] server started (stdio)");
}

process.on("SIGINT", async () => {
  await server.close();
  process.exit(0);
});

main().catch((err) => {
  console.error("[gds-mcp] fatal:", err);
  process.exit(1);
});
