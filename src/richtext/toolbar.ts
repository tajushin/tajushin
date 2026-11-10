import { toggleMark } from "prosemirror-commands";
import type { EditorView } from "prosemirror-view";
import { UI_ATTRIBUTE } from "../preview/inline";
import { HIGHLIGHT_HEIGHTS, highlightBackground, safeUrl, type HighlightHeight, type TextSize } from "../renderer/html";
import { clearFormatting, hasFormatting, linkRange, markActive, markAt, setMark } from "./commands";
import { marks } from "./schema";

// 編集中の要素の上に出すツールバー。サイトの CSS に影響されないよう Shadow DOM に入れ、<html> の直下に置く

export interface ColorChoice {
  label: string;
  /** "#rrggbb" */
  color: string;
}

export interface ToolbarOptions {
  /** 編集中の ProseMirror（ツールバーより後に作るので関数で受ける） */
  view: () => EditorView;
  textColors: readonly ColorChoice[];
  highlightColors: readonly ColorChoice[];
}

export interface Toolbar {
  host: HTMLElement;
  /** 編集中の要素に合わせて置き直す */
  place(): void;
  /** 選択範囲の装飾をボタンの状態に映す */
  update(): void;
  /** リンクがあれば外し、無ければ URL の入力欄を開く */
  toggleLink(): void;
  /** カラーピッカーを開いている間は true（ピッカーにフォーカスが移っても編集を終えない） */
  pickerOpen(): boolean;
  destroy(): void;
}

type PanelName = "color" | "highlight" | "link";

const HEIGHT_LABELS: Record<HighlightHeight, string> = { hairline: "細線", bold: "太線", half: "半分", full: "全体" };
const SIZE_BUTTONS: { size: TextSize | null; label: string; title: string }[] = [
  { size: "small", label: "小", title: "文字を小さく" },
  { size: null, label: "中", title: "標準の大きさ" },
  { size: "large", label: "大", title: "文字を大きく" },
];

export function createToolbar(doc: Document, options: ToolbarOptions): Toolbar {
  const host = doc.createElement("tajushin-richtext-toolbar");
  host.setAttribute(UI_ATTRIBUTE, "");
  host.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;display:block;";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${CSS}</style>
    <div class="bar">
      <div class="row">
        <button type="button" class="strong" title="太字 (Ctrl+B)">B</button>
        <button type="button" class="em" title="斜体 (Ctrl+I)">I</button>
        <span class="sep"></span>
        ${SIZE_BUTTONS.map((b) => `<button type="button" data-size="${b.size ?? ""}" title="${b.title}">${b.label}</button>`).join("")}
        <span class="sep"></span>
        <button type="button" class="open-color" title="文字の色" aria-expanded="false"><span class="glyph color-glyph">A</span></button>
        <button type="button" class="open-highlight" title="背景色" aria-expanded="false"><span class="glyph highlight-glyph">A</span></button>
        <span class="sep"></span>
        <button type="button" class="link" title="リンク (Ctrl+K)">リンク</button>
        <span class="sep"></span>
        <button type="button" class="clear" title="書式を取り消す (Ctrl+\\)" aria-label="書式を取り消す"><span class="glyph clear-glyph">T</span></button>
      </div>
      <div class="panel" data-panel="color" hidden>
        <div class="swatches">${swatchButtons(options.textColors, "既定の色")}</div>
        <label class="picker"><input type="color" /> その他の色</label>
        <p class="hint">選んでいる色をもう一度クリックすると閉じます</p>
      </div>
      <div class="panel" data-panel="highlight" hidden>
        <div class="heights">
          ${(Object.keys(HIGHLIGHT_HEIGHTS) as HighlightHeight[])
            .map((h) => `<button type="button" data-height="${h}"><span class="sample">あ</span>${HEIGHT_LABELS[h]}</button>`)
            .join("")}
        </div>
        <div class="swatches">${swatchButtons(options.highlightColors, "背景色なし")}</div>
        <label class="picker"><input type="color" /> その他の色</label>
        <p class="hint">選んでいる色をもう一度クリックすると閉じます</p>
      </div>
      <form class="panel" data-panel="link" hidden>
        <input type="text" inputmode="url" spellcheck="false" placeholder="https://" aria-label="リンク先" />
        <button type="submit" class="apply">設定</button>
        <button type="button" class="cancel">取消</button>
      </form>
    </div>`;
  doc.documentElement.append(host);

  const $ = <T extends Element = HTMLElement>(selector: string) => shadow.querySelector<T>(selector)!;
  const $$ = <T extends Element = HTMLButtonElement>(selector: string) => [...shadow.querySelectorAll<T>(selector)];
  const bar = $(".bar");
  const row = $(".row");
  const panels = Object.fromEntries($$<HTMLElement>(".panel").map((p) => [p.dataset.panel, p])) as Record<PanelName, HTMLElement>;
  const strongButton = $<HTMLButtonElement>(".strong");
  const emButton = $<HTMLButtonElement>(".em");
  const linkButton = $<HTMLButtonElement>(".link");
  const clearButton = $<HTMLButtonElement>(".clear");
  const colorButton = $<HTMLButtonElement>(".open-color");
  const highlightButton = $<HTMLButtonElement>(".open-highlight");
  const linkForm = panels.link as HTMLFormElement;
  const linkInput = $<HTMLInputElement>("form input");
  const colorPicker = $<HTMLInputElement>('[data-panel="color"] input');
  const highlightPicker = $<HTMLInputElement>('[data-panel="highlight"] input');

  const view = options.view;
  let open: PanelName | null = null;
  /** 次に背景色を塗る高さ */
  let highlightHeight: HighlightHeight = "half";
  let picking = false;
  let destroyed = false;

  const run = (command: ReturnType<typeof setMark>): void => {
    command(view().state, view().dispatch);
  };

  // ボタンを押してもエディタからフォーカスを外さない（入力欄とピッカーは除く）。
  // 開いているパネルは、色・高さ・その中の入力欄と、パネルを開くボタン以外を押したら閉じる
  shadow.addEventListener("mousedown", (e) => {
    const target = e.composedPath()[0];
    if (!(target instanceof Element && target.closest("input"))) e.preventDefault();
  });
  // mousedown で閉じると、続く click がパネルの下のページに抜けて選択が外れるので、click で閉じる
  shadow.addEventListener("click", (e) => {
    const target = e.composedPath()[0];
    if (open && !(target instanceof Element && target.closest(KEEP_PANEL_OPEN))) closePanel();
  });
  // ツールバーの外（編集中の文字など）を押しても閉じる
  const onDocumentMouseDown = (e: MouseEvent): void => {
    if (open && !e.composedPath().includes(host)) closePanel(false);
  };
  doc.addEventListener("mousedown", onDocumentMouseDown, true);

  strongButton.addEventListener("click", () => run(toggleMark(marks.strong)));
  emButton.addEventListener("click", () => run(toggleMark(marks.em)));
  for (const button of $$("[data-size]")) {
    button.addEventListener("click", () => run(setMark(marks.size, button.dataset.size ? { size: button.dataset.size } : null)));
  }
  colorButton.addEventListener("click", () => togglePanel("color"));
  highlightButton.addEventListener("click", () => togglePanel("highlight"));
  linkButton.addEventListener("click", () => toggleLink());
  clearButton.addEventListener("click", () => run(clearFormatting));

  // ── 文字の色 ──
  for (const button of $$('[data-panel="color"] [data-color]')) {
    button.addEventListener("click", () => {
      if (isSelected(button)) return closePanel();
      run(setMark(marks.color, button.dataset.color ? { color: button.dataset.color } : null));
    });
  }
  colorPicker.addEventListener("input", () => run(setMark(marks.color, { color: colorPicker.value })));

  // ── 背景色 ──
  for (const button of $$('[data-panel="highlight"] [data-color]')) {
    button.addEventListener("click", () => {
      if (isSelected(button)) return closePanel();
      const color = button.dataset.color;
      run(setMark(marks.highlight, color ? { color, height: highlightHeight } : null));
    });
  }
  highlightPicker.addEventListener("input", () =>
    run(setMark(marks.highlight, { color: highlightPicker.value, height: highlightHeight })),
  );
  for (const button of $$("[data-height]")) {
    button.addEventListener("click", () => {
      highlightHeight = button.dataset.height as HighlightHeight;
      // すでに背景色があれば、その色のまま高さだけ変える
      const current = markAt(view().state, marks.highlight);
      if (current) run(setMark(marks.highlight, { color: current.attrs.color, height: highlightHeight }));
      else update();
    });
  }

  // カラーピッカーはブラウザの別の窓で開くことがあり、その間はフォーカスが外れたように見える
  for (const picker of [colorPicker, highlightPicker]) {
    picker.addEventListener("click", () => (picking = true));
    picker.addEventListener("change", () => {
      picking = false;
      view().focus();
    });
    picker.addEventListener("blur", () => (picking = false));
  }

  // ── リンク ──
  function toggleLink(): void {
    const range = linkRange(view().state);
    if (range) {
      view().dispatch(view().state.tr.removeMark(range.from, range.to, marks.link));
      return;
    }
    if (view().state.selection.empty) return;
    togglePanel("link", true);
    linkInput.value = "";
    linkInput.removeAttribute("aria-invalid");
    linkInput.focus();
  }
  linkForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const href = linkInput.value.trim();
    if (!href || safeUrl(href) !== href) {
      linkInput.setAttribute("aria-invalid", "true");
      return;
    }
    const { from, to } = view().state.selection;
    view().dispatch(view().state.tr.addMark(from, to, marks.link.create({ href })));
    closePanel();
  });
  $(".cancel").addEventListener("click", () => closePanel());
  linkInput.addEventListener("input", () => linkInput.removeAttribute("aria-invalid"));
  shadow.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Escape" && open) {
      e.preventDefault();
      closePanel();
    }
  });

  // ── 開閉と表示 ──

  function togglePanel(name: PanelName, force?: boolean): void {
    const next = (force ?? open !== name) ? name : null;
    open = next;
    for (const [panelName, panel] of Object.entries(panels)) panel.hidden = panelName !== next;
    colorButton.setAttribute("aria-expanded", String(next === "color"));
    highlightButton.setAttribute("aria-expanded", String(next === "highlight"));
    if (next === "highlight") {
      const current = markAt(view().state, marks.highlight);
      if (current) highlightHeight = current.attrs.height as HighlightHeight;
    }
    update();
  }

  /** パネルを閉じる。focus: エディタにフォーカスを戻す（エディタを押して閉じるときは要らない） */
  function closePanel(focus = true): void {
    togglePanel(open ?? "link", false);
    if (focus) view().focus();
  }

  function place(): void {
    if (destroyed) return;
    const rect = view().dom.getBoundingClientRect();
    const size = row.getBoundingClientRect();
    // 選択枠の上（ラベルの反対側の右端）に置く。上に入らなければ下に置く
    let top = rect.top - size.height - 8;
    const above = top >= 4;
    if (!above) top = rect.bottom + 8;
    const left = Math.max(4, Math.min(rect.right - size.width, innerWidth - size.width - 4));
    host.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    // パネルは文字に重ならない向きに開く。上に入らなければ下に開く
    const panel = open ? panels[open] : null;
    const panelHeight = panel ? panel.getBoundingClientRect().height : 0;
    bar.dataset.dir = above && top - panelHeight - 4 >= 4 ? "up" : "down";
  }

  function update(): void {
    if (destroyed) return;
    const state = view().state;
    strongButton.setAttribute("aria-pressed", String(markActive(state, marks.strong)));
    emButton.setAttribute("aria-pressed", String(markActive(state, marks.em)));

    const size = (markAt(state, marks.size)?.attrs.size as string | undefined) ?? "";
    for (const button of $$("[data-size]")) button.setAttribute("aria-pressed", String(button.dataset.size === size));

    const color = (markAt(state, marks.color)?.attrs.color as string | undefined) ?? "";
    colorButton.style.setProperty("--current", color || "currentColor");
    for (const button of $$('[data-panel="color"] [data-color]')) {
      button.setAttribute("aria-pressed", String(button.dataset.color === color));
    }
    if (!picking) colorPicker.value = color || "#000000";

    const highlight = markAt(state, marks.highlight);
    const highlightColor = (highlight?.attrs.color as string | undefined) ?? "";
    const sampleColor = highlightColor || options.highlightColors[0]?.color || "#fff176";
    $(".highlight-glyph").style.backgroundImage = highlightColor
      ? highlightBackground(highlightColor, highlight!.attrs.height as HighlightHeight)
      : "none";
    for (const button of $$('[data-panel="highlight"] [data-color]')) {
      button.setAttribute("aria-pressed", String(button.dataset.color === highlightColor));
    }
    for (const button of $$("[data-height]")) {
      const height = button.dataset.height as HighlightHeight;
      button.setAttribute("aria-pressed", String(height === highlightHeight));
      button.querySelector<HTMLElement>(".sample")!.style.backgroundImage = highlightBackground(sampleColor, height);
    }
    if (!picking) highlightPicker.value = highlightColor || sampleColor;

    clearButton.disabled = !hasFormatting(state);

    const inLink = linkRange(state) !== null;
    linkButton.setAttribute("aria-pressed", String(inLink));
    linkButton.title = inLink ? "リンクを外す (Ctrl+K)" : "リンク (Ctrl+K)";
    linkButton.disabled = !inLink && state.selection.empty;
    place();
  }

  return {
    host,
    place,
    update,
    toggleLink,
    pickerOpen: () => picking,
    destroy(): void {
      destroyed = true;
      doc.removeEventListener("mousedown", onDocumentMouseDown, true);
      host.remove();
    },
  };
}

/** 押してもパネルを閉じないもの: 色見本・高さ・ピッカー・リンクの入力欄と、パネルを開くボタン（開閉は自分で行う） */
const KEEP_PANEL_OPEN = ".swatch, [data-height], .picker, form, .open-color, .open-highlight";

/** 選んでいる色の見本か（もう一度押したらパネルを閉じる） */
function isSelected(button: HTMLElement): boolean {
  return button.getAttribute("aria-pressed") === "true";
}

function swatchButtons(choices: readonly ColorChoice[], noneLabel: string): string {
  const none = `<button type="button" class="swatch none" data-color="" title="${noneLabel}" aria-label="${noneLabel}"></button>`;
  return (
    none +
    choices
      .map(
        (c) =>
          `<button type="button" class="swatch" data-color="${c.color}" title="${escapeAttr(c.label)}" aria-label="${escapeAttr(c.label)}" style="--swatch:${c.color}"></button>`,
      )
      .join("")
  );
}

function escapeAttr(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const CSS = `
  :host { all: initial; }
  .bar {
    position: relative;
    font: 13px/1 system-ui, sans-serif; color: #1f2328;
  }
  .row, .panel {
    background: #fff; border: 1px solid #d0d7de; border-radius: 6px;
    box-shadow: 0 4px 12px rgb(0 0 0 / 0.12);
  }
  .row { display: flex; align-items: center; gap: 2px; padding: 3px; }
  .sep { width: 1px; height: 18px; margin: 0 3px; background: #d0d7de; }
  button {
    min-width: 28px; height: 26px; padding: 0 6px; border: 0; border-radius: 4px;
    background: transparent; color: inherit; font: inherit; cursor: pointer;
  }
  button:hover:not(:disabled) { background: #f3f4f6; }
  button[aria-pressed="true"], button[aria-expanded="true"] { background: #ddf4ff; color: #0969da; }
  button:disabled { color: #8c959f; cursor: default; }
  .strong { font-weight: 700; }
  .em { font-style: italic; font-family: Georgia, serif; }
  .glyph { display: inline-block; padding: 0 3px; font-weight: 600; line-height: 16px; }
  .color-glyph { border-bottom: 3px solid var(--current, currentColor); }
  .clear-glyph { position: relative; font-family: Georgia, serif; }
  .clear-glyph::after {
    content: ""; position: absolute; left: -1px; right: -1px; top: 50%;
    border-top: 1.5px solid currentColor; transform: rotate(-45deg);
  }
  .hint { margin: 0; color: #59636e; font-size: 11px; }

  .panel {
    position: absolute; right: 0; padding: 8px;
    display: flex; flex-direction: column; gap: 8px;
  }
  .panel[hidden] { display: none; }
  .bar[data-dir="up"] .panel { bottom: calc(100% + 4px); }
  .bar[data-dir="down"] .panel { top: calc(100% + 4px); }
  .swatches { display: grid; grid-template-columns: repeat(5, 24px); gap: 6px; }
  .swatch {
    min-width: 0; width: 24px; height: 24px; padding: 0; border-radius: 4px;
    background: var(--swatch); box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.15);
  }
  .swatch:hover:not(:disabled) { background: var(--swatch); box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.4); }
  .swatch[aria-pressed="true"] { background: var(--swatch); outline: 2px solid #0969da; outline-offset: 1px; }
  .swatch.none, .swatch.none:hover, .swatch.none[aria-pressed="true"] {
    background: linear-gradient(to top right, #fff calc(50% - 1px), #cf222e calc(50% - 1px) calc(50% + 1px), #fff calc(50% + 1px));
  }
  .heights { display: flex; gap: 4px; }
  .heights button { display: flex; flex-direction: column; align-items: center; gap: 3px; height: auto; padding: 4px 6px; font-size: 11px; }
  .sample { font-size: 16px; line-height: 1.2; padding: 0 2px; }
  .picker { display: flex; align-items: center; gap: 6px; cursor: pointer; white-space: nowrap; }
  .picker input { width: 28px; height: 22px; padding: 0; border: 1px solid #d0d7de; border-radius: 4px; background: none; cursor: pointer; }

  form.panel { flex-direction: row; align-items: center; gap: 4px; padding: 4px; }
  form input {
    width: 240px; height: 26px; padding: 0 6px; box-sizing: border-box;
    border: 1px solid #d0d7de; border-radius: 4px; font: inherit;
  }
  form input[aria-invalid="true"] { border-color: #cf222e; outline-color: #cf222e; }
  .apply { background: #0969da; color: #fff; }
  .apply:hover:not(:disabled) { background: #0860ca; }
`;
