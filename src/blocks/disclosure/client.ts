// ディスクロージャー（tajushin:disclosure）の開閉。公開ページで使う（プレビューではクリックをブロックの選択に使うので動かさない）。
// 開閉の状態は、ボタンの aria-expanded と、ディスクロージャーの tajushin-disclosure--open で持つ。
// アニメーションは disclosure.css が tajushin-disclosure--open の有無で grid-template-rows を 0fr ↔ 1fr に切り替えて付ける

/** root の中のディスクロージャーを開け閉めできるようにする。中身を描き直しても効く（root で受ける）。外す関数を返す */
export function enableDisclosures(root: HTMLElement): () => void {
  const onClick = (e: MouseEvent): void => {
    const button = e.target instanceof Element ? e.target.closest(".tajushin-disclosure__toggle") : null;
    if (!(button instanceof HTMLButtonElement) || !root.contains(button)) return;
    const open = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(open));
    button.closest(".tajushin-disclosure")?.classList.toggle("tajushin-disclosure--open", open);
  };
  root.addEventListener("click", onClick);
  return () => root.removeEventListener("click", onClick);
}
