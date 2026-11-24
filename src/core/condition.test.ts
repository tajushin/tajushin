import { describe, expect, it } from "vitest";
import {
  DEVICE_CONDITION,
  PERIOD_CONDITION,
  Registry,
  Session,
  defineType,
  evaluateConditions,
  isShown,
  nextConditionChange,
  resolve,
  type Condition,
  type ConditionKind,
  type Json,
  type Node,
  type RootSnapshot,
} from "./index";

// 表示条件（CORE_DESIGN.md 7 章）

const page = defineType({
  type: "test:page",
  version: 1,
  groups: [],
  props: {},
  slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "ページ" },
});
const text = defineType({
  type: "test:text",
  version: 1,
  groups: ["block"],
  props: {},
  slots: {},
  editor: { label: "テキスト" },
});
/** マス（parts の Slot の子）を持つ型。マスには表示条件を付けられない */
const cell = defineType({
  type: "test:cell",
  version: 1,
  groups: [],
  props: {},
  slots: { content: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "マス" },
});
const grid = defineType({
  type: "test:grid",
  version: 1,
  groups: ["block"],
  props: {},
  slots: { cells: { kind: "parts", accept: { types: ["test:cell"] } } },
  editor: { label: "グリッド" },
});
const registry = new Registry([page, text, cell, grid]);

const SP: Condition = { kind: "core:device", in: ["sp"] };
const DECEMBER: Condition = { kind: "core:period", start: "2026-12-01T00:00+09:00", end: "2027-01-01T00:00+09:00" };

function node(type: string, id: string, extra: Partial<Node> = {}): Node {
  return { ...registry.createNode(type), id, ...extra };
}

function open(children: Node[]): Session {
  const root = node("test:page", "root", { slots: { main: children } });
  const snapshot: RootSnapshot = { format: "tajushin/1", id: "p", kind: "page", revision: 1, node: root };
  return new Session(registry, snapshot);
}

const keys = (tree: { slots: { main?: { key: string }[] } }) => tree.slots.main!.map((n) => n.key);

describe("標準の条件の種類", () => {
  it("端末: in に挙げた端末のときだけ満たす。端末が無ければ評価しない", () => {
    expect(DEVICE_CONDITION.evaluate(SP, { device: "sp" })).toBe(true);
    expect(DEVICE_CONDITION.evaluate(SP, { device: "pc" })).toBe(false);
    expect(DEVICE_CONDITION.evaluate(SP, {})).toBeUndefined();
  });

  it("端末: in は空でない文字列を 1 つ以上並べた配列", () => {
    expect(DEVICE_CONDITION.check(SP)).toBeNull();
    const bads: Record<string, Json>[] = [{}, { in: [] }, { in: "sp" }, { in: [""] }, { in: [1] }];
    for (const bad of bads) {
      expect(DEVICE_CONDITION.check({ kind: "core:device", ...bad })).not.toBeNull();
    }
  });

  it("期間: start 以後・end より前だけ満たす。今の日時が無ければ評価しない", () => {
    const at = (now: string) => PERIOD_CONDITION.evaluate(DECEMBER, { now });
    expect(at("2026-11-30T23:59:59+09:00")).toBe(false);
    expect(at("2026-11-30T15:00:00Z")).toBe(true); // 時差を合わせて比べる（日本時間の 12/1 0:00）
    expect(at("2026-12-31T23:59+09:00")).toBe(true);
    expect(at("2027-01-01T00:00+09:00")).toBe(false);
    expect(PERIOD_CONDITION.evaluate(DECEMBER, {})).toBeUndefined();
    expect(PERIOD_CONDITION.evaluate({ kind: "core:period", end: DECEMBER.end! }, { now: "2000-01-01T00:00Z" })).toBe(true);
  });

  it("期間: 時差つきの日時に限り、どちらかは要り、end は start より後", () => {
    expect(PERIOD_CONDITION.check(DECEMBER)).toBeNull();
    expect(PERIOD_CONDITION.check({ kind: "core:period", start: "2026-12-01T00:00Z" })).toBeNull();
    const bads: Record<string, Json>[] = [
      {},
      { start: "2026-12-01T00:00" }, // 時差が無い（評価する場所で意味が変わる）
      { start: "2026-12-01" },
      { start: "tomorrow" },
      { start: "2026-02-30T00:00Z" }, // 存在しない日（Date.parse は 3 月 2 日に繰り越す）
      { start: 1 },
      { start: DECEMBER.end!, end: DECEMBER.start! },
      { start: DECEMBER.start!, end: DECEMBER.start! },
    ];
    for (const bad of bads) {
      expect(PERIOD_CONDITION.check({ kind: "core:period", ...bad })).not.toBeNull();
    }
  });
});

describe("evaluateConditions", () => {
  const kindOf = (kind: string) => registry.condition(kind);

  it("満たさない条件が 1 つでもあれば false、評価しなかった条件を返す（AND）", () => {
    expect(evaluateConditions([SP, DECEMBER], kindOf, { device: "sp", now: "2026-12-10T00:00Z" })).toEqual([]);
    expect(evaluateConditions([SP, DECEMBER], kindOf, { device: "pc", now: "2026-12-10T00:00Z" })).toBe(false);
    expect(evaluateConditions([SP, DECEMBER], kindOf, { now: "2026-12-10T00:00Z" })).toEqual([SP]);
    // 評価しなかった条件があっても、ほかの条件を満たさなければ false
    expect(evaluateConditions([SP, DECEMBER], kindOf, { now: "2027-02-01T00:00Z" })).toBe(false);
  });

  it("登録されていない種類は評価せずに残し、値の不正な条件・形の崩れた条件は満たさないものとする", () => {
    const member: Condition = { kind: "site:member" };
    expect(evaluateConditions([member], kindOf, { device: "sp" })).toEqual([member]);
    expect(evaluateConditions([{ kind: "core:device", in: [] }], kindOf, { device: "sp" })).toBe(false);
    expect(evaluateConditions([null as unknown as Condition], kindOf, {})).toBe(false);
  });
});

describe("Registry の条件の種類", () => {
  const member: ConditionKind = {
    kind: "site:member",
    label: "会員",
    check: () => null,
    evaluate: (_, context) => (typeof context.member === "boolean" ? context.member : undefined),
  };

  it("端末と期間は最初から登録してあり、サイトの種類を足せる", () => {
    const reg = new Registry();
    expect(reg.condition("core:device")).toBe(DEVICE_CONDITION);
    expect(reg.condition("core:period")).toBe(PERIOD_CONDITION);
    reg.registerConditions(member);
    expect(reg.condition("site:member")).toBe(member);
  });

  it("名前の形・core: の予約・二重の登録を検査し、どれかが不正ならどれも登録しない", () => {
    const reg = new Registry();
    expect(() => reg.registerConditions({ ...member, kind: "member" })).toThrow("名前空間");
    expect(() => reg.registerConditions({ ...member, kind: "core:member" })).toThrow("予約");
    expect(() => reg.registerConditions(member, { ...member })).toThrow("二重");
    expect(reg.condition("site:member")).toBeUndefined();
  });
});

describe("setWhen", () => {
  it("条件を付け、undo で外れ、redo で戻る。null・空の配列は外す", () => {
    const s = open([node("test:text", "a")]);
    expect(s.apply({ ops: [{ op: "setWhen", id: "a", when: [SP] }] })).toEqual({ ok: true, changed: ["a"] });
    expect(s.get("a")!.when).toEqual([SP]);
    s.undo();
    expect(s.get("a")!.when).toBeUndefined();
    s.redo();
    expect(s.get("a")!.when).toEqual([SP]);
    expect(s.apply({ ops: [{ op: "setWhen", id: "a", when: [] }] }).ok).toBe(true);
    expect("when" in s.get("a")!).toBe(false);
    s.undo();
    expect(s.get("a")!.when).toEqual([SP]);
  });

  it("渡した配列と切り離して持つ", () => {
    const s = open([node("test:text", "a")]);
    const when: Condition[] = [{ kind: "core:device", in: ["sp"] }];
    s.apply({ ops: [{ op: "setWhen", id: "a", when }] });
    (when[0]!.in as string[]).push("pc");
    expect(s.get("a")!.when).toEqual([SP]);
  });

  it("値の不正な条件・形の崩れた条件を拒否する。登録されていない種類はそのまま持つ", () => {
    const s = open([node("test:text", "a")]);
    expect(s.apply({ ops: [{ op: "setWhen", id: "a", when: [{ kind: "core:device", in: [] }] }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "setWhen", id: "a", when: [{ in: ["sp"] } as unknown as Condition] }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "setWhen", id: "a", when: "sp" as unknown as Condition[] }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "setWhen", id: "a", when: [{ kind: "site:member", plan: "gold" }] }] }).ok).toBe(true);
  });

  it("ルートと、parts の Slot の子（グリッドのマス）には付けられない", () => {
    const g = node("test:grid", "g", { slots: { cells: [node("test:cell", "c")] } });
    const s = open([g]);
    expect(s.apply({ ops: [{ op: "setWhen", id: "root", when: [SP] }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "setWhen", id: "c", when: [SP] }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "setWhen", id: "g", when: [SP] }] }).ok).toBe(true);
  });

  it("値の崩れた条件（保存したデータ）のブロックを消しても、取り消しで戻せる", () => {
    const broken = node("test:text", "b", { when: [{ kind: "core:period" }] });
    const s = open([broken, node("test:text", "c")]);
    expect(s.apply({ ops: [{ op: "remove", id: "b" }] }).ok).toBe(true);
    expect(s.undo()).toBe(true);
    expect(s.get("b")!.when).toEqual([{ kind: "core:period" }]);
    expect(s.canRedo).toBe(true);
    // 配列でない when も、setWhen の取り消しでそのまま戻る
    const odd = open([node("test:text", "o", { when: { kind: "core:device", in: ["sp"] } as unknown as Condition[] })]);
    expect(odd.apply({ ops: [{ op: "setWhen", id: "o", when: null }] }).ok).toBe(true);
    expect(odd.undo()).toBe(true);
    expect(odd.get("o")!.when).toEqual({ kind: "core:device", in: ["sp"] });
  });

  it("parts の Slot の中の並べ替えでは、保存したデータの条件で拒否しない", () => {
    const g = node("test:grid", "g", { slots: { cells: [node("test:cell", "c1", { when: [SP] }), node("test:cell", "c2")] } });
    const s = open([g]);
    expect(s.apply({ ops: [{ op: "move", id: "c1", parent: "g", slot: "cells", after: "c2" }] }).ok).toBe(true);
  });

  it("テンプレート固有ブロックには付けられない（外すことはできる）", () => {
    const fixed = defineType({ ...text, type: "test:fixed", template: "lp", editor: { label: "固定" } });
    const reg = new Registry([page, text, fixed]);
    const root: Node = { ...reg.createNode("test:page"), id: "root", slots: { main: [{ ...reg.createNode("test:fixed"), id: "f", when: [SP] }] } };
    const s = new Session(reg, { format: "tajushin/1", id: "p", kind: "page", revision: 1, node: root });
    expect(s.apply({ ops: [{ op: "setWhen", id: "f", when: [DECEMBER] }] })).toEqual({
      ok: false,
      error: "テンプレート固有ブロック（固定）には表示条件を付けられません",
    });
    expect(s.apply({ ops: [{ op: "setWhen", id: "f", when: null }] }).ok).toBe(true);
  });

  it("挿入する部分木の条件も検査する", () => {
    const s = open([]);
    const insert = (n: Node) => s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: null, node: n }] });
    expect(insert(node("test:text", "bad", { when: [{ kind: "core:period" }] })).ok).toBe(false);
    const masked = node("test:grid", "g1", { slots: { cells: [node("test:cell", "c1", { when: [SP] })] } });
    expect(insert(masked).ok).toBe(false);
    expect(insert(node("test:text", "ok", { when: [SP] })).ok).toBe(true);
  });
});

describe("Resolve の表示条件", () => {
  const tree = () =>
    open([
      node("test:text", "all"),
      node("test:text", "sp", { when: [SP] }),
      node("test:text", "dec", { when: [DECEMBER] }),
      node("test:text", "both", { when: [SP, DECEMBER] }),
    ]).root;

  it("context を省くと評価せず、すべて描いて条件を残す（編集画面）", () => {
    const resolved = resolve(tree(), { registry });
    expect(keys(resolved)).toEqual(["all", "sp", "dec", "both"]);
    expect(resolved.slots.main!.map((n) => n.when)).toEqual([undefined, [SP], [DECEMBER], [SP, DECEMBER]]);
  });

  it("値のある条件だけを評価し、満たさない Node を外す。評価しなかった条件は残す", () => {
    const resolved = resolve(tree(), { registry, context: { now: "2026-12-10T00:00Z" } });
    expect(keys(resolved)).toEqual(["all", "sp", "dec", "both"]);
    expect(resolved.slots.main!.map((n) => n.when)).toEqual([undefined, [SP], undefined, [SP]]);

    const pc = resolve(tree(), { registry, context: { device: "pc", now: "2026-11-10T00:00Z" } });
    expect(keys(pc)).toEqual(["all"]);
    expect(pc.slots.main!.every((n) => n.when === undefined)).toBe(true);
  });

  it("when が配列でなければ、その値を 1 つの条件として読む（条件の形でなければ満たさない）", () => {
    const root = open([
      node("test:text", "obj", { when: { kind: "core:device", in: ["sp"] } as unknown as Condition[] }),
      node("test:text", "junk", { when: "sp" as unknown as Condition[] }),
    ]).root;
    expect(keys(resolve(root, { registry, context: { device: "sp" } }))).toEqual(["obj"]);
    expect(keys(resolve(root, { registry, context: { device: "pc" } }))).toEqual([]);
    // 文脈が無ければ（編集画面）、どちらも描いて条件を残す
    expect(resolve(root, { registry }).slots.main!.map((n) => n.when)).toEqual([[{ kind: "core:device", in: ["sp"] }], ["sp"]]);
    expect(nextConditionChange(root, { registry, after: "2026-01-01T00:00Z" })).toBeNull();
  });

  it("context.now の形が違えば例外を投げる", () => {
    expect(() => resolve(tree(), { registry, context: { now: "2026-12-10T09:00:00" } })).toThrow("context.now");
    expect(() => resolve(tree(), { registry, context: { now: new Date().toISOString() } })).not.toThrow();
  });

  it("isShown は Resolve と同じ判定をする", () => {
    const root = tree();
    const shown = root.slots!.main!.filter((n) => isShown(n, { registry, context: { device: "sp", now: "2026-11-10T00:00Z" } }));
    expect(shown.map((n) => n.id)).toEqual(["all", "sp"]);
  });

  it("中のブロックも評価し、外した Node の子は描かない", () => {
    const frame = defineType({ ...text, type: "test:frame", slots: { body: { kind: "blocks", accept: { groups: ["block"] } } } });
    const reg = new Registry([page, text, frame]);
    const root: Node = {
      ...reg.createNode("test:page"),
      id: "root",
      slots: {
        main: [
          { ...reg.createNode("test:frame"), id: "f", slots: { body: [{ ...reg.createNode("test:text"), id: "in", when: [SP] }] } },
          { ...reg.createNode("test:frame"), id: "g", when: [SP], slots: { body: [{ ...reg.createNode("test:text"), id: "g-in" }] } },
        ],
      },
    };
    const resolved = resolve(root, { registry: reg, context: { device: "pc" } });
    expect(keys(resolved)).toEqual(["f"]);
    expect(resolved.slots.main![0]!.slots.body).toEqual([]);
  });
});

describe("nextConditionChange", () => {
  it("after より後に、評価の結果が最初に変わりうる日時を返す。無ければ null", () => {
    const root = open([
      node("test:text", "dec", { when: [DECEMBER] }),
      node("test:text", "sp", { when: [SP] }),
      node("test:grid", "g", {
        when: [{ kind: "core:period", end: "2026-11-25T12:00Z" }],
        slots: { cells: [node("test:cell", "c", { slots: { content: [node("test:text", "in", { when: [{ kind: "core:period", start: "2026-11-20T00:00Z" }] })] } })] },
      }),
    ]).root;
    const next = (after: string) => nextConditionChange(root, { registry, after });
    expect(next("2026-11-19T00:00Z")).toBe("2026-11-20T00:00:00.000Z");
    expect(next("2026-11-20T00:00Z")).toBe("2026-11-25T12:00:00.000Z");
    expect(next("2026-11-26T00:00Z")).toBe("2026-11-30T15:00:00.000Z"); // 日本時間の 12/1 0:00
    expect(next("2027-01-01T00:00+09:00")).toBeNull();
    expect(() => next("now")).toThrow();
  });
});

describe("型の表示条件（Definition の when）", () => {
  /** SP のページにしか無いテンプレート固有ブロック */
  const spHeader = defineType({
    type: "test:sp-header",
    version: 1,
    groups: ["block"],
    props: {},
    slots: {},
    editor: { label: "SP の見出し" },
    template: "list",
    when: [SP],
  });
  /** テンプレートが提供する、利用者が足せるブロック。型の条件と Node の条件の両方を持てる */
  const decBanner = defineType({
    type: "test:dec-banner",
    version: 1,
    groups: ["block"],
    props: {},
    slots: {},
    editor: { label: "12 月の帯" },
    template: "list",
    addable: true,
    when: [DECEMBER],
  });
  const typed = new Registry([page, text, spHeader, decBanner]);
  const root = (): Node => ({
    ...typed.createNode("test:page"),
    id: "root",
    slots: {
      main: [
        { ...typed.createNode("test:sp-header"), id: "header" },
        { ...typed.createNode("test:dec-banner"), id: "banner", when: [SP] },
        { ...typed.createNode("test:text"), id: "body" },
      ],
    },
  });
  const ids = (tree: { slots: { main?: { id: string }[] } }) => tree.slots.main!.map((n) => n.id);

  it("テンプレートのブロックにだけ書け、表示条件を 1 つ以上並べた配列にする", () => {
    const base = { version: 1, groups: [], props: {}, slots: {}, editor: { label: "x" } };
    expect(() => defineType({ ...base, type: "test:a", when: [SP] })).toThrow("テンプレートのブロック");
    expect(() => defineType({ ...base, type: "test:b", template: "list", when: [] })).toThrow("1 つ以上");
    expect(() => defineType({ ...base, type: "test:c", template: "list", when: [{ in: ["sp"] }] as unknown as Condition[] })).toThrow("1 つ以上");
  });

  it("値の正しくない条件は、型と種類のどちらを先に登録しても、Registry が断る", () => {
    const bad = defineType({ ...spHeader, type: "test:bad", when: [{ kind: "core:device", in: [] }] });
    expect(() => new Registry([bad])).toThrow("test:bad: when の表示条件（core:device）");
    const member: ConditionKind = { kind: "site:member", label: "会員", check: (c) => (typeof c.yes === "boolean" ? null : "yes は真偽値"), evaluate: () => undefined };
    const later = new Registry([defineType({ ...spHeader, type: "test:member", when: [{ kind: "site:member", yes: "no" }] })]);
    expect(() => later.registerConditions(member)).toThrow("test:member: when の表示条件（site:member）: yes は真偽値");
    expect(later.condition("site:member")).toBeUndefined(); // 断ったら登録しない
  });

  it("Resolve は、型の条件を Node の条件の前に足して評価する（テンプレートで外すのも、今までどおり）", () => {
    expect(ids(resolve(root(), { registry: typed, template: "list", context: { device: "pc" } }))).toEqual(["body"]);
    const sp = resolve(root(), { registry: typed, template: "list", context: { device: "sp" } });
    expect(ids(sp)).toEqual(["header", "banner", "body"]);
    expect(sp.slots.main![1]!.when).toEqual([DECEMBER]); // 評価しなかった期間は残る
    // 文脈を渡さなければ評価せず、型の条件を先に並べて残す（公開ページの applyConditions・編集画面で畳むのに使う）
    const edit = resolve(root(), { registry: typed, template: "list" });
    expect(edit.slots.main!.map((n) => n.when)).toEqual([[SP], [DECEMBER, SP], undefined]);
    // ほかのテンプレートでは、条件にかかわらず外す
    expect(ids(resolve(root(), { registry: typed, template: "other", context: { device: "sp" } }))).toEqual(["body"]);
  });

  it("isShown と nextConditionChange も、型の条件を見る", () => {
    const header = root().slots!.main![0]!;
    expect(isShown(header, { registry: typed, template: "list", context: { device: "pc" } })).toBe(false);
    expect(isShown(header, { registry: typed, template: "list", context: { device: "sp" } })).toBe(true);
    expect(nextConditionChange(root(), { registry: typed, after: "2026-11-01T00:00Z" })).toBe("2026-11-30T15:00:00.000Z");
  });

  it("Node の when は、今までどおりテンプレート固有ブロックには付けられない", () => {
    const snapshot: RootSnapshot = { format: "tajushin/1", id: "p", kind: "page", revision: 1, node: root() };
    const session = new Session(typed, snapshot);
    expect(session.apply({ ops: [{ op: "setWhen", id: "header", when: [DECEMBER] }] }).ok).toBe(false);
    expect(session.apply({ ops: [{ op: "setWhen", id: "banner", when: null }] }).ok).toBe(true);
  });
});
