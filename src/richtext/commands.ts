import { joinBackward, splitBlock, splitBlockAs } from "prosemirror-commands";
import { Fragment, type Attrs, type Mark, type MarkSpec, type MarkType, type Schema } from "prosemirror-model";
import { TextSelection, type Command, type EditorState } from "prosemirror-state";
import type { TextAlign } from "../renderer/html";
import type { TextMark } from "../renderer/text-format";

// 装飾（マーク）を読み書きする操作。形式ごとにスキーマが違うので、マークは state.schema から引く

/** ProseMirror のマークの spec に入れた、形式の宣言のマーク（schema.ts が入れる） */
export function textMarkOf(spec: MarkSpec): TextMark | undefined {
  return (spec as MarkSpec & { textMark?: TextMark }).textMark;
}

/** 選択範囲にそのマークがあるか。カーソルだけのときは、次に打つ文字に付くか */
export function markActive(state: EditorState, type: MarkType): boolean {
  return markAt(state, type) !== null;
}

/** 選択範囲で最初に見つかったそのマーク（色などの属性を読むため）。カーソルだけのときは、次に打つ文字に付くもの */
export function markAt(state: EditorState, type: MarkType): Mark | null {
  const { from, to, empty, $from } = state.selection;
  if (empty) return type.isInSet(state.storedMarks ?? $from.marks()) ?? null;
  let found: Mark | null = null;
  state.doc.nodesBetween(from, to, (node) => {
    if (!found && node.isInline) found = type.isInSet(node.marks) ?? null;
    return !found;
  });
  return found;
}

/**
 * 選択範囲のマークを attrs のものに付け替える。attrs が null なら外す。
 * カーソルだけのときは、次に打つ文字に付ける（外す）
 */
export function setMark(type: MarkType, attrs: Attrs | null): Command {
  return (state, dispatch) => {
    const { from, to, empty } = state.selection;
    const tr = state.tr;
    if (empty) {
      if (attrs) tr.addStoredMark(type.create(attrs));
      else tr.removeStoredMark(type);
    } else {
      tr.removeMark(from, to, type);
      if (attrs) tr.addMark(from, to, type.create(attrs));
    }
    dispatch?.(tr);
    return true;
  };
}

/** 書式のマーク（リンク以外）。canEdit が false のもの（利用者に許されていない装飾）は除く */
function formatMarks(schema: Schema, canEdit: (type: MarkType) => boolean): MarkType[] {
  return Object.values(schema.marks).filter((type) => textMarkOf(type.spec)?.control.kind !== "link" && canEdit(type));
}

/** 選択範囲（カーソルだけのときは次に打つ文字）に、取り消せる書式があるか */
export function hasFormatting(state: EditorState, canEdit: (type: MarkType) => boolean): boolean {
  return formatMarks(state.schema, canEdit).some((type) => markActive(state, type));
}

/** 書式を取り消す。リンクと、利用者に許されていない装飾は残す */
export function clearFormatting(canEdit: (type: MarkType) => boolean): Command {
  return (state, dispatch) => {
    if (!hasFormatting(state, canEdit)) return false;
    const { from, to, empty } = state.selection;
    const tr = state.tr;
    for (const type of formatMarks(state.schema, canEdit)) {
      if (empty) tr.removeStoredMark(type);
      else tr.removeMark(from, to, type);
    }
    dispatch?.(tr);
    return true;
  };
}

export const insertHardBreak: Command = (state, dispatch) => {
  const type = state.schema.nodes.hard_break;
  if (!type) return false;
  dispatch?.(state.tr.replaceSelectionWith(type.create()).scrollIntoView());
  return true;
};

/**
 * 選択範囲にかかるリンク（link のマーク）の範囲と、そのマーク（範囲の中で最初に見つかったもの）。
 * カーソルだけのときは、カーソルのあるリンク全体
 */
export function linkRange(state: EditorState, link: MarkType): { from: number; to: number; mark: Mark } | null {
  const { from, to, empty, $from } = state.selection;
  if (!empty) {
    const found = markAt(state, link);
    return found ? { from, to, mark: found } : null;
  }
  const mark = link.isInSet($from.marks());
  if (!mark) return null;
  // カーソルを含む、同じリンクが続く範囲を段落の中で探す
  const base = $from.start();
  let start = -1;
  let end = -1;
  let found: { from: number; to: number; mark: Mark } | null = null;
  const close = (): void => {
    if (!found && start >= 0 && start <= from && from <= end) found = { from: start, to: end, mark };
    start = -1;
  };
  $from.parent.forEach((child, offset) => {
    if (mark.isInSet(child.marks)) {
      if (start < 0) start = base + offset;
      end = base + offset + child.nodeSize;
    } else {
      close();
    }
  });
  close();
  return found;
}

// ── 行の揃え（段落・行のノードの attrs.align。左詰めは null） ──

/** 揃えを attrs.align の値にする（左詰めは既定なので null）。スキーマ（schema.ts）も使う */
export function alignAttr(align: TextAlign | null): TextAlign | null {
  return align === "left" ? null : align;
}

/** その形式で行を揃えられるか（揃えを持つノードがあるか） */
export function canAlign(schema: Schema): boolean {
  return Object.values(schema.nodes).some((type) => type.spec.attrs?.align !== undefined);
}

/** カーソルのある段落・行の揃え */
export function currentAlign(state: EditorState): TextAlign {
  return (state.selection.$from.parent.attrs.align as TextAlign | null | undefined) ?? "left";
}

/** 選択範囲にかかる段落・行を揃える */
export function setAlign(align: TextAlign): Command {
  return (state, dispatch) => {
    const value = alignAttr(align);
    const { from, to } = state.selection;
    const tr = state.tr;
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isTextblock) return true;
      if (node.type.spec.attrs?.align !== undefined && node.attrs.align !== value) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, align: value });
      }
      return false;
    });
    // 揃えが変わらなくても true を返す（Ctrl+Shift+R などをブラウザに渡さない）
    if (tr.docChanged) dispatch?.(tr);
    return true;
  };
}

/** 段落・行を分ける。分けた後ろも同じ揃えにする */
export const splitKeepingAlign: Command = splitBlockAs((node) => ({ type: node.type, attrs: node.attrs }));

// ── 項目を動かす（html-list の項目、html-dl の組と説明） ──

/** 動かせる単位の名前（ツールバーのボタンの説明に使う） */
const MOVABLE_LABELS: Record<string, string> = { list_item: "項目", term: "用語", description: "説明" };

/**
 * カーソルのある、動かせる単位。深さ（depth）と、親の中での位置（index）と、入れ替えてよい位置の範囲。
 *   list_item … 項目
 *   term      … 組（用語にカーソルがあれば、組ごと動かす）
 *   description … 説明（同じ組の中の説明の間だけ。用語の前には出さない）
 */
function movable(state: EditorState): { depth: number; index: number; min: number; max: number; label: string } | null {
  const { $from } = state.selection;
  const name = $from.parent.type.name;
  const label = MOVABLE_LABELS[name];
  if (label === undefined) return null;
  if (name === "description") return { depth: 2, index: $from.index(1), min: 1, max: $from.node(1).childCount - 1, label };
  return { depth: 1, index: $from.index(0), min: 0, max: state.doc.childCount - 1, label };
}

/** その形式が、動かせる単位（項目・用語・説明）を持つか */
export function hasMovableItems(schema: Schema): boolean {
  return Object.keys(MOVABLE_LABELS).some((name) => schema.nodes[name] !== undefined);
}

/** 単位を、前（-1）・後ろ（1）と入れ替えられるか */
function canMove(unit: { index: number; min: number; max: number }, dir: -1 | 1): boolean {
  return unit.index + dir >= unit.min && unit.index + dir <= unit.max;
}

/** カーソルのある、動かせる単位の名前（項目・用語・説明）と、前・後ろと入れ替えられるか。動かせる単位が無ければ null */
export function movableItem(state: EditorState): { label: string; up: boolean; down: boolean } | null {
  const unit = movable(state);
  return unit && { label: unit.label, up: canMove(unit, -1), down: canMove(unit, 1) };
}

/**
 * カーソルのある単位を、前（-1）・後ろ（1）と入れ替える。カーソル（選択）は単位の中の同じ位置に保つ。
 * 端では何もしないが、キーはブラウザに渡さない（true を返す）
 */
export function moveItem(dir: -1 | 1): Command {
  return (state, dispatch) => {
    const unit = movable(state);
    if (!unit) return false;
    if (!canMove(unit, dir)) return true;
    const { $from, from, to } = state.selection;
    const container = $from.node(unit.depth - 1);
    const item = container.child(unit.index);
    const other = container.child(unit.index + dir);
    const itemStart = $from.before(unit.depth);
    // 入れ替える 2 つの範囲
    const start = dir < 0 ? itemStart - other.nodeSize : itemStart;
    const end = start + item.nodeSize + other.nodeSize;
    const tr = state.tr.replaceWith(start, end, Fragment.from(dir < 0 ? [item, other] : [other, item]));
    // 動かした単位の中の、同じ位置に選択を置き直す（単位をまたぐ選択は、単位の中に収める）
    const movedStart = dir < 0 ? start : start + other.nodeSize;
    const inside = (pos: number) => tr.doc.resolve(movedStart + Math.min(Math.max(pos - itemStart, 1), item.nodeSize - 1));
    tr.setSelection(TextSelection.between(inside(from), inside(to)));
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

// ── 説明リスト（html-dl）の Enter・Backspace ──

/** 空の組（空の用語だけ） */
function emptyGroup(schema: Schema) {
  return schema.nodes.group!.create(null, schema.nodes.term!.create());
}

/**
 * Enter。用語では最初の説明へ移る（無ければ足す）。説明では説明を分ける（足す）。
 * 空の説明では、その説明を消して次の組（空の用語）を足す
 */
export const dlEnter: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.parent.type.name === "term") {
    const termEnd = $from.after(2);
    const tr = state.tr;
    if ($from.node(1).childCount === 1) tr.insert(termEnd, state.schema.nodes.description!.create());
    tr.setSelection(TextSelection.create(tr.doc, termEnd + 1));
    dispatch?.(tr.scrollIntoView());
    return true;
  }
  if ($from.parent.type.name !== "description") return false;
  if ($from.parent.content.size > 0) return splitBlock(state, dispatch);
  const start = $from.before(2);
  const tr = state.tr.delete(start, $from.after(2));
  const at = tr.mapping.map($from.after(1));
  tr.insert(at, emptyGroup(state.schema));
  tr.setSelection(TextSelection.create(tr.doc, at + 2));
  dispatch?.(tr.scrollIntoView());
  return true;
};

/**
 * 先頭での Backspace。空の用語では組ごと消す（説明も消える）。空でない用語では何もしない（前の組とつながない）。
 * 空の説明はその説明を消し、空でない説明は前の説明（最初の説明なら用語）とつなぐ
 */
export const dlBackspace: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0) return false;
  const name = $from.parent.type.name;
  if (name === "term") {
    if ($from.parent.content.size > 0) return true;
    const tr = state.tr;
    if (state.doc.childCount === 1) {
      // 最後の組は消さず、空の組にする（組は 1 つ以上要る）
      tr.replaceWith(0, state.doc.content.size, emptyGroup(state.schema));
      tr.setSelection(TextSelection.create(tr.doc, 2));
    } else {
      const start = $from.before(1);
      tr.delete(start, $from.after(1));
      tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(start, tr.doc.content.size)), -1));
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  }
  if (name !== "description") return false;
  if ($from.parent.content.size > 0) return joinBackward(state, dispatch);
  const start = $from.before(2);
  const tr = state.tr.delete(start, $from.after(2));
  tr.setSelection(TextSelection.near(tr.doc.resolve(start), -1));
  dispatch?.(tr.scrollIntoView());
  return true;
};
