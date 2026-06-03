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
  description?: string;
}

interface PropSpec {
  name: string;
  type: string;
  required: boolean;
  description?: string;
}

interface ComponentSpec {
  name: string;
  description: string;
  props: PropSpec[];
  variants?: string[];
  examples?: string[];
  usage?: string; // 사용 규칙
}

interface Guideline {
  id: string;
  title: string;
  content: string;
}

interface DesignSystem {
  version: string;
  components: ComponentSpec[];
  tokens: { color: ColorToken[] };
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

const server = new McpServer({
  name: "levit-gds",
  version: ds.version,
});

// 1) "우리 GDS에 컬러 토큰 어떤 게 있어?" -> 전체 목록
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
    const text = list
      .map((t) => `- ${t.name}: ${t.value}${t.description ? ` — ${t.description}` : ""}`)
      .join("\n");
    return { content: [{ type: "text", text }] };
  }
);

// 2) "gray-10 값이 뭐야?" -> 이름으로 단건 조회
server.registerTool(
  "get_color_token",
  {
    description: "컬러 토큰 이름으로 정확한 값과 설명을 조회합니다 (예: gray-10).",
    inputSchema: { name: z.string().describe("토큰 이름 (예: gray-10, primary)") },
  },
  async ({ name }) => {
    const t = ds.tokens.color.find(
      (x) => x.name.toLowerCase() === name.toLowerCase()
    );
    if (!t) {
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
    return { content: [{ type: "text", text: JSON.stringify(t, null, 2) }] };
  }
);

// 3) "이 #F7F8F9 무슨 토큰이야?" -> 값으로 역검색
server.registerTool(
  "find_token_by_value",
  {
    description:
      "hex 색상 값으로 어떤 컬러 토큰인지 역검색합니다. 디자인 시안이나 코드에서 발견한 hex가 어떤 토큰에 해당하는지 확인할 때 사용하세요. #FFF / #FFFFFF / 대소문자 차이를 자동으로 흡수합니다.",
    inputSchema: {
      hex: z.string().describe("찾을 hex 값 (예: #F7F8F9 또는 f7f8f9)"),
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
  "get_component_usage",
  {
    description:
      "특정 컴포넌트의 사용 규칙(usage)과 스펙을 반환합니다. 컴포넌트를 언제·어떻게 써야 하는지 확인할 때 사용하세요.",
    inputSchema: { name: z.string().describe("컴포넌트 이름 (예: Badge)") },
  },
  async ({ name }) => {
    const c = ds.components.find(
      (x) => x.name.toLowerCase() === name.toLowerCase()
    );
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
    if (c.examples?.length) parts.push(`\n## 예시\n${c.examples.join("\n")}`);
    return { content: [{ type: "text", text: parts.join("\n") }] };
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
