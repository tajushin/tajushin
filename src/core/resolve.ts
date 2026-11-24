import { checkContext, conditionsOf, evaluateConditions, isCondition, type ConditionContext } from "./condition";
import { isShownInTemplate } from "./definition";
import { cloneJson } from "./json";
import type { Registry } from "./registry";
import type { Condition, Json, Node, NodeId, TypeName } from "./types";

/** Renderer に渡す木（CORE_DESIGN.md 9.1） */
export interface ResolvedNode {
  /** インスタンスキー。ページ内で一意。core:ref を実装するまでは Node ID と同じ */
  key: string;
  id: NodeId;
  type: TypeName;
  props: { [key: string]: Json };
  slots: { [slot: string]: ResolvedNode[] };
  /**
   * 評価しなかった表示条件（文脈に値が無いもの・登録されていない種類）。Renderer に任せる。
   * HTML の Renderer（createHtmlRenderer）は、公開モードでは <template> に入れて描き、公開ページで
   * tajushin/client の applyConditions が評価する。編集モードでは条件にかかわらず描く
   */
  when?: Condition[];
}

export interface ResolveOptions {
  /** 型の Definition と表示条件の種類を引く Registry。渡すと、表示しない Node を木から外す */
  registry: Registry;
  /**
   * 描くテンプレートの名前。テンプレート固有ブロックは、このテンプレートのものだけを描く。
   * 省くと（テンプレートを使わない描画では）、テンプレート固有ブロックをすべて外す
   */
  template?: string;
  /**
   * 表示条件を評価する文脈（端末・今の日時など）。値のある条件だけを評価し、満たさない Node を木から外す。
   * 評価しなかった条件は ResolvedNode.when に残す。now の形が違えば例外を投げる。
   * 省くと評価しない（編集画面。条件にかかわらず、すべてのブロックを描いて編集できるようにする）
   */
  context?: ConditionContext;
}

/**
 * Root を Renderer に渡せる形にする。
 * options を渡すと、表示しない Node（ほかのテンプレートのテンプレート固有ブロック・表示条件を満たさないもの）を外す。
 * 極小構成なので、core:ref の展開・リンクの解決はまだない
 */
export function resolve(node: Node, options?: ResolveOptions): ResolvedNode {
  if (options?.context) checkContext(options.context);
  return resolveTree(node, options);
}

function resolveTree(node: Node, options: ResolveOptions | undefined): ResolvedNode {
  const slots: { [slot: string]: ResolvedNode[] } = {};
  for (const [name, children] of Object.entries(node.slots ?? {})) {
    slots[name] = children.flatMap((child) => {
      const when = pendingConditions(child, options);
      if (when === false) return [];
      const resolved = resolveTree(child, options);
      if (when.length > 0) resolved.when = cloneJson(when);
      return [resolved];
    });
  }
  // ルートは外せないので、ルートの表示条件は使わない（Session も付けさせない）
  return { key: node.id, id: node.id, type: node.type, props: cloneJson(node.props), slots };
}

/**
 * その Node を描くなら、評価しなかった表示条件（すべて評価して満たせば空）。描かないなら false。
 * テンプレートのブロックは、描くテンプレートのものだけを描く
 */
function pendingConditions(node: Node, options: ResolveOptions | undefined): false | Condition[] {
  if (options) {
    const def = options.registry.get(node.type);
    if (def !== undefined && !isShownInTemplate(def, options.template)) return false;
  }
  const when = conditionsWithType(node, options?.registry);
  if (when.length === 0 || options?.context === undefined) return when;
  return evaluateConditions(when, (kind) => options.registry.condition(kind), options.context);
}

/**
 * Node の表示条件。型の表示条件（Definition の when。CORE_DESIGN.md 10.6.5）を、Node の when の前に足す。
 * Registry が無ければ（型が分からなければ）、Node の when だけ
 */
function conditionsWithType(node: Node, registry: Registry | undefined): Condition[] {
  const own = conditionsOf(node.when);
  const typed = registry?.get(node.type)?.when;
  return typed?.length ? [...typed, ...own] : own;
}

/** その Node を描くか（Resolve が木から外さないか） */
export function isShown(node: Node, options?: ResolveOptions): boolean {
  return pendingConditions(node, options) !== false;
}

/**
 * node（ルート）の中の表示条件で、after（ISO 8601 の日時）より後に、評価の結果が最初に変わりうる日時。無ければ null。
 * 保存するときに描いた HTML や、サーバで描いた HTML のキャッシュを作り直す時刻の目安にする
 * （期間の始まり・終わりを過ぎても、描き直すまで公開ページは変わらない）
 */
export function nextConditionChange(node: Node, options: { registry: Registry; after: string }): string | null {
  const after = Date.parse(options.after);
  if (!Number.isFinite(after)) throw new Error(`日時の形が正しくありません: ${options.after}`);
  let next = Infinity;
  const walk = (n: Node): void => {
    for (const condition of conditionsWithType(n, options.registry)) {
      if (!isCondition(condition)) continue;
      const kind = options.registry.condition(condition.kind);
      if (!kind?.changesAt || kind.check(condition) !== null) continue;
      for (const at of kind.changesAt(condition)) {
        const time = Date.parse(at);
        if (time > after && time < next) next = time;
      }
    }
    for (const children of Object.values(n.slots ?? {})) children.forEach(walk);
  };
  walk(node);
  return Number.isFinite(next) ? new Date(next).toISOString() : null;
}
