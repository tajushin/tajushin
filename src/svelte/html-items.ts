import { attributesOf, markerOf, type ElementAttribute, type FrameworkNode, type HtmlPart } from "../renderer/index";

// HTML の描き方で描いた部分（解析して無害化した DOM）を、Html.svelte が描く木にする（クライアントで描くとき）。
// 文字列と属性の表だけを持ち、解析した DOM は持ち続けない（描き終えたら捨てられるように）

export type HtmlItem =
  | { kind: "text"; text: string }
  /**
   * 穴。その Node を描く（今の木に無ければ何も描かない）。id は、同じ親の中で穴を見分けるもの。
   * 同じ Slot を 2 回差し込む描き方（PC 用と SP 用など）では同じ穴が並ぶので、2 回目からは出現の番号を付ける
   */
  | { kind: "hole"; key: string; id: string; entry: FrameworkNode | undefined }
  /** マーカーのコメント（Preview Agent が範囲を知る）。ほかのコメントは落とす */
  | { kind: "marker"; html: string }
  /**
   * 要素。leaf は、子の位置を作らない要素（void 要素と <template>）。template は <template> の中身（子ではなく content に入る）
   */
  | {
      kind: "element";
      tag: string;
      ns: string | undefined;
      attrs: ElementAttribute[];
      children: HtmlItem[];
      leaf: boolean;
      template: string | undefined;
    };

const XHTML = "http://www.w3.org/1999/xhtml";

/** 子を持てない HTML の要素（void 要素） */
const VOID_ELEMENTS: ReadonlySet<string> = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

/** nodes を木にする。穴の Node は entries（今の木の Node）から引く */
export function htmlItems(nodes: Iterable<ChildNode>, part: HtmlPart, entries: ReadonlyMap<string, FrameworkNode>): HtmlItem[] {
  const out: HtmlItem[] = [];
  /** この親の中で、穴のキーごとに出てきた数 */
  const seen = new Map<string, number>();
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push({ kind: "text", text: node.nodeValue ?? "" });
    } else if (node.nodeType === Node.COMMENT_NODE) {
      const data = (node as Comment).data;
      const key = part.holeOf(data);
      if (key !== null) {
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        out.push({ kind: "hole", key, id: n === 0 ? `hole:${key}` : `hole:${key}:${n}`, entry: entries.get(key) });
      } else if (markerOf(data)) {
        out.push({ kind: "marker", html: `<!--${data}-->` });
      }
    } else if (node instanceof Element) {
      const ns = node.namespaceURI === XHTML ? undefined : (node.namespaceURI ?? undefined);
      const template = node instanceof HTMLTemplateElement ? node.innerHTML : undefined;
      out.push({
        kind: "element",
        tag: node.localName,
        ns,
        attrs: attributesOf(node),
        children: template === undefined ? htmlItems(node.childNodes, part, entries) : [],
        leaf: template !== undefined || (ns === undefined && VOID_ELEMENTS.has(node.localName)),
        template,
      });
    }
  }
  return out;
}
