// Part 編集 UI の契約（CORE_DESIGN.md 13 章）。
// props の値の形式（richText の format）ごとに、その場で編集する UI をプラグインとして Preview Agent に登録する

export interface InlineEditorPlugin {
  /** 受け持つ値の形式（例: "html-block"） */
  format: string;
  /**
   * element を編集できる状態にする。element は Renderer が editableProp() を付けて描いた要素で、
   * 中身はプラグインが自由に差し替えてよい（編集を終えると Agent が描き直す）
   */
  mount(element: HTMLElement, options: InlineEditorOptions): InlineEditor;
}

export interface InlineEditorOptions {
  /** 編集を始めるときの値 */
  value: string;
  /** カーソルを置く位置（クリックした座標）。無ければ末尾に置く */
  at?: { x: number; y: number };
  /** 値が変わるたびに呼ぶ */
  onChange(value: string): void;
  /** 編集を終えたいとき（フォーカスが外れた・Esc など）に呼ぶ。Agent が destroy() する */
  onExit(): void;
  /** 編集している Node（の ID・型）と props のキー */
  target: { id: string; type: string; prop: string };
  /**
   * ページ内リンクの候補。描いたページの、id を持つ要素（と、それを含むブロックの名札）。
   * 呼んだときの DOM から集める
   */
  anchors(): InlineAnchor[];
  /** 利用者に許した capabilities（mountEditor の allowedCapabilities）。undefined はすべて許す */
  capabilities?: readonly string[];
}

/** ページ内リンクの候補 1 つ */
export interface InlineAnchor {
  /** 要素の id（リンク先は "#" + id） */
  id: string;
  /** 候補に出す名前（要素の文字と、それを含むブロックの名札） */
  label: string;
}

export interface InlineEditor {
  destroy(): void;
}

/**
 * プラグインがプレビューの文書に足す UI（ツールバーなど）の要素に付ける属性。
 * Agent はこの中のクリックやキー入力を横取りしない
 */
export const UI_ATTRIBUTE = "data-tajushin-ui";

/**
 * プレビューの文書に、tajushin の UI（Overlay・ツールバーなど）を置く要素を作る。
 * サイトの CSS が届かないよう Shadow DOM に入れ、<body> の外（<html> の直下）に、いちばん手前に置く。
 * UI_ATTRIBUTE を付けるので、Agent は中のクリックやキー入力を横取りしない
 */
export function createUiHost(
  doc: Document,
  tag: string,
  options: { css: string; html: string; style?: string },
): { host: HTMLElement; shadow: ShadowRoot } {
  const host = doc.createElement(tag);
  host.setAttribute(UI_ATTRIBUTE, "");
  host.style.cssText = `position:fixed;left:0;top:0;z-index:2147483647;display:block;${options.style ?? ""}`;
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${options.css}</style>${options.html}`;
  doc.documentElement.append(host);
  return { host, shadow };
}
