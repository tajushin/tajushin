import { baseKeymap, toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { EditorState, Plugin, TextSelection } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import type { InlineEditor, InlineEditorOptions, InlineEditorPlugin } from "../preview/inline";
import { clearFormatting, insertHardBreak } from "./commands";
import { marks, parseHtmlBlock, serializeHtmlBlock } from "./schema";
import { createToolbar, type ColorChoice } from "./toolbar";

// リッチテキストの形式 "html-block" を ProseMirror で編集する Part 編集 UI（CORE_DESIGN.md 13 章）。
// 形式の中身は schema.ts を参照

export { cssColorToHex, htmlBlockSchema, parseHtmlBlock, serializeHtmlBlock } from "./schema";
export type { ColorChoice } from "./toolbar";

/** 文字の色の基本色 */
export const DEFAULT_TEXT_COLORS: readonly ColorChoice[] = [
  { label: "黒", color: "#1f2328" },
  { label: "灰", color: "#6b7280" },
  { label: "赤", color: "#dc2626" },
  { label: "橙", color: "#ea580c" },
  { label: "黄", color: "#ca8a04" },
  { label: "緑", color: "#16a34a" },
  { label: "青", color: "#2563eb" },
  { label: "紫", color: "#9333ea" },
  { label: "桃", color: "#db2777" },
];

/** 背景色の基本色 */
export const DEFAULT_HIGHLIGHT_COLORS: readonly ColorChoice[] = [
  { label: "黄", color: "#fff176" },
  { label: "橙", color: "#ffcc80" },
  { label: "赤", color: "#ef9a9a" },
  { label: "桃", color: "#f8bbd0" },
  { label: "紫", color: "#d1c4e9" },
  { label: "青", color: "#90caf9" },
  { label: "水", color: "#b2ebf2" },
  { label: "緑", color: "#c5e1a5" },
  { label: "灰", color: "#e0e0e0" },
];

export interface HtmlBlockEditorOptions {
  /** 空のときに出す案内 */
  placeholder?: string;
  /** 文字の色の基本色。既定は DEFAULT_TEXT_COLORS */
  textColors?: readonly ColorChoice[];
  /** 背景色の基本色。既定は DEFAULT_HIGHLIGHT_COLORS */
  highlightColors?: readonly ColorChoice[];
}

/** "html-block" 形式のリッチテキストを編集するプラグイン。startPreviewAgent の editors に渡す */
export function createHtmlBlockEditor(options: HtmlBlockEditorOptions = {}): InlineEditorPlugin {
  const settings = {
    placeholder: options.placeholder ?? "テキストを入力",
    textColors: options.textColors ?? DEFAULT_TEXT_COLORS,
    highlightColors: options.highlightColors ?? DEFAULT_HIGHLIGHT_COLORS,
  };
  return {
    format: "html-block",
    mount: (element, mountOptions) => mountEditor(element, mountOptions, settings),
  };
}

function mountEditor(
  element: HTMLElement,
  options: InlineEditorOptions,
  settings: Required<HtmlBlockEditorOptions>,
): InlineEditor {
  const doc = element.ownerDocument;
  injectStyle(doc);
  let destroyed = false;
  const toolbar = createToolbar(doc, {
    view: () => view,
    textColors: settings.textColors,
    highlightColors: settings.highlightColors,
  });

  const plugins = [
    history(),
    keymap({
      "Mod-z": undo,
      "Shift-Mod-z": redo,
      "Mod-y": redo,
      "Mod-b": toggleMark(marks.strong),
      "Mod-i": toggleMark(marks.em),
      "Mod-\\": clearFormatting,
      "Mod-k": () => {
        toolbar.toggleLink();
        return true;
      },
      "Shift-Enter": insertHardBreak,
      Escape: () => {
        options.onExit();
        return true;
      },
    }),
    keymap(baseKeymap),
    placeholderPlugin(settings.placeholder),
    new Plugin({ view: () => ({ update: () => toolbar.update() }) }),
  ];

  const initial = parseHtmlBlock(options.value);
  const view: EditorView = new EditorView(
    { mount: element },
    {
      state: EditorState.create({ doc: initial, plugins, selection: TextSelection.atEnd(initial) }),
      attributes: { "data-tj-editing": "" },
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr));
        if (tr.docChanged) options.onChange(serializeHtmlBlock(view.state.doc));
      },
    },
  );

  if (options.at) {
    const hit = view.posAtCoords({ left: options.at.x, top: options.at.y });
    if (hit) {
      const selection = TextSelection.near(view.state.doc.resolve(hit.pos));
      view.dispatch(view.state.tr.setSelection(selection));
    }
  }
  view.focus();
  toolbar.update();

  // ── フォーカスがエディタとツールバーの外に出たら終わる（プレビューの外をクリックしたときも） ──

  function focusInside(): boolean {
    if (toolbar.pickerOpen()) return true;
    if (!doc.hasFocus()) return false;
    const active = doc.activeElement;
    return active !== null && (view.dom.contains(active) || active === toolbar.host);
  }
  const onFocusOut = (): void => {
    setTimeout(() => {
      if (!destroyed && !focusInside()) options.onExit();
    }, 0);
  };
  view.dom.addEventListener("focusout", onFocusOut);
  toolbar.host.addEventListener("focusout", onFocusOut);
  addEventListener("blur", onFocusOut);
  addEventListener("scroll", toolbar.place, { capture: true, passive: true });
  addEventListener("resize", toolbar.place);

  return {
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      view.dom.removeEventListener("focusout", onFocusOut);
      removeEventListener("blur", onFocusOut);
      removeEventListener("scroll", toolbar.place, { capture: true });
      removeEventListener("resize", toolbar.place);
      toolbar.destroy();
      view.destroy();
    },
  };
}

function placeholderPlugin(text: string): Plugin {
  return new Plugin({
    props: {
      decorations(state) {
        const first = state.doc.firstChild;
        if (state.doc.childCount !== 1 || !first || first.content.size !== 0) return null;
        return DecorationSet.create(state.doc, [
          Decoration.node(0, first.nodeSize, { class: "tj-placeholder", "data-placeholder": text }),
        ]);
      },
    },
  });
}

const STYLE_ID = "tajushin-richtext-style";

/** ProseMirror が要る最小限の CSS を、編集する文書に一度だけ足す（prosemirror-view/style/prosemirror.css から） */
function injectStyle(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .ProseMirror[data-tj-editing] {
      position: relative;
      word-wrap: break-word;
      white-space: pre-wrap;
      white-space: break-spaces;
      font-variant-ligatures: none;
      font-feature-settings: "liga" 0;
      outline: none;
      cursor: text;
    }
    .ProseMirror[data-tj-editing] .tj-placeholder::before {
      content: attr(data-placeholder);
      float: left;
      height: 0;
      pointer-events: none;
      opacity: 0.45;
    }
    .ProseMirror-hideselection *::selection { background: transparent; }
    .ProseMirror-hideselection { caret-color: transparent; }`;
  doc.head.append(style);
}
