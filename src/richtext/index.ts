import { baseKeymap, toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import type { Node as PmNode } from "prosemirror-model";
import { EditorState, Plugin, TextSelection, type Command } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import type { InlineEditor, InlineEditorOptions, InlineEditorPlugin } from "../preview/inline";
import {
  canAlign,
  clearFormatting,
  formatMarks,
  hasMovableItems,
  insertHardBreak,
  moveItem,
  setAlign,
  splitKeepingAlign,
} from "./commands";
import { htmlBlockFormat, htmlDlFormat, htmlInlineFormat, htmlListFormat, plainTextFormat, type TextFormat } from "./schema";
import { createToolbar, type ColorChoice, type Toolbar } from "./toolbar";

// リッチテキストを ProseMirror でその場で編集する Part 編集 UI（CORE_DESIGN.md 13 章）。
// 形式（html-block・html-inline・html-list・html-dl・text）の中身は schema.ts を参照

export {
  cssColorToHex,
  htmlBlockFormat,
  htmlDlFormat,
  htmlInlineFormat,
  htmlListFormat,
  plainTextFormat,
  type TextFormat,
} from "./schema";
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

export interface RichTextEditorOptions {
  /** 空のときに出す案内 */
  placeholder?: string;
  /** 文字の色の基本色。既定は DEFAULT_TEXT_COLORS */
  textColors?: readonly ColorChoice[];
  /** 背景色の基本色。既定は DEFAULT_HIGHLIGHT_COLORS */
  highlightColors?: readonly ColorChoice[];
}

/**
 * "html-block" 形式（段落のある本文）を編集するプラグイン。startPreviewAgent の editors に渡す。
 * 太字・斜体・大きさ・色・背景色・リンクを付け、段落ごとに左詰め・中央・右詰めに揃えられる。Enter で段落を分ける
 */
export function createHtmlBlockEditor(options: RichTextEditorOptions = {}): InlineEditorPlugin {
  return createEditorPlugin(htmlBlockFormat, { placeholder: "テキストを入力", ...options });
}

/**
 * "html-inline" 形式（見出しなど、段落の無い 1 つの文）を編集するプラグイン。
 * 太字・斜体・色・背景色を付け（大きさとリンクは無い）、行ごとに揃えられる。Shift+Enter で改行し、Enter で編集を終える
 */
export function createHtmlInlineEditor(options: RichTextEditorOptions = {}): InlineEditorPlugin {
  return createEditorPlugin(htmlInlineFormat, { placeholder: "見出しを入力", ...options });
}

/**
 * "html-list" 形式（リストの項目の並び）を編集するプラグイン。項目の中は html-block の段落と同じ装飾を付けられる。
 * Enter で項目を分け（足し）、項目の先頭の Backspace で前の項目とつなぐ（空の項目は消える）。
 * Alt+↑・Alt+↓ とツールバーのボタンで、項目を並べ替える。Shift+Enter で項目の中で改行する
 */
export function createHtmlListEditor(options: RichTextEditorOptions = {}): InlineEditorPlugin {
  return createEditorPlugin(htmlListFormat, { placeholder: "項目を入力", ...options });
}

/**
 * "html-dl" 形式（説明リストの、用語と説明の組の並び）を編集するプラグイン。用語・説明の中は html-block の段落と同じ装飾を付けられる。
 * 用語で Enter を押すと説明へ移り（無ければ足し）、説明で Enter を押すと説明を足す。空の説明で Enter を押すと次の組を足す。
 * 空の用語の先頭で Backspace を押すと組ごと消える。Alt+↑・Alt+↓ とツールバーのボタンで、用語にカーソルがあれば組ごと、
 * 説明にカーソルがあれば同じ組の中で並べ替える。用語が空の組は、編集を終えると消える
 */
export function createHtmlDlEditor(options: RichTextEditorOptions = {}): InlineEditorPlugin {
  return createEditorPlugin(htmlDlFormat, options);
}

/**
 * 装飾の無い文字列（string の props で inline: true のもの。ボタンのラベルなど）を編集するプラグイン。
 * 1 行で、Enter で編集を終える
 */
export function createPlainTextEditor(options: Pick<RichTextEditorOptions, "placeholder"> = {}): InlineEditorPlugin {
  return createEditorPlugin(plainTextFormat, { placeholder: "文字を入力", ...options });
}

/** 上の 5 つをまとめて作る。案内はそれぞれの既定のものにする */
export function createRichTextEditors(options: Omit<RichTextEditorOptions, "placeholder"> = {}): InlineEditorPlugin[] {
  return [
    createHtmlBlockEditor(options),
    createHtmlInlineEditor(options),
    createHtmlListEditor(options),
    createHtmlDlEditor(options),
    createPlainTextEditor(),
  ];
}

function createEditorPlugin(format: TextFormat, options: RichTextEditorOptions): InlineEditorPlugin {
  const settings: Required<RichTextEditorOptions> = {
    placeholder: options.placeholder ?? "",
    textColors: options.textColors ?? DEFAULT_TEXT_COLORS,
    highlightColors: options.highlightColors ?? DEFAULT_HIGHLIGHT_COLORS,
  };
  return {
    format: format.name,
    mount: (element, mountOptions) => mountEditor(element, format, mountOptions, settings),
  };
}

function mountEditor(
  element: HTMLElement,
  format: TextFormat,
  options: InlineEditorOptions,
  settings: Required<RichTextEditorOptions>,
): InlineEditor {
  const doc = element.ownerDocument;
  const { schema } = format;
  const m = schema.marks;
  injectStyle(doc);
  let destroyed = false;
  // 装飾が無い形式（text）にはツールバーを出さない
  const toolbar: Toolbar | null =
    formatMarks(schema).length > 0
      ? createToolbar(doc, {
          view: () => view,
          schema,
          textColors: settings.textColors,
          highlightColors: settings.highlightColors,
        })
      : null;

  const exit: Command = () => {
    options.onExit();
    return true;
  };
  const keys: Record<string, Command> = {
    "Mod-z": undo,
    "Shift-Mod-z": redo,
    "Mod-y": redo,
    // その形式に無い装飾は、ブラウザ本来の動作（<b> を入れるなど）もさせない
    "Mod-b": m.strong ? toggleMark(m.strong) : () => true,
    "Mod-i": m.em ? toggleMark(m.em) : () => true,
    "Mod-u": () => true,
    Escape: exit,
  };
  if (toolbar) {
    keys["Mod-\\"] = clearFormatting;
    if (m.link) {
      keys["Mod-k"] = () => {
        toolbar.toggleLink();
        return true;
      };
    }
  }
  if (canAlign(schema)) {
    keys["Shift-Mod-l"] = setAlign("left");
    keys["Shift-Mod-e"] = setAlign("center");
    keys["Shift-Mod-r"] = setAlign("right");
  }
  if (hasMovableItems(schema)) {
    keys["Alt-ArrowUp"] = moveItem(-1);
    keys["Alt-ArrowDown"] = moveItem(1);
  }
  const enterKeys = { split: splitKeepingAlign, break: insertHardBreak, exit };
  keys.Enter = typeof format.enter === "function" ? format.enter : enterKeys[format.enter];
  keys["Shift-Enter"] = enterKeys[format.shiftEnter];
  if (format.backspace) keys.Backspace = format.backspace;

  const plugins = [
    history(),
    keymap(keys),
    keymap(baseKeymap),
    placeholderPlugin(settings.placeholder, format.placeholders),
    ...(toolbar ? [new Plugin({ view: () => ({ update: () => toolbar.update() }) })] : []),
  ];

  const initial = format.parse(options.value);
  const view: EditorView = new EditorView(
    { mount: element },
    {
      state: EditorState.create({ doc: initial, plugins, selection: TextSelection.atEnd(initial) }),
      attributes: { "data-tj-editing": "" },
      // 装飾の無い形式には文字だけを貼り付ける。複数行は 1 行につなぐ
      handlePaste: toolbar
        ? undefined
        : (pasteView, event) => {
            const text = event.clipboardData?.getData("text/plain").replace(/\s*[\r\n]+\s*/g, " ") ?? "";
            if (text) pasteView.dispatch(pasteView.state.tr.insertText(text).scrollIntoView());
            return true;
          },
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr));
        if (tr.docChanged) options.onChange(format.serialize(view.state.doc));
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
  toolbar?.update();

  // ── フォーカスがエディタとツールバーの外に出たら終わる（プレビューの外をクリックしたときも） ──

  function focusInside(): boolean {
    if (toolbar?.pickerOpen()) return true;
    if (!doc.hasFocus()) return false;
    const active = doc.activeElement;
    return active !== null && (view.dom.contains(active) || active === toolbar?.host);
  }
  const onFocusOut = (): void => {
    setTimeout(() => {
      if (!destroyed && !focusInside()) options.onExit();
    }, 0);
  };
  view.dom.addEventListener("focusout", onFocusOut);
  toolbar?.host.addEventListener("focusout", onFocusOut);
  addEventListener("blur", onFocusOut);
  if (toolbar) {
    addEventListener("scroll", toolbar.place, { capture: true, passive: true });
    addEventListener("resize", toolbar.place);
  }

  return {
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      view.dom.removeEventListener("focusout", onFocusOut);
      removeEventListener("blur", onFocusOut);
      if (toolbar) {
        removeEventListener("scroll", toolbar.place, { capture: true });
        removeEventListener("resize", toolbar.place);
        toolbar.destroy();
      }
      view.destroy();
    },
  };
}

/** 空の要素に案内を出す属性 */
function placeholderAttrs(label: string): Record<string, string> {
  return { class: "tj-placeholder", "data-placeholder": label };
}

function placeholderPlugin(text: string, placeholders: Readonly<Record<string, string>> | undefined): Plugin {
  // ノードごとの案内（説明リストの用語・説明）。空のものすべてに出す。文書が変わったときだけ作り直す
  if (placeholders) {
    const build = (doc: PmNode): DecorationSet => {
      const found: Decoration[] = [];
      doc.descendants((node, pos) => {
        const label = placeholders[node.type.name];
        if (label !== undefined && node.content.size === 0) found.push(Decoration.node(pos, pos + node.nodeSize, placeholderAttrs(label)));
        return !node.isTextblock;
      });
      return DecorationSet.create(doc, found);
    };
    const plugin: Plugin<DecorationSet> = new Plugin({
      state: { init: (_config, state) => build(state.doc), apply: (tr, set) => (tr.docChanged ? build(tr.doc) : set) },
      props: { decorations: (state) => plugin.getState(state) },
    });
    return plugin;
  }
  return new Plugin({
    props: {
      // 段落の無い形式では、編集している要素そのものに案内を出す
      attributes(state): Record<string, string> {
        return state.doc.isTextblock && state.doc.content.size === 0 ? placeholderAttrs(text) : {};
      },
      decorations(state) {
        if (state.doc.isTextblock) return null;
        const first = state.doc.firstChild;
        if (state.doc.childCount !== 1 || !first || first.content.size !== 0) return null;
        return DecorationSet.create(state.doc, [Decoration.node(0, first.nodeSize, placeholderAttrs(text))]);
      },
    },
  });
}

const STYLE_ID = "tajushin-richtext-style";

/**
 * ProseMirror が要る最小限の CSS を、編集する文書に一度だけ足す（prosemirror-view/style/prosemirror.css から）。
 * position だけは :where() で詳細度を 0 にし、サイトの CSS（線に重ねる見出しの position: absolute など）を
 * 上書きしない（編集を始めたとたんに要素の位置が変わらないように）。ほかの指定は ProseMirror が要るので、サイトの CSS より優先する
 */
function injectStyle(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    :where(.ProseMirror[data-tj-editing]) { position: relative; }
    .ProseMirror[data-tj-editing] {
      word-wrap: break-word;
      white-space: pre-wrap;
      white-space: break-spaces;
      font-variant-ligatures: none;
      font-feature-settings: "liga" 0;
      outline: none;
      cursor: text;
    }
    .ProseMirror[data-tj-editing] .tj-placeholder::before,
    .ProseMirror[data-tj-editing].tj-placeholder::before {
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
