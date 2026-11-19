import { defineType } from "../../core/index";
import { sanitizeHtml } from "../../renderer/html";
import { HTML_DL, HTML_LIST } from "../../renderer/text-format";
import { marginProps } from "../shared/margin";

/**
 * リスト。種類は箇条書き・番号付き・説明（用語と説明。dl）。
 * 箇条書き・番号付きは項目の並びを items（html-list）で、説明は用語と説明の組の並びを entries（html-dl）で持ち、
 * どちらもプレビューで直接編集する。項目・用語・説明の追加・削除・並べ替えも、その場の編集の中で行う。
 * 種類を変えると、項目と用語を相互に写す（説明から変えるときは説明が消えるので、Editor が確かめる）
 */
export const list = defineType({
  type: "tajushin:list",
  version: 1,
  groups: ["block"],
  props: {
    marker: {
      kind: "enum",
      label: "種類",
      options: [
        { value: "ul", label: "箇条書き（・）" },
        { value: "ol", label: "番号付き（1. 2. 3.）" },
        { value: "dl", label: "説明（用語と説明）" },
      ],
      default: "ul",
    },
    // 項目（li）の並び。項目の中は本文の段落と同じ装飾（太字・斜体・大きさ・色・背景色・リンク・揃え）を持てる
    items: {
      kind: "richText",
      format: "html-list",
      label: "項目",
      default: "<li>項目 1</li><li>項目 2</li><li>項目 3</li>",
      hint: "Enter で項目を足し、項目の先頭で Backspace を押すと前の項目とつながります（空の項目は消えます）。Alt+↑・Alt+↓ かツールバーの ↑↓ で並べ替えます。",
      visibleWhen: { marker: { in: ["ul", "ol"] } },
    },
    // 用語（dt）と説明（dd）の組（div）の並び。用語・説明の中は本文の段落と同じ装飾を持てる（揃えは無い）
    entries: {
      kind: "richText",
      format: "html-dl",
      label: "用語と説明",
      default: "",
      hint: "用語で Enter を押すと説明へ移り、説明で Enter を押すと説明を足します。空の説明で Enter を押すと次の用語を足します。Alt+↑・Alt+↓ かツールバーの ↑↓ で、用語なら組ごと、説明なら同じ用語の中で並べ替えます。用語を空にすると、編集を終えたときに説明ごと消えます。",
      visibleWhen: { marker: { in: ["dl"] } },
    },
    layout: {
      kind: "enum",
      label: "レイアウト",
      options: [
        { value: "stacked", label: "用語の下に説明" },
        { value: "side", label: "用語の横に説明" },
      ],
      default: "stacked",
      visibleWhen: { marker: { in: ["dl"] } },
    },
    termWidth: {
      kind: "number",
      label: "用語の幅",
      default: 30,
      min: 10,
      max: 60,
      step: 5,
      unit: "%",
      slider: true,
      hint: "狭い画面（600px 以下）では、用語の下に説明を並べます。",
      visibleWhen: { marker: { in: ["dl"] }, layout: { in: ["side"] } },
    },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "リスト" },
  adjust(prev, next) {
    const wasDl = prev.marker === "dl";
    const isDl = next.marker === "dl";
    if (wasDl === isDl) return null;
    // 項目 → 用語（説明は無い組にする）
    if (isDl) return { set: { entries: itemsToEntries(String(next.items ?? "")), items: "" } };
    // 用語 → 項目。説明は消える
    const { items, dropped } = entriesToItems(String(prev.entries ?? ""));
    const set = { items, entries: "" };
    return dropped > 0 ? { set, confirm: `説明（${dropped} 件）が消え、用語が項目になります。` } : { set };
  },
});

// 値の変換は、許したタグだけに絞った HTML（sanitizeHtml）の上で行う。閉じ忘れは閉じられ、li・dt・dd は入れ子にならないので、
// 要素の中身を正規表現で取り出せる（DOM を使わないので、サーバでも動く）

/** html-list の値（li の並び）を、各項目を用語にした html-dl の値にする */
function itemsToEntries(items: string): string {
  return contents(sanitizeHtml(items, HTML_LIST), "li").map((item) => `<div><dt>${item}</dt></div>`).join("");
}

/** html-dl の値の用語を項目にした html-list の値と、消える（中身のある）説明の数 */
function entriesToItems(entries: string): { items: string; dropped: number } {
  const clean = sanitizeHtml(entries, HTML_DL);
  const items = contents(clean, "dt").map((term) => `<li>${term}</li>`).join("");
  const dropped = contents(clean, "dd").filter((text) => text.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() !== "").length;
  return { items, dropped };
}

/** tag の要素の中身（HTML）を、出てくる順に */
function contents(html: string, tag: "li" | "dt" | "dd"): string[] {
  return [...html.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g"))].map((m) => m[1]!);
}
