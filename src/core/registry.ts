import { addConditionKinds, conditionError, type ConditionKind } from "./condition";
import { fillCount, type Definition, type SlotSpec } from "./definition";
import { newId } from "./id";
import type { Json, Node, TypeName } from "./types";

/** Definition と表示条件の種類を登録・検索する場所（CORE_DESIGN.md 4.4・7 章） */
export class Registry {
  readonly #defs = new Map<TypeName, Definition>();
  /** 表示条件の種類。端末と期間は最初から入っている */
  #conditions: ReadonlyMap<string, ConditionKind> = addConditionKinds([]);

  constructor(defs: readonly Definition[] = []) {
    this.register(...defs);
  }

  /**
   * 渡した型をまとめて登録する。型どうしの参照（fill の子の型）は、一緒に渡すか、先に登録しておく。
   * 揃っていなければ、どれも登録せずに例外を投げる
   */
  register(...defs: Definition[]): void {
    const adding = new Set<TypeName>();
    for (const def of defs) {
      if (this.#defs.has(def.type) || adding.has(def.type)) throw new Error(`型が二重に登録されています: ${def.type}`);
      adding.add(def.type);
    }
    for (const def of defs) {
      for (const [name, slot] of Object.entries(def.slots)) {
        // fill の子は Registry.createNode が作るので、登録されていないと型を作れない（グリッドだけ残してマスを外したなど）
        if (slot.fill && !this.#defs.has(slot.fill.type) && !adding.has(slot.fill.type)) {
          throw new Error(`${def.type}.${name}: fill の子の型が登録されていません: ${slot.fill.type}`);
        }
      }
    }
    for (const def of defs) checkTypeConditions(def, this.#conditions);
    for (const def of defs) this.#defs.set(def.type, def);
  }

  /**
   * 表示条件の種類を登録する（サイト独自の条件）。名前は "名前空間:名前" の形にし、"core:" は使わない。
   * 名前が正しくないか、二重に登録したら、どれも登録せずに例外を投げる
   */
  registerConditions(...kinds: ConditionKind[]): void {
    const conditions = addConditionKinds(kinds, this.#conditions);
    // 先に登録した型の表示条件（Definition の when）も、足した種類で検査する（型と種類のどちらを先に登録してもよいように）
    for (const def of this.#defs.values()) checkTypeConditions(def, conditions);
    this.#conditions = conditions;
  }

  /** 表示条件の種類を引く。登録されていなければ undefined（その条件は評価しない） */
  condition(kind: string): ConditionKind | undefined {
    return this.#conditions.get(kind);
  }

  get(type: TypeName): Definition | undefined {
    return this.#defs.get(type);
  }

  list(): Definition[] {
    return [...this.#defs.values()];
  }

  /** その Slot に type を置けるか */
  accepts(slot: SlotSpec, type: TypeName): boolean {
    const def = this.#defs.get(type);
    if (!def) return false;
    if (slot.accept.types?.includes(type)) return true;
    return slot.accept.groups?.some((g) => def.groups.includes(g)) ?? false;
  }

  /**
   * 既定値で Node を作る。props で一部を上書きできる（検査は挿入時に Session が行う）。
   * fill のある Slot には、props に合う数の子を作って入れる
   */
  createNode(type: TypeName, props: { [key: string]: Json } = {}): Node {
    const def = this.#defs.get(type);
    if (!def) throw new Error(`未登録の型です: ${type}`);
    const initial: { [key: string]: Json } = {};
    for (const [key, spec] of Object.entries(def.props)) {
      // 値が無くてよい props は入れない（値が無いときは既定・ルートの値を使う）
      if (!(spec.kind === "number" && spec.optional)) initial[key] = spec.default;
    }
    const merged = { ...initial, ...props };
    const slots: { [slot: string]: Node[] } = {};
    for (const [name, spec] of Object.entries(def.slots)) {
      slots[name] = spec.fill ? Array.from({ length: fillCount(spec, merged) }, () => this.createNode(spec.fill!.type)) : [];
    }
    return { id: newId(), type, version: def.version, props: merged, slots };
  }
}

/**
 * 型の表示条件（Definition の when）の値を検査する。正しくなければ例外を投げる。
 * 登録していない種類の条件は、形だけを見る（Node の条件と同じく、評価しない）
 */
function checkTypeConditions(def: Definition, conditions: ReadonlyMap<string, ConditionKind>): void {
  for (const condition of def.when ?? []) {
    const error = conditionError(condition, (kind) => conditions.get(kind));
    if (error !== null) throw new Error(`${def.type}: when の${error}`);
  }
}
