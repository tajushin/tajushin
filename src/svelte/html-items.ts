import { attributesOf, markerOf, type ElementAttribute, type FrameworkNode, type HtmlPart } from "../renderer/index";

// HTML の描き方で描いた部分（解析して無害化した DOM）を、Html.svelte が描く木にする（クライアントで描くとき）。
// 文字列と属性の表だけを持ち、解析した DOM は持ち続けない（描き終えたら捨てられるように）

export type HtmlItem =
  | { kind: "text"; text: string }
  /** 穴。その Node を描く（今の木に無ければ何も描かない） */
  | { kind: "hole"; key: string; entry: FrameworkNode | undefined }
  /** マーカーのコメント（Preview Agent が範囲を知る）。ほかのコメントは落とす */
  | { kind: "marker"; html: string }
  /** template は <template> の中身（子ではなく content に入る） */
  | { kind: "element"; tag: string; ns: string | undefined; attrs: ElementAttribute[]; children: HtmlItem[]; template: string | undefined };

const XHTML = "http://www.w3.org/1999/xhtml";

/** nodes を木にする。穴の Node は entries（今の木の Node）から引く */
export function htmlItems(nodes: Iterable<ChildNode>, part: HtmlPart, entries: ReadonlyMap<string, FrameworkNode>): HtmlItem[] {
  const out: HtmlItem[] = [];
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push({ kind: "text", text: node.nodeValue ?? "" });
    } else if (node.nodeType === Node.COMMENT_NODE) {
      const data = (node as Comment).data;
      const key = part.holeOf(data);
      if (key !== null) out.push({ kind: "hole", key, entry: entries.get(key) });
      else if (markerOf(data)) out.push({ kind: "marker", html: `<!--${data}-->` });
    } else if (node instanceof Element) {
      const template = node instanceof HTMLTemplateElement ? node.innerHTML : undefined;
      out.push({
        kind: "element",
        tag: node.localName,
        ns: node.namespaceURI === XHTML ? undefined : (node.namespaceURI ?? undefined),
        attrs: attributesOf(node),
        children: template === undefined ? htmlItems(node.childNodes, part, entries) : [],
        template,
      });
    }
  }
  return out;
}
