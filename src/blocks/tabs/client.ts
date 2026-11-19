// タブ（tajushin:tabs）の切り替え。公開ページで使う（プレビューではクリックをブロックの選択に使うので動かさない）。
//
// 描いた HTML は、JavaScript が付く前も読めるよう、パネルを見出し付きで縦に並べた形になっている。
// enableTabs がそれをタブにする（tajushin-tabs--ready を付け、WAI-ARIA の tabs の役割と状態を付ける）。
// 狭い画面（600px 以下）で「縦に積む」のタブは、タブにせず、見出しのボタンで切り替えるアコーディオンにする。
// アコーディオンでも開くのは 1 つだけ（タブと同じ「開いているタブ」を開く。幅が変わっても開いているものは変わらない）。
// アコーディオンの開け閉めは、見出しの入れ物（section）の tajushin-tabs__section--open で tabs.css が動かす（hidden は使わない。
// hidden では高さが一気に変わり、動かせないため）。タブとして見せている間は、開いていないパネルを hidden にする。
// タブとして見せている間は tajushin-tabs--tabbed を付ける（tabs.css が、タブの並びを出して見出しを隠す）

/** 狭い画面。基本ブロックセットの CSS と同じ 600px を境にする */
const NARROW = "(max-width: 600px)";

interface TabsParts {
  tabs: HTMLButtonElement[];
  toggles: HTMLButtonElement[];
  panels: HTMLElement[];
}

function partsOf(el: HTMLElement): TabsParts {
  const tabs = [...el.querySelectorAll<HTMLButtonElement>(":scope > .tajushin-tabs__list > .tajushin-tabs__tab")];
  const sections = [...el.querySelectorAll<HTMLElement>(":scope > .tajushin-tabs__section")];
  return {
    tabs,
    toggles: sections.flatMap((s) => [...s.querySelectorAll<HTMLButtonElement>(":scope > .tajushin-tabs__heading > .tajushin-tabs__toggle")]),
    panels: sections.flatMap((s) => [...s.querySelectorAll<HTMLElement>(":scope > .tajushin-tabs__panel")]),
  };
}

/** 開いているタブ（0 から）。タブにしている間の状態。初めは描き方が書いた data-tajushin-initial */
function activeOf(el: HTMLElement, count: number): number {
  const n = Number(el.dataset.tajushinActive ?? el.dataset.tajushinInitial);
  return Number.isInteger(n) && n >= 0 && n < count ? n : 0;
}

/** タブにして、index のタブを開く。focus なら、そのタブにフォーカスを移す */
function selectTab(el: HTMLElement, index: number, focus = false): void {
  const { tabs, panels } = partsOf(el);
  el.dataset.tajushinActive = String(index);
  tabs.forEach((tab, i) => {
    const selected = i === index;
    tab.setAttribute("aria-selected", String(selected));
    // フォーカスは開いているタブにだけ止める（ほかのタブへは ←→ で移る）
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focus) tab.focus();
  });
  panels.forEach((panel, i) => {
    panel.hidden = i !== index;
  });
}

/** 見た目に合わせて、タブ（tabbed）かアコーディオンの役割と状態にする */
function applyMode(el: HTMLElement, narrow: boolean): void {
  const { tabs, toggles, panels } = partsOf(el);
  const tabbed = !(narrow && el.classList.contains("tajushin-tabs--stack"));
  // どちらの形でも、開くのは「開いているタブ」（初めは描き方が書いたもの。アコーディオンでは最後に開いたもの）
  const active = activeOf(el, panels.length);
  el.classList.add("tajushin-tabs--ready");
  el.classList.toggle("tajushin-tabs--tabbed", tabbed);
  const list = el.querySelector<HTMLElement>(":scope > .tajushin-tabs__list");
  if (tabbed) {
    list?.setAttribute("role", "tablist");
    tabs.forEach((tab) => tab.setAttribute("role", "tab"));
    panels.forEach((panel, i) => {
      panel.setAttribute("role", "tabpanel");
      const tab = tabs[i];
      if (tab) panel.setAttribute("aria-labelledby", tab.id);
      else panel.removeAttribute("aria-labelledby");
      panel.tabIndex = 0;
    });
    selectTab(el, active);
    return;
  }
  // アコーディオン。タブの並びは CSS が隠す。パネルは見出しのボタンが切り替える
  list?.removeAttribute("role");
  panels.forEach((panel, i) => {
    panel.removeAttribute("role");
    panel.removeAttribute("tabindex");
    panel.hidden = false;
    const toggle = toggles[i];
    if (toggle) panel.setAttribute("aria-labelledby", toggle.id);
  });
  openSection(el, active);
}

/**
 * アコーディオンで、index のパネルだけを開く。開いているパネルの見出しは閉じられないので、
 * WAI-ARIA の accordion のやり方に合わせて aria-disabled を付ける
 */
function openSection(el: HTMLElement, index: number): void {
  const { toggles, panels } = partsOf(el);
  el.dataset.tajushinActive = String(index);
  panels.forEach((panel, i) => {
    const open = i === index;
    const toggle = toggles[i];
    toggle?.setAttribute("aria-expanded", String(open));
    if (open) toggle?.setAttribute("aria-disabled", "true");
    else toggle?.removeAttribute("aria-disabled");
    panel.parentElement?.classList.toggle("tajushin-tabs__section--open", open);
  });
}

/**
 * root の中のタブを切り替えられるようにする。中身を描き直しても効く（root で受け、足されたタブもタブにする）。
 * 外す関数を返す
 */
export function enableTabs(root: HTMLElement): () => void {
  const narrow = matchMedia(NARROW);
  const all = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(".tajushin-tabs")];
  const upgrade = (): void => {
    for (const el of all()) if (!el.classList.contains("tajushin-tabs--ready")) applyMode(el, narrow.matches);
  };

  const onClick = (e: MouseEvent): void => {
    const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".tajushin-tabs__tab, .tajushin-tabs__toggle") : null;
    const el = button?.closest<HTMLElement>(".tajushin-tabs");
    if (!button || !el || !root.contains(el) || !el.classList.contains("tajushin-tabs--ready")) return;
    const { tabs, toggles, panels } = partsOf(el);
    const tab = tabs.indexOf(button);
    if (tab >= 0) {
      selectTab(el, tab);
      return;
    }
    // アコーディオンの見出し。そのパネルを開き、ほかを閉じる（開いているパネルの見出しでは何もしない）
    const i = toggles.indexOf(button);
    if (i >= 0 && i < panels.length && button.getAttribute("aria-expanded") !== "true") openSection(el, i);
  };

  // WAI-ARIA の tabs のキー: ←→ で前後のタブ（端では反対の端へ）、Home・End で最初と最後のタブ。移ったタブを開く
  const onKeyDown = (e: KeyboardEvent): void => {
    const tab = e.target instanceof HTMLButtonElement && e.target.matches(".tajushin-tabs__tab") ? e.target : null;
    const el = tab?.closest<HTMLElement>(".tajushin-tabs");
    if (!tab || !el || !el.classList.contains("tajushin-tabs--tabbed")) return;
    const { tabs } = partsOf(el);
    const i = tabs.indexOf(tab);
    const last = tabs.length - 1;
    const next =
      e.key === "ArrowRight" ? (i === last ? 0 : i + 1)
      : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (i < 0 || next === null) return;
    e.preventDefault();
    selectTab(el, next, true);
  };

  const onNarrowChange = (): void => {
    for (const el of all()) applyMode(el, narrow.matches);
  };

  // 描き直して足されたタブも、タブにする
  const observer = new MutationObserver(upgrade);
  observer.observe(root, { childList: true, subtree: true });
  upgrade();
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKeyDown);
  narrow.addEventListener("change", onNarrowChange);
  return () => {
    observer.disconnect();
    root.removeEventListener("click", onClick);
    root.removeEventListener("keydown", onKeyDown);
    narrow.removeEventListener("change", onNarrowChange);
  };
}
