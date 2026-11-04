import type { Definition, SlotSpec } from "./definition";
import { newId } from "./id";
import type { Json, Node, TypeName } from "./types";

/** Definition を登録・検索する場所（CORE_DESIGN.md 4.4） */
export class Registry {
  readonly #defs = new Map<TypeName, Definition>();

  constructor(defs: readonly Definition[] = []) {
    for (const def of defs) this.register(def);
  }

  register(def: Definition): void {
    if (this.#defs.has(def.type)) throw new Error(`型が二重に登録されています: ${def.type}`);
    this.#defs.set(def.type, def);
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

  /** 既定値で Node を作る。props で一部を上書きできる（検査は挿入時に Session が行う） */
  createNode(type: TypeName, props: { [key: string]: Json } = {}): Node {
    const def = this.#defs.get(type);
    if (!def) throw new Error(`未登録の型です: ${type}`);
    const initial: { [key: string]: Json } = {};
    for (const [key, spec] of Object.entries(def.props)) initial[key] = spec.default;
    const slots: { [slot: string]: Node[] } = {};
    for (const name of Object.keys(def.slots)) slots[name] = [];
    return { id: newId(), type, version: def.version, props: { ...initial, ...props }, slots };
  }
}
