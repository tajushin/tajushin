// デモを紹介するリンクから来た人に、編集画面の 3 つの開き方を吹き出しで順に示す（よくあるツアー）。
// 右上のボタンは初めて見る人の目に入りにくく、3 つの違いも名前だけでは分かりにくいので、1 つずつ指して説明する。
// URL に ?tour を付けて開いたときだけ出す（紹介するリンクに付ける）。?tour=2 のように番号を付けると、その段から始める。
// 段を進めるたびに URL の番号も書き換える（履歴は増やさない）。
// 出している間は、本文に幕を重ねて少し暗くし、上メニュー（ボタンと吹き出し）に目を向ける。
// 右上の ×・最後の段の「閉じる」・Esc・幕のクリックで閉じるか、編集のボタン（どれでも）を押したら消し、URL から ?tour を外す
// （読み込み直しても出さない。閉じたことを localStorage などには覚えない）

/** 吹き出しと、画面の端との隙間 */
const EDGE = 8;

/** 吹き出しの 1 段。target は指すボタン（上メニューの中）の CSS セレクタ */
interface Step {
  target: string;
  title: string;
  text: string;
}

const STEPS: readonly Step[] = [
  {
    target: 'button[data-preview="page"][data-placement="overlay"]',
    title: "まずはここをクリック",
    text: "見ているこのページの上に、編集の道具が重なって開きます。ブロックを足したり、文字を書き換えたりしてみてください。",
  },
  {
    target: 'button[data-preview="page"][data-placement="dialog"]',
    title: "全画面で編集",
    text: "画面全体を覆う編集画面が開きます。ブロックの一覧と設定の欄の間にプレビューを置き、道具を並べたまま編集できます。",
  },
  {
    target: "a[data-admin-link]",
    title: "管理画面の枠で編集",
    text: "管理画面の中に編集画面を置いた例です。ページの設定の欄と並べて編集できます。押すと、その例のページに移ります。",
  },
];

/**
 * URL に ?tour があれば、指す段のボタンの下に吹き出しを出す。
 * 吹き出しは上メニュー（ボタンを含む、sticky の .site-header）の中に置き、上メニューと一緒にスクロールせずに残す。
 * 1 段目のボタン（「ページの中で編集」）が押せないページ（テンプレートのページ）では出さない
 */
export function startTour(): void {
  const query = new URLSearchParams(location.search);
  if (!query.has("tour")) return;
  const targets = STEPS.map((step) => document.querySelector<HTMLElement>(step.target));
  const first = targets[0];
  const header = first?.closest<HTMLElement>(".site-header");
  if (!first || !header || (first as HTMLButtonElement).disabled || targets.some((t) => !t)) return;
  const buttons = targets as HTMLElement[];

  // ?tour=2 なら 2 段目から。番号が無い・範囲の外なら 1 段目
  const asked = Number(query.get("tour"));
  let index = Number.isInteger(asked) && asked >= 1 && asked <= STEPS.length ? asked - 1 : 0;

  const title = document.createElement("p");
  title.className = "tour-title";
  const count = document.createElement("span");
  count.className = "tour-count";
  const text = document.createElement("p");
  text.className = "tour-text";
  text.id = "demo-tour-text";
  // 右上の ×。読み上げでは「吹き出しを閉じる」と読む（最後の段の「閉じる」と区別する）
  const close = tourButton("×", "tour-close");
  close.setAttribute("aria-label", "吹き出しを閉じる");
  close.title = "閉じる";
  const back = tourButton("戻る", "tour-back");
  // 「次へ」。最後の段では「閉じる」になる
  const next = tourButton("次へ", "tour-next");
  const nav = document.createElement("div");
  nav.className = "tour-nav";
  nav.append(count, back, next);
  const bubble = document.createElement("div");
  bubble.className = "tour";
  bubble.append(close, title, text, nav);
  header.append(bubble);
  /** 本文を暗くする幕。上メニューの下に重ねる（site.css の z-index）。押したら閉じる（本文を触れないままにしない） */
  const backdrop = document.createElement("div");
  backdrop.className = "tour-backdrop";
  backdrop.setAttribute("aria-hidden", "true");
  document.body.append(backdrop);

  const target = (): HTMLElement => buttons[index]!;

  /** 吹き出しを、指すボタンの下に置く。右端をボタンの右端に揃え、画面からはみ出すなら内側に寄せる。矢印はボタンの中央を指す */
  function place(): void {
    const area = header!.getBoundingClientRect();
    const button = target().getBoundingClientRect();
    const width = bubble.offsetWidth;
    const left = Math.min(Math.max(EDGE, button.right - area.left - width), area.width - width - EDGE);
    bubble.style.top = `${button.bottom - area.top}px`;
    bubble.style.left = `${left}px`;
    bubble.style.setProperty("--tour-arrow-x", `${button.left + button.width / 2 - area.left - left}px`);
  }

  /** 指すボタンから、吹き出しの印（説明と輪）を外す */
  function unmark(): void {
    target().removeAttribute("aria-describedby");
    target().removeAttribute("data-tour-target");
  }

  /** index の段を出す。URL の番号も揃える */
  function show(): void {
    const step = STEPS[index]!;
    title.textContent = step.title;
    text.textContent = step.text;
    count.textContent = `${index + 1} / ${STEPS.length}`;
    back.hidden = index === 0;
    next.textContent = index === STEPS.length - 1 ? "閉じる" : "次へ";
    // 読み上げでは、ボタンに移ったときに吹き出しの説明を読む
    target().setAttribute("aria-describedby", text.id);
    target().toggleAttribute("data-tour-target", true); // site.css（ボタンの周りの輪）
    replaceTourParam(String(index + 1));
    observer.disconnect();
    observer.observe(header!);
    observer.observe(target());
    place();
  }

  function go(to: number): void {
    unmark();
    index = to;
    show();
  }

  // 上メニューの折り返し（狭い画面）や、文字の読み込みでボタンが動いたら置き直す
  const observer = new ResizeObserver(place);
  window.addEventListener("resize", place);

  function dismiss(): void {
    observer.disconnect();
    window.removeEventListener("resize", place);
    document.removeEventListener("keydown", onKeydown);
    for (const button of buttons) button.removeEventListener("click", dismiss);
    unmark();
    bubble.remove();
    backdrop.remove();
    replaceTourParam(null);
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === "Escape") dismiss();
  }

  /** 閉じて、指していたボタンにフォーカスを移す（吹き出しと一緒に消えるボタンから、行き場を無くさない） */
  function closeToTarget(): void {
    const pointed = target();
    dismiss();
    pointed.focus();
  }

  close.addEventListener("click", closeToTarget);
  back.addEventListener("click", () => {
    go(index - 1);
    (back.hidden ? next : back).focus(); // 1 段目に戻って「戻る」が消えたら、「次へ」へ
  });
  next.addEventListener("click", () => {
    if (index === STEPS.length - 1) closeToTarget();
    else go(index + 1);
  });
  backdrop.addEventListener("click", dismiss);
  // 編集のボタンと管理画面の例へのリンクは、どれを押しても消す（指している段でなくても）
  for (const button of buttons) button.addEventListener("click", dismiss);
  document.addEventListener("keydown", onKeydown);
  show();
}

function tourButton(label: string, className: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  return button;
}

/** 履歴を増やさずに、今の URL の ?tour を書き換える（null なら外す）。ほかのクエリとハッシュは残す */
function replaceTourParam(value: string | null): void {
  const url = new URL(location.href);
  if (value === null) url.searchParams.delete("tour");
  else url.searchParams.set("tour", value);
  history.replaceState(history.state, "", url);
}
