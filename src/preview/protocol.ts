import type { ResolvedNode } from "../core/index";

// Editor（親）とプレビュー iframe の間のメッセージ（CORE_DESIGN.md 10.3）。
// 同じオリジンでも、やり取りはこのメッセージだけで行う

export const PROTOCOL = "tajushin-preview/1";

type Message<T extends string, B = {}> = { protocol: typeof PROTOCOL; type: T } & B;

/** 親 → iframe */
export type ToPreview =
  | Message<"render", { tree: ResolvedNode; selected: string | null; labels: Record<string, string> }>
  | Message<"select", { key: string | null; reveal: boolean }>;

/** iframe → 親 */
export type FromPreview =
  | Message<"ready">
  | Message<"rendered">
  | Message<"select", { key: string | null }>
  | Message<"command", { command: "undo" | "redo" | "delete" }>
  | Message<"error", { message: string }>;

export function isProtocolMessage(data: unknown): data is { protocol: typeof PROTOCOL; type: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { protocol?: unknown }).protocol === PROTOCOL &&
    typeof (data as { type?: unknown }).type === "string"
  );
}
