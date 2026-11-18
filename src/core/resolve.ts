import { isShownInTemplate } from "./definition";
import type { Registry } from "./registry";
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

export interface ResolveOptions {
  /** 型の Definition を引く Registry。渡すと、表示しない Node を木から外す */
  registry: Registry;
  /**
   * 描くテンプレートの名前。テンプレート固有ブロックは、このテンプレートのものだけを描く。
   * 省くと（テンプレートを使わない描画では）、テンプレート固有ブロックをすべて外す
   */
  template?: string;
}

/**
 * Root を Renderer に渡せる形にする。
 * options を渡すと、表示しない Node（ほかのテンプレートのテンプレート固有ブロック）を外す。
 * 極小構成なので、core:ref の展開・リンクの解決・期間や端末の表示条件の評価はまだない
 */
export function resolve(node: Node, options?: ResolveOptions): ResolvedNode {
  const slots: { [slot: string]: ResolvedNode[] } = {};
  for (const [name, children] of Object.entries(node.slots ?? {})) {
    slots[name] = children.filter((child) => isShown(child, options)).map((child) => resolve(child, options));
  }
  return {
    key: node.id,
    id: node.id,
    type: node.type,
    props: JSON.parse(JSON.stringify(node.props)) as ResolvedNode["props"],
    slots,
  };
}

/** その Node を描くか。テンプレートのブロックは、描くテンプレートのものだけを描く */
export function isShown(node: Node, options?: ResolveOptions): boolean {
  if (!options) return true;
  const def = options.registry.get(node.type);
  return def === undefined || isShownInTemplate(def, options.template);
}
