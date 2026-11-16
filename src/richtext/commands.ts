import { splitBlockAs } from "prosemirror-commands";
import type { Attrs, Mark, MarkType, Schema } from "prosemirror-model";
import type { Command, EditorState } from "prosemirror-state";
import type { TextAlign } from "../renderer/html";
import { alignAttr } from "./schema";

// 装飾（マーク）を読み書きする操作。形式ごとにスキーマが違うので、マークは state.schema から引く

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

/** 書式（太字・斜体・大きさ・色・背景色）。リンクは書式ではないので含めない */
const FORMAT_MARK_NAMES = ["strong", "em", "size", "color", "highlight"];

/** スキーマにある書式のマーク */
export function formatMarks(schema: Schema): MarkType[] {
  return FORMAT_MARK_NAMES.flatMap((name) => schema.marks[name] ?? []);
}

/** 選択範囲（カーソルだけのときは次に打つ文字）に書式があるか */
export function hasFormatting(state: EditorState): boolean {
  return formatMarks(state.schema).some((type) => markActive(state, type));
}

/** 書式を取り消す。リンクは残す */
export const clearFormatting: Command = (state, dispatch) => {
  if (!hasFormatting(state)) return false;
  const { from, to, empty } = state.selection;
  const tr = state.tr;
  for (const type of formatMarks(state.schema)) {
    if (empty) tr.removeStoredMark(type);
    else tr.removeMark(from, to, type);
  }
  dispatch?.(tr);
  return true;
};

export const insertHardBreak: Command = (state, dispatch) => {
  const type = state.schema.nodes.hard_break;
  if (!type) return false;
  dispatch?.(state.tr.replaceSelectionWith(type.create()).scrollIntoView());
  return true;
};

/** 選択範囲にかかるリンクの範囲。カーソルだけのときは、カーソルのあるリンク全体 */
export function linkRange(state: EditorState): { from: number; to: number } | null {
  const link = state.schema.marks.link;
  if (!link) return null;
  const { from, to, empty, $from } = state.selection;
  if (!empty) return state.doc.rangeHasMark(from, to, link) ? { from, to } : null;
  const mark = link.isInSet($from.marks());
  if (!mark) return null;
  // カーソルを含む、同じリンクが続く範囲を段落の中で探す
  const base = $from.start();
  let start = -1;
  let end = -1;
  let found: { from: number; to: number } | null = null;
  const close = (): void => {
    if (!found && start >= 0 && start <= from && from <= end) found = { from: start, to: end };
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
