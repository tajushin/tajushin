// デモを紹介するリンクから来た人に、どこから始めればよいかを吹き出しで示す（よくあるツアーの 1 歩目）。
// 右上のボタンは初めて見る人の目に入りにくいので、「ページの中で編集」のボタンを指して、押すよう促す。
// URL に ?tour を付けて開いたときだけ出す（紹介するリンクに付ける）。
// 出している間は、本文に幕を重ねて少し暗くし、上メニュー（ボタンと吹き出し）に目を向ける。
// 「閉じる」・Esc・幕のクリックで閉じるか、編集のボタン（どちらでも）を押したら消し、URL から ?tour を外す
// （読み込み直しても出さない。閉じたことを localStorage などには覚えない）

/** 吹き出しと、画面の端との隙間 */
const EDGE = 8;

/**
 * URL に ?tour があれば、target（「ページの中で編集」のボタン）の下に吹き出しを出す。
 * 吹き出しは上メニュー（target を含む、sticky の .site-header）の中に置き、上メニューと一緒にスクロールせずに残す
 */
export function startTour(target: HTMLButtonElement): void {
  const header = target.closest<HTMLElement>(".site-header");
  if (!header || target.disabled || !new URLSearchParams(location.search).has("tour")) return;

  const text = document.createElement("p");
  text.className = "tour-text";
  text.id = "demo-tour-text";
  text.textContent =
    "見ているこのページの上に、編集の道具が重なって開きます。ブロックを足したり、文字を書き換えたりしてみてください。隣の「全画面で編集」は、道具を並べた編集画面を開きます。";
  const title = document.createElement("p");
  title.className = "tour-title";
  title.textContent = "まずはここをクリック";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "tour-close";
  close.textContent = "閉じる";
  const bubble = document.createElement("div");
  bubble.className = "tour";
  bubble.append(title, text, close);
  header.append(bubble);
  /** 本文を暗くする幕。上メニューの下に重ねる（site.css の z-index）。押したら閉じる（本文を触れないままにしない） */
  const backdrop = document.createElement("div");
  backdrop.className = "tour-backdrop";
  backdrop.setAttribute("aria-hidden", "true");
  document.body.append(backdrop);
  // 読み上げでは、ボタンに移ったときに吹き出しの説明を読む
  target.setAttribute("aria-describedby", text.id);
  target.toggleAttribute("data-tour-target", true); // site.css（ボタンの周りの輪）

  /** 吹き出しを、ボタンの下に置く。右端をボタンの右端に揃え、画面からはみ出すなら内側に寄せる。矢印はボタンの中央を指す */
  function place(): void {
    const area = header!.getBoundingClientRect();
    const button = target.getBoundingClientRect();
    const width = bubble.offsetWidth;
    const left = Math.min(Math.max(EDGE, button.right - area.left - width), area.width - width - EDGE);
    bubble.style.top = `${button.bottom - area.top}px`;
    bubble.style.left = `${left}px`;
    bubble.style.setProperty("--tour-arrow-x", `${button.left + button.width / 2 - area.left - left}px`);
  }

  // 上メニューの折り返し（狭い画面）や、文字の読み込みでボタンが動いたら置き直す
  const observer = new ResizeObserver(place);
  observer.observe(header);
  observer.observe(target);
  window.addEventListener("resize", place);
  const editButtons = [...document.querySelectorAll<HTMLButtonElement>("button[data-preview]")];

  function dismiss(): void {
    observer.disconnect();
    window.removeEventListener("resize", place);
    document.removeEventListener("keydown", onKeydown);
    for (const button of editButtons) button.removeEventListener("click", dismiss);
    bubble.remove();
    backdrop.remove();
    target.removeAttribute("aria-describedby");
    target.removeAttribute("data-tour-target");
    // 履歴を増やさずに、今の URL から ?tour だけを外す（ほかのクエリとハッシュは残す）
    const url = new URL(location.href);
    url.searchParams.delete("tour");
    history.replaceState(history.state, "", url);
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === "Escape") dismiss();
  }

  close.addEventListener("click", () => {
    dismiss();
    target.focus(); // 吹き出しと一緒に消える「閉じる」から、指していたボタンへ
  });
  backdrop.addEventListener("click", dismiss);
  for (const button of editButtons) button.addEventListener("click", dismiss);
  document.addEventListener("keydown", onKeydown);
  place();
}
