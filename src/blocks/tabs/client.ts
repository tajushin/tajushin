// タブ（tajushin:tabs）の切り替え。公開ページで使う（プレビューではクリックをブロックの選択に使うので動かさない）。
//
// 描いた HTML は、JavaScript が付く前も読めるよう、パネルを見出し付きで縦に並べた形になっている。
// enableTabs がそれをタブにする（tajushin-tabs--ready を付け、WAI-ARIA の tabs の役割と状態を付ける）。
// タブとして見せている間は tajushin-tabs--tabbed を付ける（tabs.css が、タブの並びを出して見出しを隠す）。
// 狭い画面（600px 以下）で「縦に積む」のタブは、タブにせず、見出しのボタンで切り替えるアコーディオンにする。
// アコーディオンでも開くのは 1 つだけ（タブと同じ「開いているタブ」を開く。幅が変わっても、innerHTML で描き直しても、開いているものは変わらない）。
// アコーディオンの開け閉めは、見出しの入れ物（section）の tajushin-tabs__section--open で tabs.css が動かす（hidden は使わない。
// hidden では高さが一気に変わり、動かせないため）。タブとして見せている間は、開いていないパネルを hidden にする。

/** 狭い画面。基本ブロックセットの CSS と同じ 600px を境にする */
const NARROW = "(max-width: 600px)";
const TABS = ".tajushin-tabs";

interface TabsParts {
  el: HTMLElement;
  tabs: HTMLButtonElement[];
  toggles: HTMLButtonElement[];
  panels: HTMLElement[];
}

function partsOf(el: HTMLElement): TabsParts {
  const all = <T extends Element>(selector: string): T[] => [...el.querySelectorAll<T>(`:scope > ${selector}`)];
  return {
    el,
    tabs: all(".tajushin-tabs__list > .tajushin-tabs__tab"),
    toggles: all(".tajushin-tabs__section > .tajushin-tabs__heading > .tajushin-tabs__toggle"),
    panels: all(".tajushin-tabs__section > .tajushin-tabs__panel"),
  };
}

/** 開いているタブ（0 から）。初めは描き方が書いた data-tajushin-initial */
function activeOf({ el, panels }: TabsParts): number {
  const n = Number(el.dataset.tajushinActive ?? el.dataset.tajushinInitial);
  return Number.isInteger(n) && n >= 0 && n < panels.length ? n : 0;
}

/** タブとして見せている間に、index のタブを開く。focus なら、そのタブにフォーカスを移す */
function selectTab({ el, tabs, panels }: TabsParts, index: number, focus = false): void {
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

/**
 * アコーディオンで、index のパネルだけを開く。開いているパネルの見出しは閉じられないので、
 * WAI-ARIA の accordion のやり方に合わせて aria-disabled を付ける
 */
function openSection({ el, toggles, panels }: TabsParts, index: number): void {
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

/** 見た目に合わせて、タブ（tabbed）かアコーディオンの役割と状態にする。どちらでも「開いているタブ」を開く */
function applyMode(el: HTMLElement, narrow: boolean): void {
  const parts = partsOf(el);
  const { tabs, toggles, panels } = parts;
  const tabbed = !(narrow && el.classList.contains("tajushin-tabs--stack"));
  const active = activeOf(parts);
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
    selectTab(parts, active);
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
  openSection(parts, active);
}

/** within の中（within 自身も）のタブの入れ物 */
function tabsIn(within: Element): HTMLElement[] {
  return [...(within.matches(TABS) ? [within] : []), ...within.querySelectorAll(TABS)].filter((el) => el instanceof HTMLElement);
}

/**
 * タブにする前（描いたまま。パネルを見出し付きで縦に並べ、どれも開いた形）に戻す。外す関数が使う。
 * 開いているタブ（data-tajushin-active）は残し、付け直したときにまた開く
 */
function resetMode(el: HTMLElement): void {
  const { tabs, toggles, panels } = partsOf(el);
  el.classList.remove("tajushin-tabs--ready", "tajushin-tabs--tabbed");
  el.querySelector(":scope > .tajushin-tabs__list")?.removeAttribute("role");
  for (const tab of tabs) {
    for (const name of ["role", "aria-selected", "tabindex"]) tab.removeAttribute(name);
  }
  for (const toggle of toggles) {
    toggle.setAttribute("aria-expanded", "true");
    toggle.removeAttribute("aria-disabled");
  }
  for (const panel of panels) {
    for (const name of ["role", "aria-labelledby", "tabindex"]) panel.removeAttribute(name);
    panel.hidden = false;
    panel.parentElement?.classList.remove("tajushin-tabs__section--open");
  }
}

/**
 * root の中のタブを切り替えられるようにする。中身を描き直しても効く（root で受け、足されたタブもタブにする。
 * DOM を差分で更新するライブラリで描き直したときも、タブにし直す）。
 * 外す関数を返す。外すと、タブはタブにする前の形に戻る（閉じたパネルが隠れたままにならないように）
 */
export function enableTabs(root: HTMLElement): () => void {
  const narrow = matchMedia(NARROW);
  /** root の中のタブを、どれも今の幅に合わせる */
  const applyAll = (): void => {
    for (const el of tabsIn(root)) applyMode(el, narrow.matches);
  };

  const onClick = (e: MouseEvent): void => {
    const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".tajushin-tabs__tab, .tajushin-tabs__toggle") : null;
    const el = button?.closest<HTMLElement>(TABS);
    if (!button || !el || !root.contains(el) || !el.classList.contains("tajushin-tabs--ready")) return;
    const parts = partsOf(el);
    const tab = parts.tabs.indexOf(button);
    if (tab >= 0) {
      selectTab(parts, tab);
      return;
    }
    // アコーディオンの見出し。そのパネルを開き、ほかを閉じる（開いているパネルの見出しでは何もしない）
    const i = parts.toggles.indexOf(button);
    if (i >= 0 && i < parts.panels.length && button.getAttribute("aria-expanded") !== "true") openSection(parts, i);
  };

  // WAI-ARIA の tabs のキー: ←→ で前後のタブ（端では反対の端へ）、Home・End で最初と最後のタブ。移ったタブを開く
  const onKeyDown = (e: KeyboardEvent): void => {
    // 修飾キー付き（Alt+← の「戻る」など）は、ブラウザに任せる
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const tab = e.target instanceof HTMLButtonElement && e.target.matches(".tajushin-tabs__tab") ? e.target : null;
    const el = tab?.closest<HTMLElement>(TABS);
    if (!tab || !el || !el.classList.contains("tajushin-tabs--tabbed")) return;
    const parts = partsOf(el);
    const i = parts.tabs.indexOf(tab);
    const last = parts.tabs.length - 1;
    const next =
      e.key === "ArrowRight" ? (i === last ? 0 : i + 1)
      : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
      : e.key === "Home" ? 0
      : e.key === "End" ? last
      : null;
    if (i < 0 || next === null) return;
    e.preventDefault();
    selectTab(parts, next, true);
  };

  const onNarrowChange = applyAll;

  /*
   * 描き直しに合わせて、タブにし直す（変わったところだけを見る）。
   * - 足された要素の中の、まだタブにしていないタブ（innerHTML の差し替えなど）
   * - パネルの入れ物かタブの並びが足されたタブ（タブの一部だけを差し替えたとき）
   * - タブにした印（tajushin-tabs--ready）が外されたタブ（DOM を差分で更新するライブラリが、入れ物を残したまま、class などの
   *   属性を描いた HTML の値に戻したとき）。applyMode が付け直す印の変化は、印があるので拾わない
   */
  const observer = new MutationObserver((records) => {
    // 外されたタブの、開いていたパネル（id で覚える）。足したタブに同じパネルがあれば、それを開く
    // （innerHTML で描き直したときも、開いているタブを保つ。パネルの id は Node のキーから作るので、同じ内容なら変わらない）
    const opened = new Set<string>();
    for (const record of records) {
      for (const removed of record.removedNodes) {
        if (!(removed instanceof Element)) continue;
        for (const el of tabsIn(removed)) {
          if (!el.classList.contains("tajushin-tabs--ready")) continue;
          const parts = partsOf(el);
          const id = parts.panels[activeOf(parts)]?.id;
          if (id) opened.add(id);
        }
      }
    }
    const found = new Set<HTMLElement>();
    for (const record of records) {
      const target = record.target;
      if (record.type === "attributes") {
        if (target instanceof HTMLElement && target.matches(TABS) && !target.classList.contains("tajushin-tabs--ready")) found.add(target);
        continue;
      }
      for (const added of record.addedNodes) {
        if (!(added instanceof Element)) continue;
        for (const el of tabsIn(added)) if (!el.classList.contains("tajushin-tabs--ready")) found.add(el);
        const parent = added.parentElement;
        if (parent?.matches(TABS) && added.matches(".tajushin-tabs__section, .tajushin-tabs__list")) found.add(parent);
      }
    }
    for (const el of found) {
      if (!el.isConnected) continue;
      if (el.dataset.tajushinActive === undefined && opened.size > 0) {
        const i = partsOf(el).panels.findIndex((panel) => opened.has(panel.id));
        if (i >= 0) el.dataset.tajushinActive = String(i);
      }
      applyMode(el, narrow.matches);
    }
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  // 初めは、もうタブにしてあるもの（外さずに付け直したときなど）も、今の幅に合わせ直す
  applyAll();
  root.addEventListener("click", onClick);
  root.addEventListener("keydown", onKeyDown);
  narrow.addEventListener("change", onNarrowChange);
  return () => {
    observer.disconnect();
    root.removeEventListener("click", onClick);
    root.removeEventListener("keydown", onKeyDown);
    narrow.removeEventListener("change", onNarrowChange);
    for (const el of tabsIn(root)) if (el.classList.contains("tajushin-tabs--ready")) resetMode(el);
  };
}
