import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const SERVER_PATH = join(ROOT, "dist/index.js");

function getText(result: unknown): string {
  if (!result || typeof result !== "object" || !("content" in result)) return "";
  const content = (result as { content: unknown }).content;
  if (!Array.isArray(content)) return "";
  const textContent = content.find(
    (item): item is { type: "text"; text: string } =>
      Boolean(item) &&
      typeof item === "object" &&
      (item as { type?: unknown }).type === "text" &&
      typeof (item as { text?: unknown }).text === "string"
  );
  return textContent?.text ?? "";
}

function assertIncludes(actual: string, expected: string, label: string): void {
  if (!actual.includes(expected)) {
    throw new Error(`${label}: "${expected}"를 찾지 못했습니다.`);
  }
}

if (!existsSync(SERVER_PATH)) {
  console.error("[smoke] dist/index.js가 없습니다. 먼저 pnpm run build를 실행하세요.");
  process.exit(1);
}

const client = new Client({ name: "gds-local-smoke-test", version: "0.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [SERVER_PATH],
  cwd: ROOT,
});

try {
  await client.connect(transport);

  const tools = await client.listTools();
  const toolNames = tools.tools.map((tool) => tool.name);
  for (const expected of [
    "list_tokens",
    "get_component_usage",
    "get_component_code_usage",
    "find_token_by_value",
    "search_design_system",
  ]) {
    if (!toolNames.includes(expected)) {
      throw new Error(`tool 누락: ${expected}`);
    }
  }

  const buttonCode = await client.callTool({
    name: "get_component_code_usage",
    arguments: { name: "Button" },
  });
  assertIncludes(getText(buttonCode), "Flat Pattern", "Button 코드 사용 응답");
  assertIncludes(getText(buttonCode), "size?: 'lg' | 'sm'", "Button 실제 size API 응답");
  assertIncludes(getText(buttonCode), "children", "Button children API 응답");
  assertIncludes(getText(buttonCode), "asChild", "Button asChild API 응답");

  const tokenLookup = await client.callTool({
    name: "find_token_by_value",
    arguments: { hex: "#30333d" },
  });
  assertIncludes(getText(tokenLookup), "Label/Normal", "#30333d 토큰 역검색");

  const rewardToastCode = await client.callTool({
    name: "get_component_code_usage",
    arguments: { name: "RewardToast" },
  });
  assertIncludes(getText(rewardToastCode), "Toast/Item", "RewardToast alias 응답");
  assertIncludes(getText(rewardToastCode), "권장 사용", "RewardToast 권장 사용 응답");
  assertIncludes(getText(rewardToastCode), "OverlayProvider", "RewardToast 전제 조건 응답");
  assertIncludes(getText(rewardToastCode), "useRewardToast", "RewardToast hook 응답");
  assertIncludes(getText(rewardToastCode), "@wetripod/game-design-system", "RewardToast import 응답");

  const dialogCode = await client.callTool({
    name: "get_component_code_usage",
    arguments: { name: "Dialog" },
  });
  assertIncludes(getText(dialogCode), "useDialogOverlay", "Dialog hook 응답");
  assertIncludes(getText(dialogCode), "Promise<boolean>", "Dialog Promise API 응답");
  assertIncludes(getText(dialogCode), "OverlayProvider", "Dialog 전제 조건 응답");
  assertIncludes(getText(dialogCode), "confirmVariant", "Dialog confirmVariant API 응답");
  assertIncludes(getText(dialogCode), "dimmedProps.opacity=50", "Dialog 50% dimmer 응답");
  assertIncludes(getText(dialogCode), "closeOnDimmedClick=false", "Dialog dimmer click close 금지 응답");

  const modalCode = await client.callTool({
    name: "get_component_code_usage",
    arguments: { name: "Modal" },
  });
  assertIncludes(getText(modalCode), "useModalOverlay", "Modal hook 응답");
  assertIncludes(getText(modalCode), "Promise<boolean>", "Modal Promise API 응답");
  assertIncludes(getText(modalCode), "ModalHeaderConfig", "Modal header API 응답");
  assertIncludes(getText(modalCode), "dimmedProps.opacity=50", "Modal 50% dimmer 구현 응답");
  assertIncludes(getText(modalCode), "window.innerWidth / 390", "Modal responsive scale 응답");
  assertIncludes(getText(modalCode), "좌우 22px", "Modal responsive safe margin 응답");
  assertIncludes(getText(modalCode), "Z Fold 5 width 320px", "Modal responsive device example 응답");
  assertIncludes(getText(modalCode), "Dimmed opacity=70", "Modal Figma/code dimmer 차이 응답");

  const bottomSheetCode = await client.callTool({
    name: "get_component_code_usage",
    arguments: { name: "BottomSheet" },
  });
  assertIncludes(getText(bottomSheetCode), "bottomSheet/bottomSheet", "BottomSheet Figma component 응답");
  assertIncludes(getText(bottomSheetCode), "overlay.open", "BottomSheet overlay 사용 응답");
  assertIncludes(getText(bottomSheetCode), "BottomSheet.Header.Handle", "BottomSheet Handle compound 응답");
  assertIncludes(getText(bottomSheetCode), "BottomSheet.Header.Navigation", "BottomSheet Navigation compound 응답");
  assertIncludes(getText(bottomSheetCode), "Scroll Fog", "BottomSheet Scroll Fog 응답");
  assertIncludes(getText(bottomSheetCode), "onExitComplete={unmount}", "BottomSheet unmount 연결 응답");
  assertIncludes(getText(bottomSheetCode), "Handle + Navigation", "BottomSheet 기본 header 조합 응답");
  assertIncludes(getText(bottomSheetCode), "showCloseButton=false", "BottomSheet close button off 응답");
  assertIncludes(getText(bottomSheetCode), "8977:96476", "BottomSheet header props guide node 응답");
  assertIncludes(getText(bottomSheetCode), "Status bar를 침범하지 않는 화면의 90%", "BottomSheet max height guide 응답");
  assertIncludes(getText(bottomSheetCode), "Snap Point", "BottomSheet snap point guide 응답");
  assertIncludes(getText(bottomSheetCode), "최대 약 90%, 중간 약 50%", "BottomSheet snap point value 응답");
  assertIncludes(getText(bottomSheetCode), "BottomSheet 바깥 영역 터치", "BottomSheet outside dismiss guide 응답");
  assertIncludes(getText(bottomSheetCode), "leftIcon=false", "BottomSheet left icon off mapping 응답");
  assertIncludes(getText(bottomSheetCode), "8977:96556", "BottomSheet max height text node 응답");
  assertIncludes(getText(bottomSheetCode), "8986:53535", "BottomSheet snap point text node 응답");
  assertIncludes(getText(bottomSheetCode), "8986:72068", "BottomSheet dismiss text node 응답");
  assertIncludes(getText(bottomSheetCode), "페이지로 표현하는 것을 권장", "BottomSheet page-first guide 응답");
  assertIncludes(getText(bottomSheetCode), "키보드 호출", "BottomSheet keyboard overflow guide 응답");

  const listCode = await client.callTool({
    name: "get_component_code_usage",
    arguments: { name: "ListItem" },
  });
  assertIncludes(getText(listCode), "구현 상태: partial", "List 보강 모드 구현 상태 응답");
  assertIncludes(getText(listCode), "권장 GDS 보강 작업", "List 권장 보강 작업 응답");
  assertIncludes(getText(listCode), "Divider On/Off", "List Figma divider contract 응답");
  assertIncludes(getText(listCode), "parent List/ListGroup", "List parent gap 응답");
  assertIncludes(getText(listCode), "Button='Muted'", "List Muted 매핑 주의 응답");
  assertIncludes(getText(listCode), "Title은 공백 미포함 최대 12자", "List title 표기 정책 응답");
  assertIncludes(getText(listCode), "물 고정 보상은 NNg", "List water reward 표기 정책 응답");
  assertIncludes(getText(listCode), "고급, 일반, 물 순서", "List reward ordering 정책 응답");
  assertIncludes(getText(listCode), "Yellow/50", "List immediate reward button color 정책 응답");
  assertIncludes(getText(listCode), "최대 1개의 미션만 강조", "List emphasized mission count 정책 응답");
  assertIncludes(getText(listCode), "바로 위 미션의 divider는 제거", "List emphasized mission divider 정책 응답");
  assertIncludes(getText(listCode), "02:59:59", "List muted timer label 정책 응답");
  assertIncludes(getText(listCode), "하루 1번 (0/1)", "List daily count 표기 정책 응답");
  assertIncludes(getText(listCode), "10~50g", "List random water reward 표기 정책 응답");
  assertIncludes(getText(listCode), "주말만 가능", "List unavailable mission button label 정책 응답");
  assertIncludes(getText(listCode), "화면별 가이드", "List 화면별 가이드 섹션 응답");
  assertIncludes(getText(listCode), "11213:21062", "List 재화량 화면별 가이드 응답");
  assertIncludes(getText(listCode), "List Title을 2줄 이상", "List 긴 문구 금지 화면별 가이드 응답");
  assertIncludes(getText(listCode), "강조 미션 2개 사용은 지양", "List 강조 미션 화면별 가이드 응답");
  assertIncludes(getText(listCode), "11245:16998", "List responsive guide node 응답");
  assertIncludes(getText(listCode), "Z Fold 5", "List responsive device 응답");
  assertIncludes(getText(listCode), "Title 16px", "List 320px title size 응답");
  assertIncludes(getText(listCode), "Icon 40px", "List 320px icon size 응답");
  assertIncludes(getText(listCode), "320px 전용 breakpoint", "List current responsive gap 응답");

  const searchResult = await client.callTool({
    name: "search_design_system",
    arguments: { query: "OverlayProvider" },
  });
  assertIncludes(getText(searchResult), "Toast/Item", "통합 검색 응답");

  const listScreenGuideSearch = await client.callTool({
    name: "search_design_system",
    arguments: { query: "강조 미션 2개" },
  });
  assertIncludes(getText(listScreenGuideSearch), "List", "List 화면별 가이드 검색 응답");

  const listResponsiveSearch = await client.callTool({
    name: "search_design_system",
    arguments: { query: "Z Fold 5" },
  });
  assertIncludes(getText(listResponsiveSearch), "List", "List responsive guide 검색 응답");

  const bottomSheetSearch = await client.callTool({
    name: "search_design_system",
    arguments: { query: "Scroll Fog" },
  });
  assertIncludes(getText(bottomSheetSearch), "BottomSheet", "BottomSheet Scroll Fog 검색 응답");

  const bottomSheetSnapSearch = await client.callTool({
    name: "search_design_system",
    arguments: { query: "Snap Point" },
  });
  assertIncludes(getText(bottomSheetSnapSearch), "BottomSheet", "BottomSheet Snap Point 검색 응답");

  const bottomSheetPageSearch = await client.callTool({
    name: "search_design_system",
    arguments: { query: "페이지로 표현" },
  });
  assertIncludes(getText(bottomSheetPageSearch), "BottomSheet", "BottomSheet page-first 검색 응답");

  console.log(`[smoke] ok: ${toolNames.length} tools`);
} finally {
  await client.close();
}
