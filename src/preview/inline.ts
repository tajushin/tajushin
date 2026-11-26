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

/** 編集画面でのプレビューの見え方（CORE_DESIGN.md 10.7） */
export interface PreviewView {
  /**
   * 編集画面がプレビューの iframe に掛けている倍率（1 が等倍）。プレビューの文書に置く UI（createUiHost）は、
   * この逆数で描いて、画面での大きさを倍率によらず同じにする。位置は、文書の座標に倍率を掛けた値で置く（UI の要素の中は、画面の px になる）
   */
  scale: number;
  /**
   * 編集画面の枠に見えている、横の範囲（文書の座標。getBoundingClientRect と同じ）。iframe が枠より広く、枠を横にスクロールして
   * 見ているときは、iframe の一部だけが見える。UI はこの中に置く
   */
  left: number;
  right: number;
}

/** 編集画面から受けた見え方。見えている範囲を受けていなければ、iframe の全体が見えているとみなす */
let view = { scale: 1, left: -Infinity, right: Infinity };
const viewListeners = new Set<(view: PreviewView) => void>();

/** 編集画面でのプレビューの見え方（倍率と、見えている横の範囲） */
export function previewView(): PreviewView {
  return { scale: view.scale, left: Math.max(0, view.left), right: Math.min(innerWidth, view.right) };
}

/** 見え方（previewView）が変わったら呼ぶ。外す関数を返す */
export function onPreviewView(listener: (view: PreviewView) => void): () => void {
  viewListeners.add(listener);
  return () => viewListeners.delete(listener);
}

/** 見え方を変える（Preview Agent が、編集画面から受けたときに呼ぶ） */
export function setPreviewView(next: { scale: number; left: number; right: number }): void {
  if (!(Number.isFinite(next.scale) && next.scale > 0) || !(next.left <= next.right)) return;
  if (next.scale === view.scale && next.left === view.left && next.right === view.right) return;
  view = { scale: next.scale, left: next.left, right: next.right };
  const current = previewView();
  for (const listener of viewListeners) listener(current);
}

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
