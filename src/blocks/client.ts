import { enableDisclosures } from "./disclosure/client";

// 基本ブロックセットの、公開ページで動かすもの（tajushin/blocks/client）。描いた HTML に動きを付ける。
// プレビュー（編集モード）では呼ばない（クリックはブロックの選択に使う）

export { enableDisclosures } from "./disclosure/client";

/**
 * root の中の基本ブロックに動きを付ける（今はディスクロージャーの開閉だけ）。中身を描き直しても効く（root で受ける）。
 * 外す関数を返す
 */
export function enableBlocks(root: HTMLElement): () => void {
  return enableDisclosures(root);
}
