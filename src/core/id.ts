import type { NodeId } from "./types";

// Core は DOM の型に依存させない（tsconfig.core.json で検査する）。
// crypto.randomUUID は、ブラウザでは secure context（HTTPS か localhost）にしか無い（Node.js にはある）。
// crypto.getRandomValues はどこにでもある
declare const crypto: { randomUUID?(): string; getRandomValues<T extends Uint8Array>(array: T): T };

/**
 * Node ID を生成する。方式（UUIDv7 か nanoid か）は CORE_DESIGN.md 15 章で未決。
 * crypto.randomUUID が無い（HTTP のページ）ときは、getRandomValues で同じ形（UUID v4）を作る。
 * 編集画面（mountEditor）は secure context でしか開かないが、公開ページで初めの内容を作るときなど、編集画面の外でも呼ばれる
 */
export function newId(): NodeId {
  return typeof crypto.randomUUID === "function" ? crypto.randomUUID() : randomUuidV4();
}

/** UUID v4（RFC 9562）。122 ビットの乱数に、版（4）と変種（10）のビットを入れる */
function randomUuidV4(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
