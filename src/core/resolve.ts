import type { Json, Node, NodeId, TypeName } from "./types";

/** Renderer に渡す木（CORE_DESIGN.md 9.1） */
export interface ResolvedNode {
  /** インスタンスキー。ページ内で一意。core:ref を実装するまでは Node ID と同じ */
  key: string;
  id: NodeId;
  type: TypeName;
  props: { [key: string]: Json };
  slots: { [slot: string]: ResolvedNode[] };
}

/**
 * Root を Renderer に渡せる形にする。
 * 極小構成なので、core:ref の展開・リンクの解決・表示条件の評価はまだない
 */
export function resolve(node: Node): ResolvedNode {
  const slots: { [slot: string]: ResolvedNode[] } = {};
  for (const [name, children] of Object.entries(node.slots ?? {})) {
    slots[name] = children.map(resolve);
  }
  return {
    key: node.id,
    id: node.id,
    type: node.type,
    props: JSON.parse(JSON.stringify(node.props)) as ResolvedNode["props"],
    slots,
  };
}
