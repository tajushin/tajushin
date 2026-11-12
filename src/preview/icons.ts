// ブロックの種類を表すアイコン（SVG の文字列）。プレビューの選択枠の名札と、Editor のインスペクタで使う。
// 色は currentColor、大きさは 1em なので、置いた場所の文字に合わせて描かれる

const svg = (body: string): string =>
  `<svg viewBox="0 0 16 16" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** 通常のブロック（利用者が追加・削除できる）。本文の入った四角 */
export const BLOCK_ICON = svg('<rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2"/><path d="M5 6h6M5 9.5h4"/>');

/** テンプレート固有ブロック（テンプレートが置き、追加・削除できない）。ヘッダーと段組みのあるレイアウト */
export const TEMPLATE_ICON = svg(
  '<rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2"/><path d="M2.25 6h11.5M7 6v7.75"/>',
);

/** ブロックの種類 */
export type BlockKind = "block" | "template";

export function blockIcon(kind: BlockKind): string {
  return kind === "template" ? TEMPLATE_ICON : BLOCK_ICON;
}
