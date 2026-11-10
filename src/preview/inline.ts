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
}

export interface InlineEditor {
  destroy(): void;
}

/**
 * プラグインがプレビューの文書に足す UI（ツールバーなど）の要素に付ける属性。
 * Agent はこの中のクリックやキー入力を横取りしない
 */
export const UI_ATTRIBUTE = "data-tajushin-ui";
