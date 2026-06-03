#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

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
}

interface Guideline {
  id: string;
  title: string;
  content: string;
}

interface DesignSystem {
  version: string;
  components: ComponentSpec[];
  tokens: Record<string, Record<string, string>>;
  guidelines: Guideline[];
}

// 빌드 시 함께 번들된 정적 메타데이터를 로드한다 (방향 A: data를 패키지에 포함).
// 데이터 소스(Storybook / Style Dictionary / API Extractor)는 scripts/extract-metadata.ts가
// 이 파일을 생성하는 책임을 진다. 서버는 읽기만 한다.
function loadDesignSystem(): DesignSystem {
  const path = join(__dirname, "../data/design-system.json");
  try {
    return JSON.parse(readFileSync(path, "utf-8")) as DesignSystem;
  } catch (err) {
    // stdout은 JSON-RPC 통신 채널이므로 로그/에러는 반드시 stderr로 보낸다.
    console.error(`[gds-mcp] failed to load design system metadata at ${path}:`, err);
    process.exit(1);
  }
}

const ds = loadDesignSystem();

const server = new McpServer({
  name: "levit-gds",
  version: ds.version,
});

server.registerTool(
  "search_components",
  {
    description:
      "Levit 디자인 시스템 컴포넌트를 이름 또는 키워드로 검색합니다. 어떤 컴포넌트가 있는지 모를 때 먼저 사용하세요.",
    inputSchema: { query: z.string().describe("검색 키워드 (예: button, badge, overlay)") },
  },
  async ({ query }) => {
    const q = query.toLowerCase();
    const hits = ds.components.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
    return {
      content: [
        {
          type: "text",
          text: hits.length
            ? hits.map((c) => `- ${c.name}: ${c.description}`).join("\n")
            : `"${query}"와 일치하는 컴포넌트가 없습니다.`,
        },
      ],
    };
  }
);

server.registerTool(
  "get_component_spec",
  {
    description:
      "특정 컴포넌트의 props, variant, 사용 예시를 구조화된 JSON으로 반환합니다. 컴포넌트를 코드에 쓰기 전에 정확한 prop 이름과 타입을 확인하는 용도입니다.",
    inputSchema: { name: z.string().describe("컴포넌트 이름 (예: Badge)") },
  },
  async ({ name }) => {
    const c = ds.components.find(
      (x) => x.name.toLowerCase() === name.toLowerCase()
    );
    if (!c) {
      return {
        content: [
          {
            type: "text",
            text: `"${name}" 컴포넌트를 찾을 수 없습니다. search_components로 먼저 검색해 보세요.`,
          },
        ],
        isError: true,
      };
    }
    return { content: [{ type: "text", text: JSON.stringify(c, null, 2) }] };
  }
);

server.registerTool(
  "get_design_tokens",
  {
    description:
      "디자인 토큰 값을 카테고리별로 반환합니다 (color, spacing, typography 등). 값을 하드코딩하지 말고 토큰을 참조하기 위해 사용하세요.",
    inputSchema: {
      category: z
        .string()
        .optional()
        .describe("토큰 카테고리. 생략하면 전체 카테고리를 반환합니다."),
    },
  },
  async ({ category }) => {
    if (category && !ds.tokens[category]) {
      const available = Object.keys(ds.tokens).join(", ");
      return {
        content: [
          {
            type: "text",
            text: `"${category}" 카테고리가 없습니다. 사용 가능: ${available}`,
          },
        ],
        isError: true,
      };
    }
    const data = category ? ds.tokens[category] : ds.tokens;
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  }
);

server.registerTool(
  "get_guideline",
  {
    description:
      "접근성, 사용 규칙 등 디자인 시스템 가이드라인 문서를 조회합니다.",
    inputSchema: { id: z.string().describe("가이드라인 ID 또는 제목 키워드") },
  },
  async ({ id }) => {
    const q = id.toLowerCase();
    const g = ds.guidelines.find(
      (x) => x.id.toLowerCase() === q || x.title.toLowerCase().includes(q)
    );
    return {
      content: [
        {
          type: "text",
          text: g
            ? `# ${g.title}\n\n${g.content}`
            : `"${id}"에 해당하는 가이드라인이 없습니다.`,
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
