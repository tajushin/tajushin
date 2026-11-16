import { checkPropValue } from "./definition";
import type { Registry } from "./registry";
import type { Json, Node, NodeId, RootId, RootSnapshot } from "./types";

// CORE_DESIGN.md 8 章。Root を変える手段は Operation だけ

export type Op =
  | { op: "insert"; parent: NodeId; slot: string; after: NodeId | null; node: Node }
  | { op: "remove"; id: NodeId }
  | { op: "move"; id: NodeId; parent: NodeId; slot: string; after: NodeId | null }
  | { op: "setProps"; id: NodeId; set?: { [key: string]: Json }; unset?: string[] };

export interface TransactionMeta {
  label?: string;
  /**
   * 同じ merge キーの Transaction が続いたら、undo の履歴を 1 つにまとめる（入力中の 1 文字ずつなど）。
   * sealHistory() を呼ぶか、merge キーのない Transaction が来たら区切る
   */
  merge?: string;
}

export interface Transaction {
  ops: Op[];
  meta?: TransactionMeta;
}

export type ApplyResult = { ok: true; changed: NodeId[] } | { ok: false; error: string };

export interface ChangeEvent {
  /** 変更の影響を受けた Node（部分再描画の手がかり） */
  changed: NodeId[];
  cause: "apply" | "undo" | "redo";
}

/** Node が親のどこにあるか */
export interface Location {
  parent: NodeId;
  slot: string;
  index: number;
  siblings: readonly Node[];
}

interface Entry {
  node: Node;
  parent: NodeId | null;
  slot: string | null;
}

interface HistoryItem {
  forward: Op[];
  inverse: Op[];
  merge?: string;
}

/** Operation を適用できないときの理由（hard の検査に落ちた） */
class ApplyError extends Error {}

/** テンプレート固有ブロック（を含む部分木）は、利用者の操作では追加・削除できない */
function templateBlockError(label: string, action: "追加" | "削除"): string {
  return `テンプレート固有ブロック（${label}）は${action}できません`;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * 1 つの Composition Root を編集する単位。Editor が 1 つ持つ。
 * get() などが返す Node は内部の実体なので、呼び出し側で書き換えないこと
 */
export class Session {
  readonly registry: Registry;
  readonly rootId: RootId;
  readonly kind: RootSnapshot["kind"];

  readonly #root: Node;
  readonly #index = new Map<NodeId, Entry>();
  #revision: number;
  #undo: HistoryItem[] = [];
  #redo: HistoryItem[] = [];
  /** 直前の履歴に merge で足してよいか */
  #mergeOpen = false;
  #changeSeq = 0;
  #savedSeq = 0;
  readonly #listeners = new Set<(e: ChangeEvent) => void>();

  constructor(registry: Registry, snapshot: RootSnapshot) {
    if (snapshot.format !== "tajushin/1") {
      throw new Error(`対応していない形式です: ${String(snapshot.format)}`);
    }
    this.registry = registry;
    this.rootId = snapshot.id;
    this.kind = snapshot.kind;
    this.#revision = snapshot.revision;
    this.#root = cloneJson(snapshot.node);
    // 未知の型の Node もそのまま保持する（CORE_DESIGN.md 4.4）。ID の重複だけは開けない
    this.#indexTree(this.#root, null, null);
  }

  get root(): Node {
    return this.#root;
  }

  get revision(): number {
    return this.#revision;
  }

  get dirty(): boolean {
    return this.#changeSeq !== this.#savedSeq;
  }

  /** 変更のたびに増える番号。snapshot() と一緒に控え、保存できたら markSaved() に渡す */
  get version(): number {
    return this.#changeSeq;
  }

  get canUndo(): boolean {
    return this.#undo.length > 0;
  }

  get canRedo(): boolean {
    return this.#redo.length > 0;
  }

  get(id: NodeId): Node | undefined {
    return this.#index.get(id)?.node;
  }

  locate(id: NodeId): Location | null {
    const entry = this.#index.get(id);
    if (!entry || entry.parent === null || entry.slot === null) return null;
    const siblings = this.#entry(entry.parent).node.slots?.[entry.slot] ?? [];
    return { parent: entry.parent, slot: entry.slot, index: siblings.indexOf(entry.node), siblings };
  }

  subscribe(listener: (e: ChangeEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Transaction を原子的に適用する。1 つでも失敗したら全体を巻き戻す */
  apply(tx: Transaction): ApplyResult {
    if (tx.ops.length === 0) return { ok: true, changed: [] };
    let result: { inverse: Op[]; changed: NodeId[] };
    try {
      result = this.#run(tx.ops);
    } catch (err) {
      if (err instanceof ApplyError) return { ok: false, error: err.message };
      throw err;
    }
    const merge = tx.meta?.merge;
    const top = this.#undo.at(-1);
    if (merge !== undefined && this.#mergeOpen && top?.merge === merge) {
      top.forward.push(...cloneJson(tx.ops));
      top.inverse = [...result.inverse, ...top.inverse];
    } else {
      this.#undo.push({ forward: cloneJson(tx.ops), inverse: result.inverse, merge });
    }
    this.#mergeOpen = merge !== undefined;
    this.#redo = [];
    this.#changed(result.changed, "apply");
    return { ok: true, changed: result.changed };
  }

  /** 履歴のまとめ（merge）をここで区切る。入力欄からフォーカスが外れたときなどに呼ぶ */
  sealHistory(): void {
    this.#mergeOpen = false;
  }

  undo(): boolean {
    const item = this.#undo.pop();
    if (!item) return false;
    this.#mergeOpen = false;
    const result = this.#tryRun(item.inverse);
    if (!result) return false;
    this.#redo.push(item);
    this.#changed(result.changed, "undo");
    return true;
  }

  redo(): boolean {
    const item = this.#redo.pop();
    if (!item) return false;
    this.#mergeOpen = false;
    const result = this.#tryRun(item.forward);
    if (!result) return false;
    this.#undo.push({ forward: item.forward, inverse: result.inverse });
    this.#changed(result.changed, "redo");
    return true;
  }

  snapshot(): RootSnapshot {
    return {
      format: "tajushin/1",
      id: this.rootId,
      kind: this.kind,
      revision: this.#revision,
      node: cloneJson(this.#root),
    };
  }

  /**
   * 保存できたら呼ぶ。revision が次の保存の baseRevision になる。
   * version には、保存した snapshot() を取ったときの version を渡す。保存を待つ間に変えた分は dirty のまま残る
   */
  markSaved(revision: number, version = this.#changeSeq): void {
    this.#revision = revision;
    this.#savedSeq = version;
  }

  // ───────────── 内部 ─────────────

  #changed(changed: NodeId[], cause: ChangeEvent["cause"]): void {
    this.#changeSeq++;
    for (const listener of this.#listeners) listener({ changed, cause });
  }

  /**
   * undo / redo 用。Session を通さずに状態が変わらない限り失敗しないはずだが、
   * 失敗したら履歴が実際の状態と食い違っているので、履歴を捨てる
   */
  #tryRun(ops: readonly Op[]): { inverse: Op[]; changed: NodeId[] } | null {
    try {
      return this.#run(ops);
    } catch (err) {
      if (!(err instanceof ApplyError)) throw err;
      this.#undo = [];
      this.#redo = [];
      return null;
    }
  }

  /** ops を順に適用し、逆の ops を返す。途中で失敗したら適用済みを巻き戻して投げる */
  #run(ops: readonly Op[]): { inverse: Op[]; changed: NodeId[] } {
    const inverse: Op[] = [];
    const changed = new Set<NodeId>();
    try {
      for (const op of ops) inverse.unshift(this.#applyOp(op, changed));
    } catch (err) {
      for (const inv of inverse) this.#applyOp(inv, new Set());
      throw err;
    }
    return { inverse, changed: [...changed] };
  }

  #applyOp(op: Op, changed: Set<NodeId>): Op {
    switch (op.op) {
      case "insert":
        return this.#insert(op, changed);
      case "remove":
        return this.#remove(op, changed);
      case "move":
        return this.#move(op, changed);
      case "setProps":
        return this.#setProps(op, changed);
    }
  }

  #insert(op: Extract<Op, { op: "insert" }>, changed: Set<NodeId>): Op {
    const parent = this.#entry(op.parent).node;
    const siblings = this.#slotFor(parent, op.slot, op.node.type, 1);
    this.#validateSubtree(op.node);
    const index = this.#indexAfter(siblings, op.after);
    const node = cloneJson(op.node);
    siblings.splice(index, 0, node);
    this.#indexTree(node, op.parent, op.slot);
    changed.add(op.parent).add(node.id);
    return { op: "remove", id: node.id };
  }

  #remove(op: Extract<Op, { op: "remove" }>, changed: Set<NodeId>): Op {
    const entry = this.#entry(op.id);
    if (entry.parent === null || entry.slot === null) throw new ApplyError("ルートの Node は削除できません");
    this.#rejectTemplateBlockRemoval(entry.node);
    const siblings = this.#entry(entry.parent).node.slots?.[entry.slot] ?? [];
    const index = siblings.indexOf(entry.node);
    const after = index > 0 ? siblings[index - 1]!.id : null;
    siblings.splice(index, 1);
    this.#unindexTree(entry.node);
    changed.add(entry.parent);
    return { op: "insert", parent: entry.parent, slot: entry.slot, after, node: cloneJson(entry.node) };
  }

  #move(op: Extract<Op, { op: "move" }>, changed: Set<NodeId>): Op {
    const entry = this.#entry(op.id);
    if (entry.parent === null || entry.slot === null) throw new ApplyError("ルートの Node は移動できません");
    if (op.after === op.id) throw new ApplyError("自分自身の後ろには移動できません");
    for (let cur: NodeId | null = op.parent; cur !== null; cur = this.#entry(cur).parent) {
      if (cur === op.id) throw new ApplyError("自分の子孫の中へは移動できません");
    }
    const sameSlot = entry.parent === op.parent && entry.slot === op.slot;
    const target = this.#slotFor(this.#entry(op.parent).node, op.slot, entry.node.type, sameSlot ? 0 : 1);
    if (op.after !== null && !target.some((n) => n.id === op.after)) {
      throw new ApplyError(`移動先の位置の基準が見つかりません: ${op.after}`);
    }

    const from = this.#entry(entry.parent).node.slots?.[entry.slot] ?? [];
    const fromIndex = from.indexOf(entry.node);
    const inverse: Op = {
      op: "move",
      id: op.id,
      parent: entry.parent,
      slot: entry.slot,
      after: fromIndex > 0 ? from[fromIndex - 1]!.id : null,
    };
    from.splice(fromIndex, 1);
    target.splice(this.#indexAfter(target, op.after), 0, entry.node);
    changed.add(entry.parent).add(op.parent).add(op.id);
    entry.parent = op.parent;
    entry.slot = op.slot;
    return inverse;
  }

  #setProps(op: Extract<Op, { op: "setProps" }>, changed: Set<NodeId>): Op {
    const node = this.#entry(op.id).node;
    const def = this.registry.get(node.type);
    if (!def) throw new ApplyError(`未登録の型の Node は編集できません: ${node.type}`);
    const set = op.set ?? {};
    const unset = op.unset ?? [];
    for (const [key, value] of Object.entries(set)) {
      const spec = def.props[key];
      if (!spec) throw new ApplyError(`${def.type} に props "${key}" はありません`);
      const error = checkPropValue(spec, value);
      if (error) throw new ApplyError(`${def.type}.${key}: ${error}`);
    }
    for (const key of unset) {
      if (!def.props[key]) throw new ApplyError(`${def.type} に props "${key}" はありません`);
    }

    const inverseSet: { [key: string]: Json } = {};
    const inverseUnset: string[] = [];
    for (const [key, value] of Object.entries(set)) {
      if (Object.hasOwn(node.props, key)) inverseSet[key] = node.props[key]!;
      else inverseUnset.push(key);
      node.props[key] = cloneJson(value);
    }
    for (const key of unset) {
      if (!Object.hasOwn(node.props, key)) continue;
      inverseSet[key] = node.props[key]!;
      delete node.props[key];
    }
    changed.add(op.id);
    return { op: "setProps", id: op.id, set: inverseSet, unset: inverseUnset };
  }

  #entry(id: NodeId): Entry {
    const entry = this.#index.get(id);
    if (!entry) throw new ApplyError(`Node が見つかりません: ${id}`);
    return entry;
  }

  /** parent の slot に type を adding 個足せるかを検査し、その Slot の配列を返す */
  #slotFor(parent: Node, slot: string, type: string, adding: number): Node[] {
    const def = this.registry.get(parent.type);
    if (!def) throw new ApplyError(`未登録の型の Node には子を置けません: ${parent.type}`);
    const spec = def.slots[slot];
    if (!spec) throw new ApplyError(`${def.type} に Slot "${slot}" はありません`);
    if (!this.registry.accepts(spec, type)) {
      throw new ApplyError(`${type} は ${def.type} の ${slot} に置けません`);
    }
    parent.slots ??= {};
    const siblings = (parent.slots[slot] ??= []);
    if (spec.max !== undefined && siblings.length + adding > spec.max) {
      throw new ApplyError(`${def.type} の ${slot} には ${spec.max} 個までしか置けません`);
    }
    return siblings;
  }

  /** 挿入する部分木の検査: ID の重複、型の登録、props の値、子の置き場所 */
  #validateSubtree(node: Node): void {
    const seen = new Set<NodeId>();
    const walk = (n: Node): void => {
      if (this.#index.has(n.id) || seen.has(n.id)) throw new ApplyError(`Node ID が重複しています: ${n.id}`);
      seen.add(n.id);
      const def = this.registry.get(n.type);
      if (!def) throw new ApplyError(`未登録の型です: ${n.type}`);
      if (def.template !== undefined) throw new ApplyError(templateBlockError(def.editor.label, "追加"));
      for (const [key, value] of Object.entries(n.props)) {
        const spec = def.props[key];
        if (!spec) throw new ApplyError(`${def.type} に props "${key}" はありません`);
        const error = checkPropValue(spec, value);
        if (error) throw new ApplyError(`${def.type}.${key}: ${error}`);
      }
      for (const [slot, children] of Object.entries(n.slots ?? {})) {
        const spec = def.slots[slot];
        if (!spec) throw new ApplyError(`${def.type} に Slot "${slot}" はありません`);
        if (spec.max !== undefined && children.length > spec.max) {
          throw new ApplyError(`${def.type} の ${slot} には ${spec.max} 個までしか置けません`);
        }
        for (const child of children) {
          if (!this.registry.accepts(spec, child.type)) {
            throw new ApplyError(`${child.type} は ${def.type} の ${slot} に置けません`);
          }
          walk(child);
        }
      }
    };
    walk(node);
  }

  /** テンプレート固有ブロック（を含む部分木）は削除できない。追加できないことは #validateSubtree で検査する */
  #rejectTemplateBlockRemoval(node: Node): void {
    const def = this.registry.get(node.type);
    if (def?.template !== undefined) throw new ApplyError(templateBlockError(def.editor.label, "削除"));
    for (const children of Object.values(node.slots ?? {})) children.forEach((child) => this.#rejectTemplateBlockRemoval(child));
  }

  #indexAfter(siblings: readonly Node[], after: NodeId | null): number {
    if (after === null) return 0;
    const index = siblings.findIndex((n) => n.id === after);
    if (index < 0) throw new ApplyError(`位置の基準が見つかりません: ${after}`);
    return index + 1;
  }

  #indexTree(node: Node, parent: NodeId | null, slot: string | null): void {
    if (this.#index.has(node.id)) throw new Error(`Node ID が重複しています: ${node.id}`);
    this.#index.set(node.id, { node, parent, slot });
    for (const [name, children] of Object.entries(node.slots ?? {})) {
      for (const child of children) this.#indexTree(child, node.id, name);
    }
  }

  #unindexTree(node: Node): void {
    this.#index.delete(node.id);
    for (const children of Object.values(node.slots ?? {})) {
      for (const child of children) this.#unindexTree(child);
    }
  }
}
