import { describe, expect, it } from "vitest";
import { Registry, type Condition, type ConditionKind, type ResolvedNode } from "../core/index";
import { collapsedNotes, unmetNote, type CollapseOptions } from "./collapse";

const member: ConditionKind = {
  kind: "site:member",
  label: "会員",
  check: () => null,
  evaluate: (_condition, context) => (typeof context.member === "boolean" ? context.member : undefined),
};
const registry = new Registry([]);
registry.registerConditions(member);
const LABELS: Record<string, string> = { pc: "PC", sp: "SP", tab: "タブレット" };
const options: CollapseOptions = {
  kindOf: (kind) => registry.condition(kind),
  deviceLabel: (name) => LABELS[name] ?? name,
  timeZone: "Asia/Tokyo",
};

const node = (key: string, when?: Condition[], slots: ResolvedNode["slots"] = {}): ResolvedNode => ({
  key,
  id: key,
  type: "t:block",
  props: {},
  slots,
  ...(when ? { when } : {}),
});
const SP: Condition = { kind: "core:device", in: ["sp"] };
/** 今年の日時（期間の文言は、今年なら年を書かない）。年は、文言を書く時刻帯（options.timeZone）で数える（マシンの時刻帯では大晦日にずれる） */
const YEAR = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", year: "numeric" }).format(new Date()));
const at = (iso: string): string => iso.replace("YYYY", String(YEAR));
const PC: Condition = { kind: "core:device", in: ["pc"] };

describe("collapsedNotes", () => {
  it("文脈で満たさないブロックだけを畳み、その中は見ない", () => {
    const tree = node("root", undefined, {
      main: [node("a", [SP], { inner: [node("a1", [PC])] }), node("b", [PC], { inner: [node("b1", [SP])] }), node("c")],
    });
    // a の中の a1 は、a を畳むので見ない。b の中の b1 は、b が出るので畳む
    expect(collapsedNotes(tree, { device: "pc" }, options)).toEqual({ a: "SP のみ", b1: "SP のみ" });
    expect(collapsedNotes(tree, { device: "sp" }, options)).toEqual({ b: "PC のみ", a1: "PC のみ" });
  });

  it("文脈に値の無い条件（now の無いプレビューの期間・サイト独自の値）と、登録していない種類は評価せず、畳まない", () => {
    const tree = node("root", undefined, {
      main: [
        node("period", [{ kind: "core:period", start: at("YYYY-12-01T00:00+09:00") }]),
        node("member", [{ kind: "site:member" }]),
        node("unknown", [{ kind: "site:unknown" }]),
      ],
    });
    expect(collapsedNotes(tree, { device: "pc" }, options)).toEqual({});
    expect(collapsedNotes(tree, { device: "pc", now: at("YYYY-11-24T12:00+09:00"), member: false }, options)).toEqual({
      period: "12/1 から",
      member: "会員",
    });
  });

  it("値の正しくない条件のブロックも畳む（公開ページでも出ない）", () => {
    const tree = node("root", undefined, { main: [node("bad", [{ kind: "core:device", in: [] }])] });
    expect(collapsedNotes(tree, { device: "pc" }, options)).toEqual({ bad: "表示条件の値が正しくありません" });
  });
});

describe("unmetNote", () => {
  const now = at("YYYY-11-24T12:00+09:00");

  it("端末は devices の表示名で書く（無い名前はそのまま）", () => {
    expect(unmetNote([{ kind: "core:device", in: ["sp", "tab"] }], { device: "pc" }, options)).toBe("SP・タブレットのみ");
    expect(unmetNote([{ kind: "core:device", in: ["tv"] }], { device: "pc" }, options)).toBe("tv のみ");
  });

  it("期間は、プレビューの時刻帯の日付で書く。0 時ちょうどでなければ時刻も、今年でなければ年も書く", () => {
    const thisYear = YEAR;
    expect(unmetNote([{ kind: "core:period", start: at("YYYY-12-01T00:00+09:00") }], { now: at("YYYY-11-24T12:00+09:00") }, options)).toBe(
      "12/1 から",
    );
    expect(unmetNote([{ kind: "core:period", end: at("YYYY-01-05T00:00+09:00") }], { now: at("YYYY-11-24T12:00+09:00") }, options)).toBe(
      "1/5 まで",
    );
    expect(
      unmetNote(
        [{ kind: "core:period", start: at("YYYY-12-01T10:30+09:00"), end: `${thisYear + 1}-01-05T00:00+09:00` }],
        { now: at("YYYY-11-24T12:00+09:00") },
        options,
      ),
    ).toBe(`12/1 10:30〜${thisYear + 1}/1/5`);
    // 時差の違う日時も、プレビューの時刻帯に直す
    expect(unmetNote([{ kind: "core:period", start: at("YYYY-11-30T15:00Z") }], { now: at("YYYY-11-24T12:00+09:00") }, options)).toBe("12/1 から");
  });

  it("満たさなかった条件だけを「・」でつなぐ（満たした条件・評価しなかった条件は書かない）", () => {
    const when: Condition[] = [SP, { kind: "core:period", start: at("YYYY-12-01T00:00+09:00") }, { kind: "site:member" }];
    expect(unmetNote(when, { device: "pc", now }, options)).toBe("SP のみ・12/1 から");
    expect(unmetNote(when, { device: "sp", now, member: false }, options)).toBe("12/1 から・会員");
  });
});
