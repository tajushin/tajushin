import { baseKeymap, toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { Fragment, Slice, type Mark, type MarkType, type Node as PmNode } from "prosemirror-model";
import { EditorState, Plugin, TextSelection, type Command } from "prosemirror-state";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import type { InlineEditor, InlineEditorOptions, InlineEditorPlugin } from "../preview/inline";
import { STANDARD_TEXT_FORMATS, isRestricted, toggleAttrs, type ColorChoice, type TextFormat, type TextMark } from "../renderer/text-format";
import {
  canAlign,
  clearFormatting,
  hasMovableItems,
  insertHardBreak,
  moveItem,
  setAlign,
  splitKeepingAlign,
  textMarkOf,
} from "./commands";
import { editorFormatOf, plainTextFormat, type EditorFormat } from "./schema";
import { createToolbar, type Toolbar } from "./toolbar";

// リッチテキストを ProseMirror でその場で編集する Part 編集 UI（CORE_DESIGN.md 13 章）。
// 形式の宣言（tajushin/renderer の defineTextFormat）から、スキーマ・ツールバー・キーを作る（schema.ts・toolbar.ts）

export { cssColorToHex } from "./schema";
export { DEFAULT_HIGHLIGHT_COLORS, DEFAULT_TEXT_COLORS, type ColorChoice } from "../renderer/text-format";

export interface RichTextEditorOptions {
  /** 空のときに出す案内。既定は形式の宣言の placeholder */
  placeholder?: string;
  /** 文字の色のパレットの差し替え。好きな色を許す（custom）マークにだけ効く（許可リストは変わらないので） */
  textColors?: readonly ColorChoice[];
  /** 背景色のパレットの差し替え。好きな色を許すマークにだけ効く */
  highlightColors?: readonly ColorChoice[];
}

/**
 * 形式の宣言から、その形式をその場で編集するプラグインを作る。startPreviewAgent の editors に渡す。
 * 描き方と同じ宣言のオブジェクトを渡す（名前だけ同じ別の宣言だと、編集と描画で許すものが食い違う）
 */
export function createRichTextEditor(format: TextFormat, options: RichTextEditorOptions = {}): InlineEditorPlugin {
  const editorFormat = editorFormatOf(format);
  return { format: format.name, mount: (element, mountOptions) => mountEditor(element, editorFormat, mountOptions, options) };
}

/**
 * 装飾の無い文字列（string の props で inline: true のもの。ボタンのラベルなど）を編集するプラグイン。
 * 1 行で、Enter で編集を終える
 */
export function createPlainTextEditor(options: Pick<RichTextEditorOptions, "placeholder"> = {}): InlineEditorPlugin {
  return { format: plainTextFormat.name, mount: (element, mountOptions) => mountEditor(element, plainTextFormat, mountOptions, options) };
}

/** 標準の 4 形式（html-block・html-inline・html-list・html-dl）と、装飾の無い文字列の編集 UI をまとめて作る */
export function createRichTextEditors(options: Omit<RichTextEditorOptions, "placeholder"> = {}): InlineEditorPlugin[] {
  return [...STANDARD_TEXT_FORMATS.map((format) => createRichTextEditor(format, options)), createPlainTextEditor()];
}

function mountEditor(element: HTMLElement, format: EditorFormat, options: InlineEditorOptions, settings: RichTextEditorOptions): InlineEditor {
  const doc = element.ownerDocument;
  const { schema } = format;
  const allowed = options.capabilities;
  injectStyle(doc);
  let destroyed = false;

  /** 利用者がその装飾を付け外しできるか（宣言のマークの capabilities） */
  const canEdit = (type: MarkType): boolean => !isRestricted(textMarkOf(type.spec)?.capabilities, allowed);
  const canEditAttribute = (mark: TextMark, name: string): boolean => !isRestricted(mark.attributes?.[name]?.capabilities, allowed);
  const marks = Object.values(schema.marks).flatMap((type) => {
    const mark = textMarkOf(type.spec);
    return mark ? [{ mark, type }] : [];
  });

  // 装飾の無い形式（text）にはツールバーを出さない
  const toolbar: Toolbar | null =
    format.declaration && (marks.length > 0 || canAlign(schema) || hasMovableItems(schema))
      ? createToolbar(doc, {
          view: () => view,
          schema,
          element,
          canEdit,
          canEditAttribute,
          anchors: () => options.anchors(),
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
    "Mod-b": () => true,
    "Mod-i": () => true,
    "Mod-u": () => true,
    Escape: exit,
  };
  for (const { mark, type } of marks) {
    if (mark.control.kind === "toggle" && mark.control.key) {
      keys[mark.control.key] = canEdit(type) ? toggleMark(type, toggleAttrs(mark)) : () => true;
    }
  }
  if (toolbar) {
    keys["Mod-\\"] = clearFormatting(canEdit);
    if (marks.some(({ mark, type }) => mark.control.kind === "link" && canEdit(type))) {
      keys["Mod-k"] = () => {
        toolbar.openLink();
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
    placeholderPlugin(settings.placeholder ?? format.placeholder, format.placeholders),
    ...(toolbar ? [new Plugin({ view: () => ({ update: () => toolbar.update() }) })] : []),
  ];

  const initial = format.parse(options.value);
  const view: EditorView = new EditorView(
    { mount: element },
    {
      state: EditorState.create({ doc: initial, plugins, selection: TextSelection.atEnd(initial) }),
      attributes: { "data-tj-editing": "" },
      // コピーは値と同じ形で書き出す（編集中の表示には、公開でだけ出す属性が無いため）
      clipboardSerializer: format.clipboard,
      // 貼り付けでは、利用者に許されていない装飾・属性を読まない（気付かないうちに増やして、保存で断られないように）
      transformPasted: allowed === undefined ? undefined : (slice) => withoutRestricted(slice, allowed),
      // 装飾の無い形式には文字だけを貼り付ける。複数行は 1 行につなぐ
      handlePaste: format.declaration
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

/** 貼り付ける中身から、利用者に許されていない装飾（と、属性の値）を除く */
function withoutRestricted(slice: Slice, allowed: readonly string[]): Slice {
  const filter = (marks: readonly Mark[]): Mark[] =>
    marks.flatMap((m) => {
      const mark = textMarkOf(m.type.spec);
      if (!mark) return [m];
      if (isRestricted(mark.capabilities, allowed)) return [];
      let attrs: Record<string, unknown> | null = null;
      for (const [name, rule] of Object.entries(mark.attributes ?? {})) {
        if (m.attrs[name] == null || !isRestricted(rule.capabilities, allowed)) continue;
        if (rule.required) return [];
        attrs ??= { ...m.attrs };
        attrs[name] = null;
      }
      return [attrs ? m.type.create(attrs) : m];
    });
  const map = (fragment: Fragment): Fragment => {
    const nodes: PmNode[] = [];
    fragment.forEach((node) => {
      const copy = node.isText ? node : node.copy(map(node.content));
      nodes.push(copy.mark(filter(node.marks)));
    });
    return Fragment.from(nodes);
  };
  return new Slice(map(slice.content), slice.openStart, slice.openEnd);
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
