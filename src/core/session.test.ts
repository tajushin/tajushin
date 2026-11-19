import { describe, expect, it } from "vitest";
import {
  Registry,
  Session,
  checkPropValue,
  defineType,
  extendType,
  isPropVisible,
  resolve,
  type Json,
  type Node,
  type PropSpec,
  type RootSnapshot,
} from "./index";
import { templatesOf } from "./definition";

const page = defineType({
  type: "test:page",
  version: 1,
  groups: [],
  props: {},
  slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "ページ" },
});
const box = defineType({
  type: "test:box",
  version: 1,
  groups: ["block"],
  props: {},
  slots: { body: { kind: "blocks", accept: { groups: ["block"] }, max: 2 } },
  editor: { label: "箱" },
});
const text = defineType({
  type: "test:text",
  version: 1,
  groups: ["block"],
  props: {
    text: { kind: "string", label: "本文", default: "" },
    tone: {
      kind: "enum",
      label: "調子",
      options: [
        { value: "a", label: "A" },
        { value: "b", label: "B" },
      ],
      default: "a",
    },
  },
  slots: {},
  editor: { label: "テキスト" },
});
const registry = new Registry([page, box, text]);

function node(type: string, id: string, extra: Partial<Node> = {}, reg = registry): Node {
  return { ...reg.createNode(type), id, ...extra };
}

function open(children: Node[] = [], reg = registry): Session {
  const root = node("test:page", "root", {}, reg);
  root.slots = { main: children };
  const snapshot: RootSnapshot = { format: "tajushin/1", id: "p", kind: "page", revision: 3, node: root };
  return new Session(reg, snapshot);
}

const ids = (s: Session, parent = "root", slot = "main") =>
  (s.get(parent)?.slots?.[slot] ?? []).map((n) => n.id);

describe("insert", () => {
  it("after で位置を指して挿入し、undo で消える", () => {
    const s = open([node("test:text", "a"), node("test:text", "c")]);
    expect(s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: "a", node: node("test:text", "b") }] }).ok).toBe(true);
    expect(ids(s)).toEqual(["a", "b", "c"]);
    s.undo();
    expect(ids(s)).toEqual(["a", "c"]);
    s.redo();
    expect(ids(s)).toEqual(["a", "b", "c"]);
  });

  it("after: null は先頭", () => {
    const s = open([node("test:text", "a")]);
    s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: null, node: node("test:text", "z") }] });
    expect(ids(s)).toEqual(["z", "a"]);
  });

  it("挿入した Node は呼び出し側の値と切り離される", () => {
    const s = open();
    const n = node("test:text", "a");
    s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: null, node: n }] });
    n.props.text = "changed";
    expect(s.get("a")?.props.text).toBe("");
  });

  it("置けない型・存在しない Slot・max 超え・ID の重複を拒否する", () => {
    const s = open([node("test:box", "box", { slots: { body: [node("test:text", "x"), node("test:text", "y")] } })]);
    const cases = [
      { parent: "root", slot: "main", node: node("test:page", "p2") },
      { parent: "root", slot: "nope", node: node("test:text", "t1") },
      { parent: "box", slot: "body", node: node("test:text", "t2") },
      { parent: "root", slot: "main", node: node("test:text", "x") },
    ];
    for (const c of cases) {
      const result = s.apply({ ops: [{ op: "insert", after: null, ...c }] });
      expect(result.ok, JSON.stringify(c)).toBe(false);
    }
    expect(s.canUndo).toBe(false);
  });

  it("未登録の型や不正な props を含む部分木を拒否する", () => {
    const s = open();
    const unknown = { id: "u", type: "test:unknown", version: 1, props: {} };
    const badProp = node("test:text", "b", { props: { text: 1 } });
    expect(s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: null, node: unknown }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: null, node: badProp }] }).ok).toBe(false);
  });
});

describe("remove", () => {
  it("部分木ごと消え、undo で元の位置に戻る", () => {
    const s = open([
      node("test:text", "a"),
      node("test:box", "box", { slots: { body: [node("test:text", "inner")] } }),
      node("test:text", "c"),
    ]);
    s.apply({ ops: [{ op: "remove", id: "box" }] });
    expect(ids(s)).toEqual(["a", "c"]);
    expect(s.get("inner")).toBeUndefined();
    s.undo();
    expect(ids(s)).toEqual(["a", "box", "c"]);
    expect(s.locate("inner")?.parent).toBe("box");
  });

  it("ルートは消せない", () => {
    expect(open().apply({ ops: [{ op: "remove", id: "root" }] }).ok).toBe(false);
  });
});

describe("move", () => {
  it("同じ Slot の中で並べ替え、undo で戻る", () => {
    const s = open([node("test:text", "a"), node("test:text", "b"), node("test:text", "c")]);
    s.apply({ ops: [{ op: "move", id: "a", parent: "root", slot: "main", after: "c" }] });
    expect(ids(s)).toEqual(["b", "c", "a"]);
    s.undo();
    expect(ids(s)).toEqual(["a", "b", "c"]);
  });

  it("別の Slot へ移し、locate が新しい親を返す", () => {
    const s = open([node("test:box", "box"), node("test:text", "a")]);
    s.apply({ ops: [{ op: "move", id: "a", parent: "box", slot: "body", after: null }] });
    expect(ids(s)).toEqual(["box"]);
    expect(s.locate("a")).toMatchObject({ parent: "box", slot: "body", index: 0 });
  });

  it("自分の子孫の中へは動かせない", () => {
    const s = open([node("test:box", "outer", { slots: { body: [node("test:box", "inner")] } })]);
    expect(s.apply({ ops: [{ op: "move", id: "outer", parent: "inner", slot: "body", after: null }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "move", id: "outer", parent: "outer", slot: "body", after: null }] }).ok).toBe(false);
  });

  it("同じ Slot の中の移動は max に数えない", () => {
    const s = open([node("test:box", "box", { slots: { body: [node("test:text", "x"), node("test:text", "y")] } })]);
    expect(s.apply({ ops: [{ op: "move", id: "x", parent: "box", slot: "body", after: "y" }] }).ok).toBe(true);
    expect(ids(s, "box", "body")).toEqual(["y", "x"]);
  });
});

describe("setProps", () => {
  it("キー単位で変え、undo で元の値に戻る", () => {
    const s = open([node("test:text", "a")]);
    s.apply({ ops: [{ op: "setProps", id: "a", set: { text: "hello", tone: "b" } }] });
    expect(s.get("a")?.props).toMatchObject({ text: "hello", tone: "b" });
    s.undo();
    expect(s.get("a")?.props).toMatchObject({ text: "", tone: "a" });
  });

  it("unset したキーは undo で戻る", () => {
    const s = open([node("test:text", "a", { props: { text: "x", tone: "a" } })]);
    s.apply({ ops: [{ op: "setProps", id: "a", unset: ["text"] }] });
    expect(Object.hasOwn(s.get("a")!.props, "text")).toBe(false);
    s.undo();
    expect(s.get("a")?.props.text).toBe("x");
  });

  it("定義にないキー・型の合わない値・選択肢にない値を拒否する", () => {
    const s = open([node("test:text", "a")]);
    expect(s.apply({ ops: [{ op: "setProps", id: "a", set: { nope: "x" } }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "setProps", id: "a", set: { text: 1 } }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "setProps", id: "a", set: { tone: "c" } }] }).ok).toBe(false);
  });
});

describe("Transaction", () => {
  it("途中の Operation が失敗したら、それまでの変更も巻き戻す", () => {
    const s = open([node("test:text", "a")]);
    const result = s.apply({
      ops: [
        { op: "setProps", id: "a", set: { text: "changed" } },
        { op: "insert", parent: "root", slot: "main", after: "a", node: node("test:text", "b") },
        { op: "remove", id: "missing" },
      ],
    });
    expect(result.ok).toBe(false);
    expect(ids(s)).toEqual(["a"]);
    expect(s.get("a")?.props.text).toBe("");
    expect(s.dirty).toBe(false);
  });

  it("複数の Operation は 1 回の undo でまとめて戻る", () => {
    const s = open([node("test:text", "a")]);
    s.apply({
      ops: [
        { op: "insert", parent: "root", slot: "main", after: "a", node: node("test:text", "b") },
        { op: "move", id: "a", parent: "root", slot: "main", after: "b" },
      ],
    });
    expect(ids(s)).toEqual(["b", "a"]);
    s.undo();
    expect(ids(s)).toEqual(["a"]);
  });
});

describe("履歴", () => {
  it("同じ merge キーの連続は 1 つの undo になり、sealHistory で区切れる", () => {
    const s = open([node("test:text", "a")]);
    const type = (value: string) =>
      s.apply({ ops: [{ op: "setProps", id: "a", set: { text: value } }], meta: { merge: "a:text" } });
    type("h");
    type("he");
    type("hey");
    s.sealHistory();
    type("hey!");
    s.undo();
    expect(s.get("a")?.props.text).toBe("hey");
    s.undo();
    expect(s.get("a")?.props.text).toBe("");
    expect(s.canUndo).toBe(false);
  });

  it("新しい変更で redo の履歴は消える", () => {
    const s = open([node("test:text", "a")]);
    s.apply({ ops: [{ op: "setProps", id: "a", set: { text: "1" } }] });
    s.undo();
    expect(s.canRedo).toBe(true);
    s.apply({ ops: [{ op: "setProps", id: "a", set: { text: "2" } }] });
    expect(s.canRedo).toBe(false);
  });
});

describe("保存の状態", () => {
  it("snapshot は revision を持ち、markSaved で dirty が解除される", () => {
    const s = open([node("test:text", "a")]);
    expect(s.dirty).toBe(false);
    s.apply({ ops: [{ op: "setProps", id: "a", set: { text: "x" } }] });
    expect(s.dirty).toBe(true);
    expect(s.snapshot()).toMatchObject({ id: "p", revision: 3 });
    s.markSaved(4);
    expect(s.dirty).toBe(false);
    expect(s.snapshot().revision).toBe(4);
  });

  it("保存を待つ間に変えた分は、markSaved の後も dirty のまま残る", () => {
    const s = open([node("test:text", "a")]);
    s.apply({ ops: [{ op: "setProps", id: "a", set: { text: "x" } }] });
    const version = s.version;
    s.snapshot(); // これを保存している間に、もう 1 つ変える
    s.apply({ ops: [{ op: "setProps", id: "a", set: { text: "y" } }] });
    s.markSaved(4, version);
    expect(s.dirty).toBe(true);
    expect(s.snapshot().revision).toBe(4);
  });

  it("保存した状態まで取り消すと dirty でなくなり、やり直すと戻る（保存 → 追加 → 取り消し）", () => {
    const s = open([node("test:text", "a")]);
    s.apply({ ops: [{ op: "setProps", id: "a", set: { text: "x" } }] });
    s.markSaved(4);
    s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: "a", node: node("test:text", "b") }] });
    expect(s.dirty).toBe(true);
    s.undo();
    expect(s.dirty).toBe(false);
    s.redo();
    expect(s.dirty).toBe(true);
    // 保存より前まで取り消すと、保存した内容とは違うので dirty
    s.undo();
    s.undo();
    expect(s.get("a")?.props.text).toBe("");
    expect(s.dirty).toBe(true);
  });

  it("merge でまとめた入力の途中で保存しても、取り消し・やり直しで保存した内容と違えば dirty", () => {
    const s = open([node("test:text", "a")]);
    const type = (text: string) => s.apply({ ops: [{ op: "setProps", id: "a", set: { text } }], meta: { merge: "a.text" } });
    type("a");
    s.markSaved(4); // "a" で保存した
    type("ab"); // 同じ履歴にまとまる
    s.undo(); // 入力の前（""）に戻る
    expect(s.dirty).toBe(true);
    s.redo(); // "ab"
    expect(s.dirty).toBe(true);
    type("a"); // 新しい変更で "a" にしても、保存した状態とは別の状態として扱う
    expect(s.dirty).toBe(true);
  });

  it("未知の型の Node を含む Root も開け、そのまま保存できる", () => {
    const unknown = { id: "u", type: "other:thing", version: 9, props: { x: 1 } };
    const s = open([unknown]);
    expect(s.snapshot().node.slots?.main?.[0]).toEqual(unknown);
    expect(s.apply({ ops: [{ op: "setProps", id: "u", set: { x: 2 } }] }).ok).toBe(false);
  });

  it("ID が重複した Root は開けない", () => {
    expect(() => open([node("test:text", "a"), node("test:text", "a")])).toThrow();
  });
});

describe("テンプレート固有ブロック", () => {
  const cards = defineType({
    type: "test:cards",
    version: 1,
    groups: ["block"],
    props: { title: { kind: "string", label: "見出し", default: "カード" } },
    slots: {},
    editor: { label: "カード" },
    template: "lp",
  });
  const withCards = new Registry([page, box, text, cards]);

  const cardNode = (type: string, id: string, extra: Partial<Node> = {}) => node(type, id, extra, withCards);
  const openWithCards = () =>
    open([cardNode("test:text", "a"), cardNode("test:cards", "t"), cardNode("test:text", "b")], withCards);

  it("追加できない", () => {
    const s = openWithCards();
    const result = s.apply({
      ops: [{ op: "insert", parent: "root", slot: "main", after: null, node: cardNode("test:cards", "t2") }],
    });
    expect(result).toEqual({ ok: false, error: "テンプレート固有ブロック（カード）は追加できません" });
  });

  it("含む部分木ごとでも追加できない", () => {
    const s = openWithCards();
    const inner = cardNode("test:box", "x", { slots: { body: [cardNode("test:cards", "t2")] } });
    expect(s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: null, node: inner }] }).ok).toBe(false);
  });

  it("削除できない", () => {
    const s = openWithCards();
    expect(s.apply({ ops: [{ op: "remove", id: "t" }] }).ok).toBe(false);
    expect(ids(s)).toEqual(["a", "t", "b"]);
  });

  it("canRemove・canSetWhen は、削除と表示条件を受け付けるかを、Root を変えずに答える", () => {
    const s = openWithCards();
    expect(s.canRemove("t")).toBe("テンプレート固有ブロック（カード）は削除できません");
    expect(s.canRemove("root")).not.toBeNull();
    expect(s.canRemove("a")).toBeNull();
    expect(s.canSetWhen("t")).toBe("テンプレート固有ブロック（カード）には表示条件を付けられません");
    expect(s.canSetWhen("root")).not.toBeNull();
    expect(s.canSetWhen("a")).toBeNull();
    expect(ids(s)).toEqual(["a", "t", "b"]);
  });

  it("props の設定と移動はでき、ほかのブロックはその前後へ移れる", () => {
    const s = openWithCards();
    expect(s.apply({ ops: [{ op: "setProps", id: "t", set: { title: "おすすめ" } }] }).ok).toBe(true);
    expect(s.apply({ ops: [{ op: "move", id: "b", parent: "root", slot: "main", after: "a" }] }).ok).toBe(true);
    expect(ids(s)).toEqual(["a", "b", "t"]);
    expect(s.apply({ ops: [{ op: "move", id: "t", parent: "root", slot: "main", after: null }] }).ok).toBe(true);
    expect(ids(s)).toEqual(["t", "a", "b"]);
  });

  it("movable: false なら、そのブロックと、それを含むブロックを動かせない。ほかのブロックはその前後へ移れる", () => {
    const pinned = defineType({ ...cards, type: "test:pinned", movable: false, editor: { label: "骨格" } });
    const reg = new Registry([page, box, text, pinned]);
    const n = (type: string, id: string, extra: Partial<Node> = {}) => node(type, id, extra, reg);
    const s = open([n("test:text", "a"), n("test:pinned", "p"), n("test:box", "x", { slots: { body: [n("test:pinned", "q")] } }), n("test:text", "b")], reg);
    expect(s.apply({ ops: [{ op: "move", id: "p", parent: "root", slot: "main", after: null }] })).toEqual({
      ok: false,
      error: "テンプレート固有ブロック（骨格）は移動できません",
    });
    expect(s.apply({ ops: [{ op: "move", id: "x", parent: "root", slot: "main", after: null }] }).ok).toBe(false);
    expect(s.canMove("p")).toBe("テンプレート固有ブロック（骨格）は移動できません");
    expect(s.canMove("x")).not.toBeNull();
    expect(s.canMove("root")).not.toBeNull();
    expect(s.canMove("a")).toBeNull();
    // ほかのブロックは、動かせないブロックをまたいで移れる
    expect(s.apply({ ops: [{ op: "move", id: "b", parent: "root", slot: "main", after: "a" }] }).ok).toBe(true);
    expect(ids(s)).toEqual(["a", "b", "p", "x"]);
    // movable を省いた固有ブロックは、今のとおり動かせる
    expect(openWithCards().canMove("t")).toBeNull();
  });

  it("movable はテンプレート固有ブロックにだけ書ける", () => {
    expect(() => defineType({ ...text, type: "t:m", movable: false })).toThrow("movable");
    expect(() => defineType({ ...cards, type: "t:m", addable: true, movable: false })).toThrow("movable");
    expect(defineType({ ...cards, type: "t:m", movable: true }).movable).toBe(true);
  });

  it("Resolve は、指定したテンプレートのものだけを描く", () => {
    const s = openWithCards();
    const keys = (template?: string) =>
      resolve(s.root, { registry: withCards, template }).slots.main!.map((n) => n.key);
    expect(keys("lp")).toEqual(["a", "t", "b"]);
    expect(keys("notice")).toEqual(["a", "b"]);
    expect(keys()).toEqual(["a", "b"]);
    expect(resolve(s.root).slots.main!.map((n) => n.key)).toEqual(["a", "t", "b"]);
  });

  it("template に名前の配列を書くと、どのテンプレートでも描く", () => {
    const shared = defineType({ ...cards, type: "test:shared-cards", template: ["lp", "notice"] });
    const reg = new Registry([page, box, text, shared]);
    const s = open([node("test:text", "a", {}, reg), node("test:shared-cards", "t", {}, reg)], reg);
    const keys = (template?: string) => resolve(s.root, { registry: reg, template }).slots.main!.map((n) => n.key);
    expect(keys("lp")).toEqual(["a", "t"]);
    expect(keys("notice")).toEqual(["a", "t"]);
    expect(keys("campaign")).toEqual(["a"]);
    expect(keys()).toEqual(["a"]);
    expect(templatesOf(shared)).toEqual(["lp", "notice"]);
    expect(templatesOf(cards)).toEqual(["lp"]);
    expect(templatesOf(text)).toEqual([]);
    // 配列でも、テンプレート固有ブロックとして追加・削除はできない
    expect(s.apply({ ops: [{ op: "remove", id: "t" }] }).ok).toBe(false);
  });

  it("テンプレートの名前を検査する", () => {
    expect(() => defineType({ ...cards, template: [] })).toThrow("template");
    expect(() => defineType({ ...cards, template: ["lp", "LP!"] })).toThrow("LP!");
    expect(() => defineType({ ...cards, template: "LP!" })).toThrow();
    expect(() => defineType({ ...text, type: "t:addable", addable: true })).toThrow("template");
  });

  it("中にブロックを置ける。中のブロックは追加・削除できる", () => {
    const framed = defineType({ ...cards, type: "test:framed-cards", slots: { note: { kind: "blocks", accept: { groups: ["block"] } } } });
    const reg = new Registry([page, box, text, framed]);
    const s = open([{ ...reg.createNode(framed.type), id: "f" }], reg);
    const child = node("test:text", "c", {}, reg);
    expect(s.apply({ ops: [{ op: "insert", parent: "f", slot: "note", after: null, node: child }] }).ok).toBe(true);
    expect(s.apply({ ops: [{ op: "remove", id: "c" }] }).ok).toBe(true);
  });

  it("addable を付けたテンプレートのブロックは、追加・削除できる。描くのはそのテンプレートだけ", () => {
    const banner = defineType({ ...cards, type: "test:banner", addable: true });
    const reg = new Registry([page, box, text, banner]);
    const s = open([], reg);
    const added = node("test:banner", "n", {}, reg);
    expect(s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: null, node: added }] }).ok).toBe(true);
    expect(resolve(s.root, { registry: reg, template: "notice" }).slots.main).toEqual([]);
    expect(s.apply({ ops: [{ op: "remove", id: "n" }] }).ok).toBe(true);
  });
});

describe("数値の props", () => {
  const sized = defineType({
    type: "t:sized",
    version: 1,
    groups: ["block"],
    props: { width: { kind: "number", label: "横幅", default: 100, min: 10, max: 100, step: 5 } },
    slots: {},
    editor: { label: "幅" },
  });

  it("範囲の外・数値でない値は入れられない", () => {
    expect(checkPropValue(sized.props.width, 50)).toBeNull();
    expect(checkPropValue(sized.props.width, 5)).not.toBeNull();
    expect(checkPropValue(sized.props.width, "50")).not.toBeNull();
    expect(checkPropValue(sized.props.width, Number.NaN)).not.toBeNull();
  });

  it("既定値が範囲の外なら defineType が例外を投げる", () => {
    expect(() =>
      defineType({ ...sized, props: { width: { ...sized.props.width, default: 200 } } }),
    ).toThrow("既定値が不正");
  });
});

describe("グリッド（fill と maxNesting）", () => {
  const cols = (props: Readonly<Record<string, Json>>) => props.columns as number;
  const grid = defineType({
    type: "t:grid",
    version: 1,
    groups: ["block"],
    maxNesting: 2,
    props: {
      columns: { kind: "number", label: "列", default: 2, min: 1, max: 4, select: true },
      rows: { kind: "number", label: "行", default: 1, min: 1, max: 10, select: true },
    },
    slots: {
      cells: {
        kind: "parts",
        accept: { types: ["t:cell"] },
        max: 40,
        fill: {
          type: "t:cell",
          count: (props) => cols(props) * (props.rows as number),
          // 行と列の位置を保つ
          place(index, prev, next) {
            const row = Math.floor(index / cols(prev));
            const col = index % cols(prev);
            return row < (next.rows as number) && col < cols(next) ? row * cols(next) + col : null;
          },
        },
      },
    },
    editor: { label: "グリッド" },
  });
  const cell = defineType({
    type: "t:cell",
    version: 1,
    groups: [],
    props: {},
    slots: { content: { kind: "blocks", accept: { groups: ["block"] }, max: 1 } },
    editor: { label: "マス" },
  });
  const reg = new Registry([page, text, grid, cell]);

  /** グリッドを 1 つ置いた Root。マスの中身は contents の順（null は空） */
  function openGrid(columns: number, rows: number, contents: (string | null)[] = []): Session {
    const g = { ...reg.createNode("t:grid", { columns, rows }), id: "g" };
    g.slots!.cells!.forEach((c, i) => {
      c.id = `c${i}`;
      const content = contents[i];
      if (content) c.slots!.content = [node("test:text", content, { props: { text: content, tone: "a" } }, reg)];
    });
    return open([g], reg);
  }
  /** マスの中身を、行ごとに並べた文字（空は "."） */
  const layout = (s: Session) => {
    const g = s.get("g")!;
    const columns = g.props.columns as number;
    const items = g.slots!.cells!.map((c) => c.slots?.content?.[0]?.id ?? ".");
    const rows: string[] = [];
    for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns).join(""));
    return rows;
  };

  it("createNode が props に合う数のマスを作る", () => {
    expect(reg.createNode("t:grid").slots!.cells).toHaveLength(2);
    expect(reg.createNode("t:grid", { columns: 3, rows: 4 }).slots!.cells).toHaveLength(12);
  });

  it("マスに置けるのは 1 つまでで、canInsert が理由を返す", () => {
    const s = openGrid(2, 1, ["a"]);
    expect(s.canInsert("c0", "content", "test:text")).toEqual({ code: "full", message: expect.stringContaining("1 個まで") });
    expect(s.canInsert("c1", "content", "test:text")).toBeNull();
    expect(s.canInsert("g", "cells", "test:text")?.code).toBe("not-accepted");
  });

  it("列を増やしても行と列の位置を保ち、新しいマスを足す", () => {
    const s = openGrid(2, 2, ["a", "b", "c", "d"]);
    const plan = s.planProps("g", { columns: 3 });
    expect(plan.dropped).toEqual([]);
    expect(s.apply({ ops: plan.ops }).ok).toBe(true);
    expect(layout(s)).toEqual(["ab.", "cd."]);
    s.undo();
    expect(layout(s)).toEqual(["ab", "cd"]);
    expect(s.get("g")!.slots!.cells!.map((c) => c.id)).toEqual(["c0", "c1", "c2", "c3"]);
  });

  it("列・行を減らすと、はみ出すマスを中身ごと消し、undo で戻る", () => {
    const s = openGrid(3, 2, ["a", "b", "c", "d", null, "f"]);
    const plan = s.planProps("g", { columns: 2, rows: 1 });
    expect(plan.dropped.map((c) => c.id)).toEqual(["c2", "c3", "c4", "c5"]);
    expect(s.apply({ ops: plan.ops }).ok).toBe(true);
    expect(layout(s)).toEqual(["ab"]);
    expect(s.get("f")).toBeUndefined();
    s.undo();
    expect(layout(s)).toEqual(["abc", "d.f"]);
    s.redo();
    expect(layout(s)).toEqual(["ab"]);
  });

  it("マスの数が変わらない props の変更では、マスを動かさない", () => {
    const s = openGrid(2, 2, ["a"]);
    expect(s.planProps("g", { rows: 2 }).ops).toEqual([{ op: "setProps", id: "g", set: { rows: 2 } }]);
  });

  it("グリッドの中のグリッドは 1 段まで", () => {
    const s = openGrid(2, 1);
    const inner = { ...reg.createNode("t:grid"), id: "inner" };
    expect(s.canInsert("c0", "content", "t:grid")).toBeNull();
    expect(s.apply({ ops: [{ op: "insert", parent: "c0", slot: "content", after: null, node: inner }] }).ok).toBe(true);
    const innerCell = inner.slots!.cells![0]!.id;
    expect(s.canInsert(innerCell, "content", "t:grid")).toEqual({ code: "nesting", message: expect.stringContaining("1 段まで") });
    expect(s.canInsert(innerCell, "content", "test:text")).toBeNull();
    const third = reg.createNode("t:grid");
    const r = s.apply({ ops: [{ op: "insert", parent: innerCell, slot: "content", after: null, node: third }] });
    expect(r).toEqual({ ok: false, error: "グリッドの中にグリッドを重ねられるのは 1 段までです" });
  });

  it("グリッドを含むグリッドを、別のグリッドの中へ挿入・移動できない", () => {
    const s = openGrid(2, 1);
    const outer = reg.createNode("t:grid");
    const inner = reg.createNode("t:grid");
    outer.slots!.cells![0]!.slots!.content = [inner];
    // 部分木の中で 2 重なので、グリッドの中に入れると 3 重になる
    expect(s.apply({ ops: [{ op: "insert", parent: "c0", slot: "content", after: null, node: outer }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "insert", parent: "root", slot: "main", after: "g", node: outer }] }).ok).toBe(true);
    expect(s.apply({ ops: [{ op: "move", id: outer.id, parent: "c0", slot: "content", after: null }] }).ok).toBe(false);
    expect(s.apply({ ops: [{ op: "move", id: inner.id, parent: "c0", slot: "content", after: null }] }).ok).toBe(true);
  });

  it("maxNesting と fill の定義を検査する", () => {
    expect(() => defineType({ ...grid, maxNesting: 0 })).toThrow("maxNesting");
    expect(() =>
      defineType({ ...grid, slots: { cells: { ...grid.slots.cells, kind: "blocks" } } }),
    ).toThrow("fill");
  });

  it("fill の子の型が登録されていなければ、Registry が例外を投げる", () => {
    expect(() => new Registry([page, text, grid])).toThrow("t:cell");
  });

  it("register で後から足すときも fill の子の型を確かめ、足りなければどれも登録しない", () => {
    const r = new Registry([page, text]);
    expect(() => r.register(grid)).toThrow("t:cell");
    expect(r.get("t:grid")).toBeUndefined();
    r.register(grid, cell);
    expect(r.get("t:grid")).toBe(grid);
    expect(() => r.register(cell)).toThrow("二重");
  });

  it("派生のグリッドは、元のグリッドと合わせて入れ子を数える", () => {
    const derived = extendType(grid, { type: "t:grid2", editor: { label: "派生のグリッド" } });
    expect(derived.baseType).toBe("t:grid");
    expect(extendType(derived, { type: "t:grid3" }).baseType).toBe("t:grid");
    const r = new Registry([page, text, grid, cell, derived]);
    const g = { ...r.createNode("t:grid"), id: "g" };
    const inner = r.createNode("t:grid2");
    g.slots!.cells![0]!.slots!.content = [inner];
    const s = open([g], r);
    // グリッド > 派生のグリッド の中には、どちらのグリッドも置けない
    const innerCell = inner.slots!.cells![0]!.id;
    expect(s.canInsert(innerCell, "content", "t:grid")?.code).toBe("nesting");
    expect(s.canInsert(innerCell, "content", "t:grid2")?.code).toBe("nesting");
  });
});

describe("visibleWhen", () => {
  const spec = {
    kind: "number",
    label: "割合",
    default: 50,
    min: 1,
    max: 100,
    visibleWhen: { mode: { in: ["custom"] }, columns: { min: 3 } },
  } as const;
  const props = {
    mode: {
      kind: "enum",
      label: "幅",
      options: [
        { value: "equal", label: "等幅" },
        { value: "custom", label: "指定" },
      ],
      default: "custom",
    },
    columns: { kind: "number", label: "列", default: 3, min: 1, max: 4 },
    ratio: spec,
  } as const;

  it("すべての条件を満たすときだけ出す", () => {
    expect(isPropVisible({ props }, "ratio", { mode: "custom", columns: 3 })).toBe(true);
    expect(isPropVisible({ props }, "ratio", { mode: "equal", columns: 3 })).toBe(false);
    expect(isPropVisible({ props }, "ratio", { mode: "custom", columns: 2 })).toBe(false);
  });

  it("条件の props の値が無い・不正なら、描き方と同じく既定値で見る", () => {
    expect(isPropVisible({ props }, "ratio", {})).toBe(true);
    expect(isPropVisible({ props }, "ratio", { mode: "other", columns: 99 })).toBe(true);
    expect(isPropVisible({ props }, "ratio", { mode: "equal" })).toBe(false);
  });

  it("無い props を指すと defineType が例外を投げる", () => {
    expect(() =>
      defineType({ type: "t:v", version: 1, groups: [], props: { ratio: spec }, slots: {}, editor: { label: "v" } }),
    ).toThrow("visibleWhen");
  });
});

describe("真偽値の props と数値の toggle", () => {
  const fr = { kind: "boolean", label: "1fr にする", default: true } as const;

  it("真偽値だけを受ける", () => {
    expect(checkPropValue(fr, false)).toBeNull();
    expect(checkPropValue(fr, "false")).not.toBeNull();
    expect(checkPropValue(fr, 0)).not.toBeNull();
  });

  it("数値の toggle は、真偽値の props を指す", () => {
    const def = (props: Record<string, PropSpec>) =>
      defineType({ type: "t:t", version: 1, groups: [], props, slots: {}, editor: { label: "t" } });
    const width = { kind: "number", label: "幅", default: 50, min: 5, max: 100, toggle: { prop: "fr", label: "1fr", text: "1fr" } } as const;
    expect(def({ width, fr })).toBeTruthy();
    expect(() => def({ width })).toThrow("toggle");
    expect(() => def({ width, fr: { kind: "string", label: "fr", default: "" } })).toThrow("toggle");
    expect(() => def({ width: { ...width, select: true }, fr })).toThrow("toggle");
  });
});

describe("adjust（ほかの props も合わせて変える）", () => {
  const kind = defineType({
    type: "t:kind",
    version: 1,
    groups: ["block"],
    props: {
      mode: {
        kind: "enum",
        label: "種類",
        options: [
          { value: "a", label: "A" },
          { value: "b", label: "B" },
        ],
        default: "a",
      },
      a: { kind: "string", label: "A の値", default: "" },
      b: { kind: "string", label: "B の値", default: "" },
    },
    slots: {},
    editor: { label: "種類" },
    // 種類を変えたら値を写し、B から A へは確かめる
    adjust: (prev, next) =>
      prev.mode === next.mode
        ? null
        : next.mode === "b"
          ? { set: { b: String(prev.a), a: "" } }
          : { set: { a: String(prev.b), b: "" }, confirm: "B の値が移ります" },
  });
  const reg = new Registry([page, kind]);
  const openKind = () => open([{ ...reg.createNode("t:kind", { a: "x" }), id: "k" }], reg);

  it("一緒に変える props を同じ setProps に入れ、undo 1 回で戻る", () => {
    const s = openKind();
    const plan = s.planProps("k", { mode: "b" });
    expect(plan.ops).toEqual([{ op: "setProps", id: "k", set: { mode: "b", b: "x", a: "" } }]);
    expect(plan.confirm).toBeUndefined();
    s.apply({ ops: plan.ops });
    expect(s.get("k")!.props).toMatchObject({ mode: "b", a: "", b: "x" });
    s.undo();
    expect(s.get("k")!.props).toMatchObject({ mode: "a", a: "x", b: "" });
  });

  it("adjust の値が不正なら、元の変更だけを通さず、apply が理由を返す", () => {
    const broken = extendType(kind, { type: "t:broken", adjust: () => ({ set: { a: 1 } }) });
    const r = new Registry([page, broken]);
    const s = open([{ ...r.createNode("t:broken"), id: "k" }], r);
    const plan = s.planProps("k", { mode: "b" });
    expect(plan.ops).toEqual([{ op: "setProps", id: "k", set: { mode: "b", a: 1 } }]);
    expect(s.apply({ ops: plan.ops }).ok).toBe(false);
    expect(s.get("k")!.props.mode).toBe("a");
  });

  it("確かめる文言を返し、関係の無い props の変更では呼ばれても何も足さない", () => {
    const s = openKind();
    s.apply({ ops: s.planProps("k", { mode: "b" }).ops });
    expect(s.planProps("k", { mode: "a" }).confirm).toBe("B の値が移ります");
    expect(s.planProps("k", { a: "y" }).ops).toEqual([{ op: "setProps", id: "k", set: { a: "y" } }]);
  });
});

describe("色の props", () => {
  const color = { kind: "color", label: "色", default: "#e6e2da" } as const;

  it("#rrggbb の形だけを受ける", () => {
    expect(checkPropValue(color, "#E6e2DA")).toBeNull();
    expect(checkPropValue(color, "#fff")).not.toBeNull();
    expect(checkPropValue(color, "red")).not.toBeNull();
    expect(checkPropValue(color, 0)).not.toBeNull();
  });
});

describe("値が無くてよい数値（optional・inherit）", () => {
  const spaced = defineType({
    type: "t:spaced",
    version: 1,
    groups: ["block"],
    props: { gap: { kind: "number", label: "余白", default: 1, min: 0, max: 4, optional: true, inherit: "gap" } },
    slots: {},
    editor: { label: "余白" },
  });

  it("createNode は値を入れず、unset で値を消せる", () => {
    const reg = new Registry([page, spaced]);
    expect(reg.createNode("t:spaced").props).toEqual({});
    const s = open([{ ...reg.createNode("t:spaced"), id: "x" }], reg);
    s.apply({ ops: [{ op: "setProps", id: "x", set: { gap: 2 } }] });
    expect(s.get("x")!.props.gap).toBe(2);
    expect(s.apply({ ops: [{ op: "setProps", id: "x", unset: ["gap"] }] }).ok).toBe(true);
    expect(s.get("x")!.props).toEqual({});
  });

  it("inherit は optional と一緒でなければ defineType が例外を投げる", () => {
    expect(() =>
      defineType({ ...spaced, props: { gap: { kind: "number", label: "余白", default: 1, min: 0, max: 4, inherit: "gap" } } }),
    ).toThrow("inherit");
  });
});

describe("extendType（既存の型を元に型を作る）", () => {
  it("props・slots・editor を足して置き換え、書かなかったものは元のものを使う", () => {
    const tagged = extendType(text, {
      type: "t:tagged",
      props: { tag: { kind: "string", label: "タグ", default: "" }, text: { kind: "string", label: "本文", default: "x" } },
      editor: { label: "タグ付き" },
    });
    expect(tagged.type).toBe("t:tagged");
    expect(tagged.version).toBe(1);
    expect(tagged.groups).toEqual(["block"]);
    expect(Object.keys(tagged.props)).toEqual(["text", "tone", "tag"]);
    expect(tagged.props.text.default).toBe("x");
    expect(tagged.editor.label).toBe("タグ付き");
    // 元の型は変わらない
    expect(text.props.text.default).toBe("");
    const reg = new Registry([page, text, tagged]);
    expect(reg.createNode("t:tagged").props).toEqual({ text: "x", tone: "a", tag: "" });
  });

  it("同じ型名なら元の版を引き継ぐ。defineType と同じく検査する", () => {
    const base = { ...text, version: 3 };
    expect(extendType(base, { type: base.type }).version).toBe(3);
    expect(extendType(base, { type: "t:other" }).version).toBe(1);
    expect(() => extendType(text, { type: "bad" })).toThrow("名前空間");
    expect(() => extendType(text, { type: "t:x", props: { tone: { ...text.props.tone, default: "z" } } })).toThrow("既定値");
  });
});

describe("hidden の props", () => {
  const legacy = defineType({
    ...text,
    type: "t:legacy",
    props: { ...text.props, classes: { kind: "string", label: "クラス", default: "", hidden: true } },
  });
  const reg = new Registry([page, legacy]);

  it("値はほかの props と同じく、既定値で作り、検査し、変えられる", () => {
    const s = open([node("t:legacy", "l", {}, reg)], reg);
    expect(s.get("l")!.props.classes).toBe("");
    expect(s.apply({ ops: [{ op: "setProps", id: "l", set: { classes: "lead" } }] }).ok).toBe(true);
    expect(s.apply({ ops: [{ op: "setProps", id: "l", set: { classes: 1 } }] }).ok).toBe(false);
    expect(s.snapshot().node.slots!.main![0]!.props.classes).toBe("lead");
  });
});

describe("capabilities", () => {
  it("空でない文字列の配列に限る", () => {
    expect(defineType({ ...text, type: "t:raw", capabilities: ["raw-html"] }).capabilities).toEqual(["raw-html"]);
    expect(() => defineType({ ...text, type: "t:raw", capabilities: [""] })).toThrow("capabilities");
    expect(() => defineType({ ...text, type: "t:raw", capabilities: [1] as unknown as string[] })).toThrow("capabilities");
  });
});
