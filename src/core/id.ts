import type { NodeId } from "./types";

// Core は DOM の型に依存させない（tsconfig.core.json で検査する）。
// crypto.randomUUID はブラウザ（secure context）と Node.js の両方にある
declare const crypto: { randomUUID(): string };

/** Node ID を生成する。方式（UUIDv7 か nanoid か）は CORE_DESIGN.md 15 章で未決 */
export function newId(): NodeId {
  return crypto.randomUUID();
}
