// アイコン（SVG の文字列）。プレビューの選択枠の名札・ブロック用のツールバーと、Editor のインスペクタ・ブロック操作で使う。
// 色は currentColor

/**
 * 16×16 の線のアイコン（SVG の文字列）。Editor のボタン・リッチテキストのツールバーのアイコンも、これで描く。
 * size は width・height（既定は 1em。置いた場所の文字に合わせる）
 */
export function strokeIcon(body: string, { strokeWidth = 1.5, size = "1em" }: { strokeWidth?: number; size?: string } = {}): string {
  return `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** 通常のブロック（利用者が追加・削除できる）。本文の入った四角 */
export const BLOCK_ICON = strokeIcon('<rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2"/><path d="M5 6h6M5 9.5h4"/>');

/** テンプレート固有ブロック（テンプレートが置き、追加・削除できない）。ヘッダーと段組みのあるレイアウト */
export const TEMPLATE_ICON = strokeIcon(
  '<rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2"/><path d="M2.25 6h11.5M7 6v7.75"/>',
);

/** 表示条件のあるブロック（端末・期間などで、公開ページに出ないことがある）。目の形 */
export const CONDITION_ICON = strokeIcon(
  '<path d="M1.5 8S3.75 3.75 8 3.75 14.5 8 14.5 8 12.25 12.25 8 12.25 1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="1.9"/>',
);

/** ブロックを上へ・下へ動かす太い矢印（Editor のブロック操作と、プレビューのブロック用のツールバー） */
export const MOVE_UP_ICON = strokeIcon('<path d="M8 13.5V2.75M3.5 7.25 8 2.75l4.5 4.5"/>', { strokeWidth: 2.5, size: "14" });
export const MOVE_DOWN_ICON = strokeIcon('<path d="M8 2.5v10.75M3.5 8.75 8 13.25l4.5-4.5"/>', { strokeWidth: 2.5, size: "14" });

/** ブロックの種類 */
export type BlockKind = "block" | "template";

export function blockIcon(kind: BlockKind): string {
  return kind === "template" ? TEMPLATE_ICON : BLOCK_ICON;
}
