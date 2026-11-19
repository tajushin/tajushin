import type { Node, NodeId, Registry, RootSnapshot } from "../core/index";
import { readTags, sanitizeHtml } from "./html";
import { identifiedByTag, isRestricted, readMarkAttrs, type TextFormat, type TextMark } from "./text-format";

// 保存の API が使う、リッチテキストの装飾・属性ごとの権限の検査（CORE_DESIGN.md 13.1.6）。DOM を使わない。
// 編集画面は、利用者に許されていない装飾・属性の部品を隠すだけなので、保存するときにもここで確かめる

/** 増えた、利用者に許されていない装飾・属性 1 つ */
export interface TextCapabilityViolation {
  node: NodeId;
  prop: string;
  format: string;
  mark: string;
  /** 属性ごとの権限なら、その属性。マークごとの権限なら無い */
  attribute?: string;
}

export interface CheckTextCapabilitiesOptions {
  /** props の format を引く */
  registry: Registry;
  /** 形式の宣言の一覧（形式は Registry に登録しないので渡す）。ここに無い形式の props は見ない */
  formats: readonly TextFormat[];
  /** 利用者に許した capabilities（mountEditor の allowedCapabilities と同じもの）。undefined はすべて */
  allowedCapabilities: readonly string[] | undefined;
}

/**
 * 保存しようとする Root（after）の richText の値に、前の Root（before）に無かった、利用者に許されていない装飾・属性が
 * あれば返す。空なら保存してよい。Root 全体を（マーク・属性・値）の集合で比べるので、ブロックの複製や、文を別の場所へ
 * 動かしても増えたことにならない。消えたものは許す（危ないものを減らす向きなので）。新しい Root は before に null を渡す
 */
export function checkTextCapabilities(
  before: RootSnapshot | null,
  after: RootSnapshot,
  options: CheckTextCapabilitiesOptions,
): TextCapabilityViolation[] {
  const allowed = options.allowedCapabilities;
  if (allowed === undefined) return [];
  const formats = new Map(options.formats.map((format) => [format.name, format]));
  const known = new Set<string>();
  if (before) collect(before.node, options.registry, formats, allowed, (item) => known.add(item.key));
  const out: TextCapabilityViolation[] = [];
  const reported = new Set<string>();
  collect(after.node, options.registry, formats, allowed, (item, node, prop, format) => {
    const at = `${node.id}\0${prop}\0${item.key}`;
    if (known.has(item.key) || reported.has(at)) return;
    reported.add(at);
    out.push({ node: node.id, prop, format: format.name, mark: item.mark, ...(item.attribute ? { attribute: item.attribute } : {}) });
  });
  return out;
}

interface RestrictedItem {
  /** 比べるときのキー（形式・マーク・属性・値） */
  key: string;
  mark: string;
  attribute?: string;
}

function collect(
  root: Node,
  registry: Registry,
  formats: ReadonlyMap<string, TextFormat>,
  allowed: readonly string[],
  visit: (item: RestrictedItem, node: Node, prop: string, format: TextFormat) => void,
): void {
  const walk = (node: Node): void => {
    const def = registry.get(node.type);
    for (const [prop, spec] of Object.entries(def?.props ?? {})) {
      const format = spec.kind === "richText" ? formats.get(spec.format) : undefined;
      const value = node.props[prop];
      if (format && typeof value === "string") {
        for (const item of restrictedItems(value, format, allowed)) visit(item, node, prop, format);
      }
    }
    for (const children of Object.values(node.slots ?? {})) children.forEach(walk);
  };
  walk(root);
}

/** 値の中の、利用者に許されていない装飾・属性。値は公開の描画と同じく許可リストに通してから読む */
function* restrictedItems(value: string, format: TextFormat, allowed: readonly string[]): Generator<RestrictedItem> {
  const marks = format.marks.filter(
    (mark) => isRestricted(mark.capabilities, allowed) || Object.values(mark.attributes ?? {}).some((r) => isRestricted(r.capabilities, allowed)),
  );
  if (marks.length === 0) return;
  for (const tag of readTags(sanitizeHtml(value, format.publishAllowList))) {
    for (const mark of marks) {
      if (mark.tag !== tag.name) continue;
      const attrs = readMarkAttrs(mark, (name) => tag.attributes.get(name) ?? null, identifiedByTag(format, mark));
      if (!attrs) continue;
      yield* itemsOf(format, mark, attrs, allowed);
    }
  }
}

function* itemsOf(format: TextFormat, mark: TextMark, attrs: Record<string, string | null>, allowed: readonly string[]): Generator<RestrictedItem> {
  if (isRestricted(mark.capabilities, allowed)) {
    yield { key: JSON.stringify([format.name, mark.name, null, attrs]), mark: mark.name };
  }
  for (const [name, rule] of Object.entries(mark.attributes ?? {})) {
    const value = attrs[name];
    if (value != null && isRestricted(rule.capabilities, allowed)) {
      yield { key: JSON.stringify([format.name, mark.name, name, value]), mark: mark.name, attribute: name };
    }
  }
}
