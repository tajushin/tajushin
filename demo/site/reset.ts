import type { LocalStorageAdapter } from "tajushin/storage";
import { clearMedia } from "./media";

// デモの「初期の内容に戻す」。どのページ（Vue・React の LP も）も、内容は同じ localStorage の保存先に、画像は 1 つの IndexedDB に入れる。
// 画像だけを消すとほかのページの画像が壊れるので、すべてのページの内容と画像を一緒に消す

/** デモのページの Root。トップ・基本ブロック・テンプレート（demo/site/main.ts の PAGES）と、Vue・React の LP（demo/vue-lp/・demo/react-lp/） */
const DEMO_ROOTS = ["home", "blocks", "layouts", "vue-lp", "react-lp"];

/** すべてのページの保存した内容と、画像を消す。画像を消せなくても（IndexedDB を使えないなど）、内容は消す */
export async function resetDemo(storage: LocalStorageAdapter): Promise<void> {
  const results = await Promise.allSettled([...DEMO_ROOTS.map((id) => storage.remove(id)), clearMedia()]);
  for (const result of results) if (result.status === "rejected") console.error(result.reason);
}
