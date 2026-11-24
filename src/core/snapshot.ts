import type { RootSnapshot } from "./types";

// 保存データ（RootSnapshot）を読む入口（docs/guide/compatibility.md）。
// 保存データはずっと読めるようにするので、形（format）を変えたら、古い形から今の形に変える処理をここに足す。古い形を読む道は消さない

/**
 * 保存データを、今の形にして返す。読めない形（後の版の tajushin が保存した形など）なら例外を投げる（開いて上書きし、壊さないため）。
 * Session と renderPublished が、開く前・描く前に通す
 */
export function readSnapshot(snapshot: RootSnapshot): RootSnapshot {
  if (snapshot.format !== "tajushin/1") {
    throw new Error(`対応していない形式です: ${String(snapshot.format)}`);
  }
  return snapshot;
}
