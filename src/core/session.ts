import { conditionError } from "./condition";
import { checkPropValue, fillCount, isFixedTemplateBlock } from "./definition";
import { cloneJson } from "./json";
import type { Registry } from "./registry";
import type { Definition, SlotSpec } from "./definition";
import type { Condition, Json, Node, NodeId, RootId, RootSnapshot, TypeName } from "./types";

// CORE_DESIGN.md 8 章。Root を変える手段は Operation だけ

export type Op =
  | { op: "insert"; parent: NodeId; slot: string; after: NodeId | null; node: Node }
  | { op: "remove"; id: NodeId }
  | { op: "move"; id: NodeId; parent: NodeId; slot: string; after: NodeId | null }
  | { op: "setProps"; id: NodeId; set?: { [key: string]: Json }; unset?: string[] }
  /** 表示条件をまとめて差し替える。null・空の配列は条件を外す（常に描く） */
  | { op: "setWhen"; id: NodeId; when: Condition[] | null };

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

/** props を変える Operation と、それに合わせて fill の子を足し引きする Operation（Session.planProps） */
export interface PropsPlan {
  ops: Op[];
  /** この ops で消える子（fill の子のうち、新しい props で置き場所の無いもの）。中身ごと消える */
  dropped: Node[];
  /** Definition の adjust が返した、適用する前に利用者に確かめる文言 */
  confirm?: string;
}

/**
 * Session.canInsert が置けないと答えた理由。code で、探し続けるか（full・not-accepted）、利用者に知らせるか（nesting）を
 * 呼び出し側が決められる
 */
export interface InsertRefusal {
  /** full: Slot の max に達している。not-accepted: その Slot・型に置けない。nesting: maxNesting を超える */
  code: "full" | "not-accepted" | "nesting";
  message: string;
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
  /** 適用する前と後の状態の番号。undo・redo で今の状態の番号をこれに戻す（保存した状態まで戻したら dirty でなくなる） */
  before: number;
  after: number;
}

/** Operation を適用できないときの理由（hard の検査に落ちた）。code は canInsert が返す理由の種類 */
class ApplyError extends Error {
  constructor(
    message: string,
    readonly code: InsertRefusal["code"] = "not-accepted",
  ) {
    super(message);
  }
}

/** Slot に置くかを検査するときに見る、Node の部分（型と表示条件） */
type Placed = Pick<Node, "type" | "when">;

/** テンプレート固有ブロック（を含む部分木）は、利用者の操作では追加・削除できない */
const ROOT_WHEN_ERROR = "ルートの Node には表示条件を付けられません";
const WHEN_PLACEMENT_ERROR = "表示条件を付けられるのは、ブロックを置く場所の Node だけです";

function templateBlockError(label: string, action: "追加" | "削除" | "移動"): string {
  return `テンプレート固有ブロック（${label}）は${action}できません`;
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
  /** 今の状態の番号。新しい変更のたびに新しい番号を振り、undo・redo では履歴に控えた番号に戻す */
  #state = 0;
  #lastState = 0;
  /** 最後に保存した状態の番号 */
  #savedState = 0;
  readonly #listeners = new Set<(e: ChangeEvent) => void>();
  /**
   * undo・redo と、失敗した Transaction の巻き戻しの最中か。どれも過去の状態に戻す操作なので、値（props・表示条件）の
   * 検査を省く。保存したデータは開くときに検査しないので、検査すると、値の崩れたブロックを消した後に戻せなくなる
   */
  #replaying = false;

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

  /** 最後に保存した状態と違うか。変更を取り消して保存した状態に戻したら false になる */
  get dirty(): boolean {
    return this.#state !== this.#savedState;
  }

  /** 今の状態の番号。snapshot() と一緒に控え、保存できたら markSaved() に渡す */
  get version(): number {
    return this.#state;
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

  /** id の Node の祖先（親から順にルートまで）。id が無ければ空 */
  ancestors(id: NodeId): Node[] {
    const parent = this.#index.get(id)?.parent ?? null;
    return parent === null ? [] : [...this.#lineage(parent)];
  }

  /**
   * id の Node を動かせるか。動かせるなら null、動かせなければ理由を返す（Root は変えない）。
   * ルートと、動かせないテンプレート固有ブロック（movable: false）を含む部分木は動かせない。Editor が ↑↓ を出すかに使う
   */
  canMove(id: NodeId): string | null {
    return this.#refusal(() => this.#rejectImmovable(this.#entry(id)))?.message ?? null;
  }

  /**
   * id の Node を削除できるか。削除できるなら null、できなければ理由を返す（Root は変えない）。
   * ルートと、テンプレート固有ブロックを含む部分木は削除できない。Editor が削除のボタンを出すかに使う
   */
  canRemove(id: NodeId): string | null {
    return this.#refusal(() => this.#rejectRemoval(this.#entry(id)))?.message ?? null;
  }

  /**
   * id の Node に表示条件を付けられるか。付けられるなら null、付けられなければ理由を返す（Root は変えない）。
   * Editor が表示条件の欄を出すかに使う（外すことは、ルートでなければいつでもできる）
   */
  canSetWhen(id: NodeId): string | null {
    return this.#refusal(() => this.#rejectWhen(this.#entry(id)))?.message ?? null;
  }

  /**
   * parent の slot に type の Node を 1 つ足せるか。足せるなら null、足せなければ理由を返す（Root は変えない）。
   * Editor が追加する場所を選ぶために使う
   */
  canInsert(parent: NodeId, slot: string, type: TypeName): InsertRefusal | null {
    const err = this.#refusal(() => {
      this.#checkSlot(this.#entry(parent).node, slot, { type }, 1);
      this.#checkNesting(parent, { id: "", type, version: 0, props: {} });
    });
    return err && { code: err.code, message: err.message };
  }

  /**
   * id の Node の props を set で変える Operation を作る（適用はしない）。
   * fill のある Slot は、新しい props に合う数になるよう子を足し引きし、fill.place に従って並べ替える。
   * 消える子は dropped に入るので、中身があれば適用する前に利用者に確かめられる
   */
  planProps(id: NodeId, set: { [key: string]: Json }): PropsPlan {
    const ops: Op[] = [{ op: "setProps", id, set }];
    const dropped: Node[] = [];
    const node = this.#index.get(id)?.node;
    const def = node && this.registry.get(node.type);
    // 適用できない変更（Node が無い・値が不正）なら子に触らない。理由は apply が返す
    if (!node || !def || this.#refusal(() => this.#checkProps(def, set))) return { ops, dropped };
    const prev = node.props;
    let next = { ...prev, ...set };
    // 一緒に変える props（Definition の adjust）を、同じ setProps に入れる
    const adjusted = def.adjust?.(prev, next);
    let confirm: string | undefined;
    if (adjusted) {
      const all = { ...set, ...adjusted.set };
      // adjust の値が不正でも、それを入れたまま返す（apply が理由を返す。元の変更だけを通さない）
      ops[0] = { op: "setProps", id, set: all };
      if (this.#refusal(() => this.#checkProps(def, all))) return { ops, dropped };
      next = { ...prev, ...all };
      confirm = adjusted.confirm;
    }
    for (const [slot, spec] of Object.entries(def.slots)) {
      const fill = spec.fill;
      if (!fill) continue;
      const children = node.slots?.[slot] ?? [];
      const count = fillCount(spec, next);
      // 新しい位置ごとの子（null は新しく作る）。置き場所の無い子は消す
      const target: (Node | null)[] = Array.from({ length: count }, () => null);
      // 残る子の今の並び。後で先頭から順に、target の並びになるよう動かす・足す
      const current: NodeId[] = [];
      children.forEach((child, i) => {
        const j = fill.place ? fill.place(i, prev, next) : i;
        if (j !== null && Number.isInteger(j) && j >= 0 && j < count && target[j] === null) {
          target[j] = child;
          current.push(child.id);
        } else {
          dropped.push(child);
          ops.push({ op: "remove", id: child.id });
        }
      });
      target.forEach((child, j) => {
        const after = j > 0 ? current[j - 1]! : null;
        if (child === null) {
          const created = this.registry.createNode(fill.type);
          ops.push({ op: "insert", parent: id, slot, after, node: created });
          current.splice(j, 0, created.id);
        } else if (current[j] !== child.id) {
          ops.push({ op: "move", id: child.id, parent: id, slot, after });
          current.splice(current.indexOf(child.id), 1);
          current.splice(j, 0, child.id);
        }
      });
    }
    return { ops, dropped, confirm };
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
    const after = ++this.#lastState;
    if (merge !== undefined && this.#mergeOpen && top?.merge === merge) {
      top.forward.push(...cloneJson(tx.ops));
      top.inverse = [...result.inverse, ...top.inverse];
      top.after = after;
    } else {
      this.#undo.push({ forward: cloneJson(tx.ops), inverse: result.inverse, merge, before: this.#state, after });
    }
    this.#state = after;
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
    this.#state = item.before;
    this.#changed(result.changed, "undo");
    return true;
  }

  redo(): boolean {
    const item = this.#redo.pop();
    if (!item) return false;
    this.#mergeOpen = false;
    const result = this.#tryRun(item.forward);
    if (!result) return false;
    this.#undo.push({ ...item, inverse: result.inverse });
    this.#state = item.after;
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
  markSaved(revision: number, version = this.#state): void {
    this.#revision = revision;
    this.#savedState = version;
  }

  // ───────────── 内部 ─────────────

  #changed(changed: NodeId[], cause: ChangeEvent["cause"]): void {
    for (const listener of this.#listeners) listener({ changed, cause });
  }

  /** fn が ApplyError を投げたらそれを返し、投げなければ null（ほかの例外はそのまま投げる）。Root は fn 次第 */
  #refusal(fn: () => void): ApplyError | null {
    try {
      fn();
      return null;
    } catch (err) {
      if (err instanceof ApplyError) return err;
      throw err;
    }
  }

  /**
   * undo / redo 用。Session を通さずに状態が変わらない限り失敗しないはずだが、
   * 失敗したら履歴が実際の状態と食い違っているので、履歴を捨てる
   */
  #tryRun(ops: readonly Op[]): { inverse: Op[]; changed: NodeId[] } | null {
    try {
      return this.#replay(() => this.#run(ops));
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
      this.#replay(() => {
        for (const inv of inverse) this.#applyOp(inv, new Set());
      });
      throw err;
    }
    return { inverse, changed: [...changed] };
  }

  /** fn を、過去の状態に戻す操作として実行する（#replaying） */
  #replay<T>(fn: () => T): T {
    const prev = this.#replaying;
    this.#replaying = true;
    try {
      return fn();
    } finally {
      this.#replaying = prev;
    }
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
      case "setWhen":
        return this.#setWhen(op, changed);
    }
  }

  #insert(op: Extract<Op, { op: "insert" }>, changed: Set<NodeId>): Op {
    const parent = this.#entry(op.parent).node;
    const siblings = this.#slotFor(parent, op.slot, op.node, 1);
    this.#validateSubtree(op.node);
    this.#checkNesting(op.parent, op.node);
    const index = this.#indexAfter(siblings, op.after);
    const node = cloneJson(op.node);
    siblings.splice(index, 0, node);
    this.#indexTree(node, op.parent, op.slot);
    changed.add(op.parent).add(node.id);
    return { op: "remove", id: node.id };
  }

  #remove(op: Extract<Op, { op: "remove" }>, changed: Set<NodeId>): Op {
    const entry = this.#entry(op.id);
    this.#rejectRemoval(entry);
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
    this.#rejectImmovable(entry);
    if (op.after === op.id) throw new ApplyError("自分自身の後ろには移動できません");
    for (const ancestor of this.#lineage(op.parent)) {
      if (ancestor.id === op.id) throw new ApplyError("自分の子孫の中へは移動できません");
    }
    const sameSlot = entry.parent === op.parent && entry.slot === op.slot;
    // 同じ Slot の中の並べ替えでは、表示条件を持てる Slot かは見直さない（もう置いてある）
    const target = this.#slotFor(this.#entry(op.parent).node, op.slot, sameSlot ? { type: entry.node.type } : entry.node, sameSlot ? 0 : 1);
    if (!sameSlot) this.#checkNesting(op.parent, entry.node);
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
    this.#checkProps(def, set);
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

  #setWhen(op: Extract<Op, { op: "setWhen" }>, changed: Set<NodeId>): Op {
    const entry = this.#entry(op.id);
    if (entry.parent === null || entry.slot === null) throw new ApplyError(ROOT_WHEN_ERROR);
    const when = op.when === null ? [] : this.#checkWhen(op.when);
    // 外すことはいつでもできる。付けるときだけ、付けられる Node かを見る（undo・取り消しでは戻すだけ）
    if (!this.#replaying && Array.isArray(when) && when.length > 0) this.#rejectWhen(entry);
    const inverse: Op = { op: "setWhen", id: op.id, when: entry.node.when ?? null };
    // undo では、保存したデータの値（配列でないものも）をそのまま戻す
    if (Array.isArray(when) && when.length === 0) delete entry.node.when;
    else entry.node.when = cloneJson(when);
    changed.add(op.id);
    return inverse;
  }

  /**
   * 表示条件の並びを検査する。登録された種類は、その種類の check で値を見る。
   * 登録されていない種類は、形（kind が文字列のオブジェクト）だけを見てそのまま持つ（評価は Renderer・公開ページに任せる）
   */
  #checkWhen(when: unknown): Condition[] {
    if (this.#replaying) return when as Condition[];
    if (!Array.isArray(when)) throw new ApplyError("表示条件は配列にしてください");
    for (const condition of when) {
      const error = conditionError(condition, (kind) => this.registry.condition(kind));
      if (error) throw new ApplyError(error);
    }
    return when;
  }

  /** 表示条件を持てるのは、blocks の Slot に置いた Node だけ（グリッドのマスなど、parts の Slot の子は隠せない） */
  #checkWhenPlacement(slot: SlotSpec, when: unknown): void {
    if (!this.#replaying && slot.kind !== "blocks" && Array.isArray(when) && when.length > 0) throw new ApplyError(WHEN_PLACEMENT_ERROR);
  }

  /**
   * 表示条件を付けられない Node なら拒否する。ルート・parts の Slot の子と、テンプレート固有ブロック
   * （利用者が削除できないので、期間などで隠せないようにする）
   */
  #rejectWhen(entry: Entry): void {
    if (entry.parent === null || entry.slot === null) throw new ApplyError(ROOT_WHEN_ERROR);
    const def = this.registry.get(entry.node.type);
    if (def && isFixedTemplateBlock(def)) throw new ApplyError(`テンプレート固有ブロック（${def.editor.label}）には表示条件を付けられません`);
    if (this.#slotSpec(this.#entry(entry.parent).node, entry.slot).kind !== "blocks") throw new ApplyError(WHEN_PLACEMENT_ERROR);
  }

  /** parent の Definition の slot の定義。parent の型が登録されていないか、その Slot が無ければ拒否する */
  #slotSpec(parent: Node, slot: string): SlotSpec {
    const def = this.registry.get(parent.type);
    if (!def) throw new ApplyError(`未登録の型の Node には子を置けません: ${parent.type}`);
    const spec = def.slots[slot];
    if (!spec) throw new ApplyError(`${def.type} に Slot "${slot}" はありません`);
    return spec;
  }

  #entry(id: NodeId): Entry {
    const entry = this.#index.get(id);
    if (!entry) throw new ApplyError(`Node が見つかりません: ${id}`);
    return entry;
  }

  /** parent の slot に node を adding 個足せるかを検査し、その Slot の配列を返す */
  #slotFor(parent: Node, slot: string, node: Placed, adding: number): Node[] {
    this.#checkSlot(parent, slot, node, adding);
    parent.slots ??= {};
    return (parent.slots[slot] ??= []);
  }

  /** props の値が Definition に合うかを検査する（無いキー・型や範囲の合わない値を拒否する） */
  #checkProps(def: Definition, props: { [key: string]: Json }): void {
    if (this.#replaying) return;
    for (const [key, value] of Object.entries(props)) {
      const spec = def.props[key];
      if (!spec) throw new ApplyError(`${def.type} に props "${key}" はありません`);
      const error = checkPropValue(spec, value);
      if (error) throw new ApplyError(`${def.type}.${key}: ${error}`);
    }
  }

  /** id の Node と、その祖先（ルートまで） */
  *#lineage(id: NodeId): Generator<Node> {
    for (let cur: NodeId | null = id; cur !== null; ) {
      const entry = this.#entry(cur);
      yield entry.node;
      cur = entry.parent;
    }
  }

  /** parent の slot に node を adding 個足せるかを検査する（Root は変えない） */
  #checkSlot(parent: Node, slot: string, node: Placed, adding: number): void {
    const spec = this.#slotSpec(parent, slot);
    this.#checkPlacement(parent.type, slot, spec, node);
    const length = parent.slots?.[slot]?.length ?? 0;
    if (spec.max !== undefined && length + adding > spec.max) {
      throw new ApplyError(`${parent.type} の ${slot} には ${spec.max} 個までしか置けません`, "full");
    }
  }

  /** node を、parentType の slot（定義は spec）に置けるか。受け入れる型か、表示条件を持てる Slot か */
  #checkPlacement(parentType: TypeName, slot: string, spec: SlotSpec, node: Placed): void {
    if (!this.registry.accepts(spec, node.type)) throw new ApplyError(`${node.type} は ${parentType} の ${slot} に置けません`);
    this.#checkWhenPlacement(spec, node.when);
  }

  /**
   * node（の部分木）を parent の下に置いたとき、maxNesting を超えて同じ型が重ならないかを検査する。
   * 祖先にある数と、部分木の中で重なる数を合わせて数える。派生の型は、派生元（baseType）と同じ型として数える
   */
  #checkNesting(parent: NodeId, node: Node): void {
    const familyOf = (type: TypeName): TypeName => this.registry.get(type)?.baseType ?? type;
    const counts = new Map<TypeName, number>();
    for (const ancestor of this.#lineage(parent)) {
      const family = familyOf(ancestor.type);
      counts.set(family, (counts.get(family) ?? 0) + 1);
    }
    const walk = (n: Node): void => {
      const def = this.registry.get(n.type);
      const family = def?.baseType ?? n.type;
      const count = (counts.get(family) ?? 0) + 1;
      if (def?.maxNesting !== undefined && count > def.maxNesting) {
        const label = def.editor.label;
        throw new ApplyError(
          def.maxNesting === 1
            ? `${label}の中に${label}は置けません`
            : `${label}の中に${label}を重ねられるのは ${def.maxNesting - 1} 段までです`,
          "nesting",
        );
      }
      counts.set(family, count);
      for (const children of Object.values(n.slots ?? {})) children.forEach(walk);
      counts.set(family, count - 1);
    };
    walk(node);
  }

  /** 挿入する部分木の検査: ID の重複、型の登録、props の値、表示条件、子の置き場所（node 自身の置き場所は #slotFor で見る） */
  #validateSubtree(node: Node): void {
    const seen = new Set<NodeId>();
    const walk = (n: Node): void => {
      if (this.#index.has(n.id) || seen.has(n.id)) throw new ApplyError(`Node ID が重複しています: ${n.id}`);
      seen.add(n.id);
      const def = this.registry.get(n.type);
      if (!def) throw new ApplyError(`未登録の型です: ${n.type}`);
      if (isFixedTemplateBlock(def)) throw new ApplyError(templateBlockError(def.editor.label, "追加"));
      this.#checkProps(def, n.props);
      if (n.when !== undefined) this.#checkWhen(n.when);
      for (const [slot, children] of Object.entries(n.slots ?? {})) {
        const spec = def.slots[slot];
        if (!spec) throw new ApplyError(`${def.type} に Slot "${slot}" はありません`);
        if (spec.max !== undefined && children.length > spec.max) {
          throw new ApplyError(`${def.type} の ${slot} には ${spec.max} 個までしか置けません`);
        }
        for (const child of children) {
          this.#checkPlacement(def.type, slot, spec, child);
          walk(child);
        }
      }
    };
    walk(node);
  }

  /** ルートと、動かせないテンプレート固有ブロック（movable: false）を含む部分木は動かせない */
  #rejectImmovable(entry: Entry): asserts entry is Entry & { parent: NodeId; slot: string } {
    if (entry.parent === null || entry.slot === null) throw new ApplyError("ルートの Node は移動できません");
    this.#rejectInSubtree(entry.node, (def) => def.movable === false, "移動");
  }

  /** ルートと、テンプレート固有ブロックを含む部分木は削除できない。追加できないことは #validateSubtree で検査する */
  #rejectRemoval(entry: Entry): asserts entry is Entry & { parent: NodeId; slot: string } {
    if (entry.parent === null || entry.slot === null) throw new ApplyError("ルートの Node は削除できません");
    this.#rejectInSubtree(entry.node, isFixedTemplateBlock, "削除");
  }

  /** 部分木に、refuse に当たる型の Node があれば拒否する（テンプレート固有ブロックの削除・移動） */
  #rejectInSubtree(node: Node, refuse: (def: Definition) => boolean, action: "削除" | "移動"): void {
    const def = this.registry.get(node.type);
    if (def && refuse(def)) throw new ApplyError(templateBlockError(def.editor.label, action));
    for (const children of Object.values(node.slots ?? {})) for (const child of children) this.#rejectInSubtree(child, refuse, action);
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
