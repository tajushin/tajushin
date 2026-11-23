import { clearMedia } from "./media";

// デモの「初期の内容に戻す」。どのページ（Vue・React・Svelte の LP も）も、内容は localStorage の同じ頭のキー（DEMO_STORAGE_PREFIX）に、
// 画像は 1 つの IndexedDB に入れる。画像だけを消すとほかのページの画像が壊れるので、すべてのページの内容と画像を一緒に消す。
// ページの一覧を持たず、頭が合うキーをすべて消す（ページを足しても、ここを直さずに済むように）

/** デモのページが内容を保存する localStorage のキーの頭（createLocalStorageAdapter の prefix） */
export const DEMO_STORAGE_PREFIX = "tajushin-demo:";

/**
 * 確かめてから、すべてのページの保存した内容と画像を消す。消したら true。片方を消せなくても（localStorage・IndexedDB を使えないなど）、
 * もう片方は消す。
 * 確認は tajushin の確認のダイアログで行う（window.confirm() の代わり）
 */
export async function resetDemo(): Promise<boolean> {
  const { confirmDialog } = await import("tajushin/editor");
  const ok = await confirmDialog({
    title: "初期の内容に戻しますか？",
    message: "すべてのページ（Vue・React・Svelte の LP も）について、保存した内容と画像を消して、デモの初期の内容に戻します。この操作は取り消せません。",
    confirmLabel: "初期の内容に戻す",
    danger: true,
  });
  if (!ok) return false;
  // 内容を消せなくても（localStorage を使えないなど）、画像は消す
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(DEMO_STORAGE_PREFIX)) localStorage.removeItem(key);
  } catch (err) {
    console.error(err);
  }
  try {
    await clearMedia();
  } catch (err) {
    console.error(err);
  }
  return true;
}
