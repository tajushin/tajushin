import type { ResolvedNode } from "../core/index";

// Editor（親）とプレビュー iframe の間のメッセージ（CORE_DESIGN.md 10.3）。
// 同じオリジンでも、やり取りはこのメッセージだけで行う

export const PROTOCOL = "tajushin-preview/1";

type Message<T extends string, B = {}> = { protocol: typeof PROTOCOL; type: T } & B;

/** 親 → iframe */
export type ToPreview =
  | Message<
      "render",
      {
        tree: ResolvedNode;
        selected: string | null;
        labels: Record<string, string>;
        /** 型ごとの、その場で編集できる props と、その値の形式（props のキー → format） */
        inline: Record<string, Record<string, string>>;
        /** テンプレート固有ブロックの型。プレビューでは覆いを掛け、名札の色とアイコンを変えて見分けられるようにする */
        templateTypes: string[];
        /**
         * この描画が、プレビューから送られたその場での編集（setProp）だけを反映したものか。
         * 編集中の Agent は描き直さない（画面はもうその内容になっていて、描き直すと編集が途切れる）
         */
        echo: boolean;
        /** ブロックを並べ替えた結果の描画か。プレビューは位置の変わったブロックを動かして見せる */
        animate?: boolean;
        /** 描いた後に、選択中のブロック（selected）を画面内に出すか。移った先の位置で決める */
        reveal?: boolean;
        /**
         * 編集中に選んだ、まだ保存していない画像（仮の URL → 中身）。props の値には仮の URL が入っている。
         * 別のオリジンのプレビューは親の仮の URL を読めないので、中身から自分の URL を作って差し替える。
         * 増えたとき（と、プレビューを読み込み直したとき）だけ送る。省いたら前に送ったもののまま
         */
        assets?: Record<string, Blob>;
      }
    >
  | Message<"select", { key: string | null; reveal: boolean }>;

/** iframe → 親 */
export type FromPreview =
  | Message<"ready">
  | Message<"rendered">
  | Message<"select", { key: string | null }>
  | Message<"command", { command: "undo" | "redo" | "delete" }>
  /** その場での編集で props の値が変わった。編集中は打つたびに来る */
  | Message<"setProp", { id: string; prop: string; value: string }>
  /** その場での編集を始めた・終えた。親は undo の履歴の区切りに使う */
  | Message<"editing", { active: boolean }>
  | Message<"error", { message: string }>;

export function isProtocolMessage(data: unknown): data is { protocol: typeof PROTOCOL; type: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { protocol?: unknown }).protocol === PROTOCOL &&
    typeof (data as { type?: unknown }).type === "string"
  );
}
