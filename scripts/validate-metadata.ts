import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_PATH = join(__dirname, "../data/design-system.json");

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function hasConfirmedSource(token: JsonRecord): boolean {
  if (isRecord(token.figma)) return true;
  const description = typeof token.description === "string" ? token.description : "";
  return /Figma|Variables API|Tokens Studio|Style Dictionary/i.test(description);
}

function validateComponent(component: JsonRecord, index: number, errors: string[]): void {
  const name = typeof component.name === "string" ? component.name : `components[${index}]`;
  if (typeof component.name !== "string" || component.name.length === 0) {
    errors.push(`components[${index}] name이 비어 있습니다.`);
  }
  if (typeof component.description !== "string" || component.description.length === 0) {
    errors.push(`${name} description이 비어 있습니다.`);
  }
  const props = asArray(component.props);
  for (const [propIndex, prop] of props.entries()) {
    if (!isRecord(prop)) {
      errors.push(`${name} props[${propIndex}]가 객체가 아닙니다.`);
      continue;
    }
    if (typeof prop.name !== "string" || prop.name.length === 0) {
      errors.push(`${name} props[${propIndex}] name이 비어 있습니다.`);
    }
    if (typeof prop.type !== "string" || prop.type.length === 0) {
      errors.push(`${name} props[${propIndex}] type이 비어 있습니다.`);
    }
    if (typeof prop.required !== "boolean") {
      errors.push(`${name} props[${propIndex}] required는 boolean이어야 합니다.`);
    }
  }

  if (!isRecord(component.codeUsage)) return;
  const codeUsage = component.codeUsage;
  if (typeof codeUsage.componentName !== "string" || codeUsage.componentName.length === 0) {
    errors.push(`${name} codeUsage.componentName이 비어 있습니다.`);
  }
  if ("importPath" in codeUsage && typeof codeUsage.importPath !== "string") {
    errors.push(`${name} codeUsage.importPath는 string이어야 합니다.`);
  }
  if (!isRecord(codeUsage.flatPattern) && !isRecord(codeUsage.compoundPattern)) {
    errors.push(`${name} codeUsage에는 flatPattern 또는 compoundPattern이 필요합니다.`);
  }
}

function validateToken(
  category: string,
  token: JsonRecord,
  index: number,
  seenNames: Map<string, string>,
  errors: string[]
): void {
  const name = typeof token.name === "string" ? token.name : `${category}[${index}]`;
  if (typeof token.name !== "string" || token.name.length === 0) {
    errors.push(`${category}[${index}] name이 비어 있습니다.`);
  }
  if (!("value" in token)) {
    errors.push(`${name} value가 없습니다.`);
  }
  if (!hasConfirmedSource(token)) {
    errors.push(`${name} 출처가 확인되지 않았습니다. Figma/공식 소스 설명 또는 figma 메타데이터가 필요합니다.`);
  }

  const seenKey = `${category}/${name}`;
  const serializedValue = JSON.stringify(token.value);
  const previousValue = seenNames.get(seenKey);
  if (previousValue && previousValue !== serializedValue) {
    errors.push(`${seenKey}가 서로 다른 값으로 중복 정의되어 있습니다.`);
  }
  seenNames.set(seenKey, serializedValue);

  if (category === "color") {
    if (typeof token.value !== "string" || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(token.value)) {
      errors.push(`${name} 컬러 값은 #RRGGBB 또는 #RRGGBBAA 형식이어야 합니다. 현재 값: ${String(token.value)}`);
    }
  }
}

const data = JSON.parse(readFileSync(DATA_PATH, "utf-8")) as unknown;
const errors: string[] = [];

if (!isRecord(data)) {
  errors.push("design-system.json 루트는 객체여야 합니다.");
} else {
  if (typeof data.version !== "string" || data.version.length === 0) {
    errors.push("version이 비어 있습니다.");
  }
  const components = asArray(data.components);
  if (components.length === 0) errors.push("components가 비어 있습니다.");
  for (const [index, component] of components.entries()) {
    if (isRecord(component)) validateComponent(component, index, errors);
    else errors.push(`components[${index}]가 객체가 아닙니다.`);
  }

  if (!isRecord(data.tokens)) {
    errors.push("tokens가 객체가 아닙니다.");
  } else {
    const seenNames = new Map<string, string>();
    for (const [category, tokens] of Object.entries(data.tokens)) {
      for (const [index, token] of asArray(tokens).entries()) {
        if (isRecord(token)) validateToken(category, token, index, seenNames, errors);
        else errors.push(`${category}[${index}]가 객체가 아닙니다.`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`[validate-metadata] ${errors.length}개 오류`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log("[validate-metadata] ok");
