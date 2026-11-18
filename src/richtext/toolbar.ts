import { toggleMark } from "prosemirror-commands";
import type { Mark, MarkType, Schema } from "prosemirror-model";
import type { Command } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { strokeIcon } from "../preview/icons";
import { createUiHost } from "../preview/inline";
import {
  HIGHLIGHT_HEIGHTS,
  escapeHtml,
  highlightBackground,
  safeUrl,
  type HighlightHeight,
  type TextAlign,
  type TextSize,
} from "../renderer/html";
import {
  canAlign,
  clearFormatting,
  currentAlign,
  hasFormatting,
  hasMovableItems,
  linkRange,
  markActive,
  markAt,
  moveItem,
  movableItem,
  setAlign,
  setMark,
} from "./commands";

// 編集中の要素の上に出すツールバー。サイトの CSS に影響されないよう Shadow DOM に入れ、<html> の直下に置く。
// 形式のスキーマにあるマークのボタンだけを出す

export interface ColorChoice {
  label: string;
  /** "#rrggbb" */
  color: string;
}

export interface ToolbarOptions {
  /** 編集中の ProseMirror（ツールバーより後に作るので関数で受ける） */
  view: () => EditorView;
  /** 編集する形式のスキーマ。これにあるマークのボタンだけを出す */
  schema: Schema;
  textColors: readonly ColorChoice[];
  highlightColors: readonly ColorChoice[];
}

export interface Toolbar {
  host: HTMLElement;
  /** 編集中の要素に合わせて置き直す（次のフレームで） */
  place(): void;
  /** 選択範囲の装飾をボタンの状態に映す */
  update(): void;
  /** リンクがあれば外し、無ければ URL の入力欄を開く */
  toggleLink(): void;
  /** カラーピッカーを開いている間は true（ピッカーにフォーカスが移っても編集を終えない） */
  pickerOpen(): boolean;
  destroy(): void;
}

type ColorPanelName = "color" | "highlight";
type PanelName = ColorPanelName | "link";

/** 文字の色・背景色のパネル。違うのはマークと、色から付ける属性だけ */
interface ColorPanelSpec {
  mark: MarkType;
  choices: readonly ColorChoice[];
  /** 「色なし」の見本のラベル */
  none: string;
  /** 色が付いていないときにピッカーに出す色 */
  fallback: string;
  /** パネルの閉じ方の案内 */
  hint: string;
  attrs(color: string): Record<string, string>;
}

const HEIGHT_LABELS: Record<HighlightHeight, string> = { hairline: "細線", bold: "太線", half: "半分", full: "全体" };
/** 行の揃えのボタン。アイコンは行の並び（揃えた側に寄せた横線。[左端, 右端] を上から 4 本） */
const ALIGN_BUTTONS: { align: TextAlign; title: string; lines: [number, number][] }[] = [
  { align: "left", title: "左詰め (Ctrl+Shift+L)", lines: [[2, 14], [2, 10], [2, 14], [2, 8]] },
  { align: "center", title: "中央 (Ctrl+Shift+E)", lines: [[2, 14], [4, 12], [2, 14], [5, 11]] },
  { align: "right", title: "右詰め (Ctrl+Shift+R)", lines: [[2, 14], [6, 14], [2, 14], [8, 14]] },
];

/**
 * 項目を動かすボタンのアイコン。項目（横棒）と、動く向きの太い矢印。
 * 上へは横棒の上に上向きの矢印、下へは横棒の下に下向きの矢印
 */
const MOVE_ICONS = {
  up: '<rect x="2" y="11.5" width="12" height="2.75" rx="1.25" fill="currentColor"/><path d="M8 9.25V2.25M4.25 6 8 2.25 11.75 6"/>',
  down: '<rect x="2" y="1.75" width="12" height="2.75" rx="1.25" fill="currentColor"/><path d="M8 6.75v7M4.25 10 8 13.75 11.75 10"/>',
};

function moveIcon(dir: keyof typeof MOVE_ICONS): string {
  return strokeIcon(MOVE_ICONS[dir], { strokeWidth: 2.25, size: "16" });
}

function alignIcon(lines: [number, number][]): string {
  const d = lines.map(([x1, x2], i) => `M${x1} ${3 + i * 3.5}H${x2}`).join("");
  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/></svg>`;
}

const SIZE_BUTTONS: { size: TextSize | null; label: string; title: string }[] = [
  { size: "small", label: "小", title: "文字を小さく" },
  { size: null, label: "中", title: "標準の大きさ" },
  { size: "large", label: "大", title: "文字を大きく" },
];

export function createToolbar(doc: Document, options: ToolbarOptions): Toolbar {
  const view = options.view;
  const m = options.schema.marks;
  let open: PanelName | null = null;
  /** 次に背景色を塗る高さ */
  let highlightHeight: HighlightHeight = "half";
  let picking = false;
  /** 項目を動かすボタンの説明に今使っている名前（項目・用語・説明）。変わったときだけ説明を書き換える */
  let movedUnit: string | null = null;
  let destroyed = false;

  const specs: Partial<Record<ColorPanelName, ColorPanelSpec>> = {};
  if (m.color) {
    specs.color = {
      mark: m.color,
      choices: options.textColors,
      none: "既定の色",
      fallback: "#000000",
      hint: "選んでいる色をもう一度クリックすると閉じます",
      attrs: (color) => ({ color }),
    };
  }
  if (m.highlight) {
    specs.highlight = {
      mark: m.highlight,
      choices: options.highlightColors,
      none: "背景色なし",
      fallback: options.highlightColors[0]?.color ?? "#fff176",
      hint: "選んでいる高さか色をもう一度クリックすると閉じます",
      attrs: (color) => ({ color, height: highlightHeight }),
    };
  }
  const heights = Object.keys(HIGHLIGHT_HEIGHTS) as HighlightHeight[];
  const button = (className: string, title: string, label: string, extra = ""): string =>
    `<button type="button" class="${className}" title="${title}"${extra}>${label}</button>`;
  const expandable = ' aria-expanded="false"';

  // ボタンの組。無い組は出さず、組の間に区切りを入れる
  const groups = [
    (m.strong ? button("strong", "太字 (Ctrl+B)", "B") : "") + (m.em ? button("em", "斜体 (Ctrl+I)", "I") : ""),
    m.size
      ? SIZE_BUTTONS.map((b) => `<button type="button" data-size="${b.size ?? ""}" title="${b.title}">${b.label}</button>`).join("")
      : "",
    (specs.color ? button("open-color", "文字の色", '<span class="glyph color-glyph">A</span>', expandable) : "") +
      (specs.highlight ? button("open-highlight", "背景色", '<span class="glyph highlight-glyph">A</span>', expandable) : ""),
    canAlign(options.schema)
      ? ALIGN_BUTTONS.map((b) => button("align", b.title, alignIcon(b.lines), ` data-align="${b.align}" aria-label="${b.title}"`)).join("")
      : "",
    m.link ? button("link", "リンク (Ctrl+K)", "リンク") : "",
    hasMovableItems(options.schema)
      ? // 説明（title・aria-label）は、カーソルの位置で動かすもの（項目・用語・説明）が変わるので update() で付ける
        button("move move-up", "", moveIcon("up")) + button("move move-down", "", moveIcon("down"))
      : "",
    button("clear", "書式を取り消す (Ctrl+\\)", '<span class="glyph clear-glyph">T</span>', ' aria-label="書式を取り消す"'),
  ];

  const { host, shadow } = createUiHost(doc, "tajushin-richtext-toolbar", {
    // 最初に置き場所を決めるまで隠す
    style: "visibility:hidden;",
    css: CSS,
    html: `
      <div class="bar">
        <div class="row">${groups.filter(Boolean).join('<span class="sep"></span>')}</div>
        ${specs.color ? colorPanelHtml("color", specs.color, "") : ""}
        ${
          specs.highlight
            ? colorPanelHtml(
                "highlight",
                specs.highlight,
                `<div class="heights">${heights
                  .map((h) => `<button type="button" data-height="${h}"><span class="sample">あ</span>${HEIGHT_LABELS[h]}</button>`)
                  .join("")}</div>`,
              )
            : ""
        }
        ${
          m.link
            ? `<form class="panel" data-panel="link" hidden>
                <input type="text" inputmode="url" spellcheck="false" placeholder="https://" aria-label="リンク先" />
                <button type="submit" class="apply">設定</button>
                <button type="button" class="cancel">取消</button>
              </form>`
            : ""
        }
      </div>`,
  });

  const $ = <T extends Element = HTMLButtonElement>(selector: string) => shadow.querySelector<T>(selector);
  const $$ = <T extends Element = HTMLButtonElement>(selector: string) => [...shadow.querySelectorAll<T>(selector)];
  const bar = $<HTMLElement>(".bar")!;
  const row = $<HTMLElement>(".row")!;
  const panels: Partial<Record<PanelName, HTMLElement>> = Object.fromEntries(
    $$<HTMLElement>(".panel").map((p) => [p.dataset.panel, p]),
  );
  const strongButton = $(".strong");
  const emButton = $(".em");
  const linkButton = $(".link");
  const clearButton = $(".clear")!;
  const moveUpButton = $(".move-up");
  const moveDownButton = $(".move-down");
  const sizeButtons = $$("[data-size]");
  const alignButtons = $$("[data-align]");
  const heightButtons = $$("[data-height]").map((button) => ({
    button,
    height: button.dataset.height as HighlightHeight,
    sample: button.querySelector<HTMLElement>(".sample")!,
  }));
  const colorGlyphButton = $(".open-color");
  const highlightGlyph = $<HTMLElement>(".highlight-glyph");
  const linkForm = $<HTMLFormElement>("form");
  const linkInput = $<HTMLInputElement>("form input");
  const colorPanels = (Object.keys(specs) as ColorPanelName[]).map((name) => ({
    name,
    ...specs[name]!,
    toggle: $(`.open-${name}`)!,
    swatches: [...panels[name]!.querySelectorAll<HTMLButtonElement>(".swatch")],
    picker: panels[name]!.querySelector<HTMLInputElement>("input")!,
  }));

  const run = (command: Command): void => {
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

  if (m.strong) strongButton?.addEventListener("click", () => run(toggleMark(m.strong!)));
  if (m.em) emButton?.addEventListener("click", () => run(toggleMark(m.em!)));
  for (const button of sizeButtons) {
    button.addEventListener("click", () => run(setMark(m.size!, button.dataset.size ? { size: button.dataset.size } : null)));
  }
  for (const button of alignButtons) {
    button.addEventListener("click", () => run(setAlign(button.dataset.align as TextAlign)));
  }
  linkButton?.addEventListener("click", () => toggleLink());
  clearButton.addEventListener("click", () => run(clearFormatting));
  moveUpButton?.addEventListener("click", () => run(moveItem(-1)));
  moveDownButton?.addEventListener("click", () => run(moveItem(1)));

  // ── 文字の色・背景色 ──
  for (const panel of colorPanels) {
    panel.toggle.addEventListener("click", () => setPanel(open === panel.name ? null : panel.name));
    for (const swatch of panel.swatches) {
      swatch.addEventListener("click", () => {
        if (isSelected(swatch)) return closePanel();
        const color = swatch.dataset.color;
        run(setMark(panel.mark, color ? panel.attrs(color) : null));
      });
    }
    const picker = panel.picker;
    picker.addEventListener("input", () => run(setMark(panel.mark, panel.attrs(picker.value))));
    // カラーピッカーはブラウザの別の窓で開くことがあり、その間はフォーカスが外れたように見える
    picker.addEventListener("click", () => (picking = true));
    picker.addEventListener("change", () => {
      picking = false;
      view().focus();
    });
    picker.addEventListener("blur", () => (picking = false));
  }
  for (const { button, height } of heightButtons) {
    button.addEventListener("click", () => {
      if (isSelected(button)) return closePanel();
      highlightHeight = height;
      // すでに背景色があれば、その色のまま高さだけ変える
      const current = markAt(view().state, m.highlight!);
      if (current) run(setMark(m.highlight!, specs.highlight!.attrs(String(current.attrs.color))));
      else update();
    });
  }

  // ── リンク ──
  function toggleLink(): void {
    if (!m.link || !linkInput) return;
    const range = linkRange(view().state);
    if (range) {
      view().dispatch(view().state.tr.removeMark(range.from, range.to, m.link));
      return;
    }
    if (view().state.selection.empty) return;
    setPanel("link");
    linkInput.value = "";
    linkInput.removeAttribute("aria-invalid");
    linkInput.focus();
  }
  if (m.link && linkForm && linkInput) {
    const link = m.link;
    linkForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const href = linkInput.value.trim();
      if (!href || safeUrl(href) !== href) {
        linkInput.setAttribute("aria-invalid", "true");
        return;
      }
      const { from, to } = view().state.selection;
      view().dispatch(view().state.tr.addMark(from, to, link.create({ href })));
      closePanel();
    });
    $(".cancel")!.addEventListener("click", () => closePanel());
    linkInput.addEventListener("input", () => linkInput.removeAttribute("aria-invalid"));
  }
  shadow.addEventListener("keydown", (e) => {
    if ((e as KeyboardEvent).key === "Escape" && open) {
      e.preventDefault();
      closePanel();
    }
  });

  // ── 開閉と表示 ──

  function setPanel(next: PanelName | null): void {
    open = next;
    for (const [name, panel] of Object.entries(panels)) panel.hidden = name !== next;
    for (const panel of colorPanels) panel.toggle.setAttribute("aria-expanded", String(next === panel.name));
    if (next === "highlight") {
      const current = markAt(view().state, m.highlight!);
      if (current) highlightHeight = current.attrs.height as HighlightHeight;
    }
    update();
  }

  /** パネルを閉じる。focus: エディタにフォーカスを戻す（エディタを押して閉じるときは要らない） */
  function closePanel(focus = true): void {
    setPanel(null);
    if (focus) view().focus();
  }

  // 置き場所を決めるには配置を読むので、打つたびに読まず、フレームごとにまとめる
  let placeFrame = 0;
  function schedulePlace(): void {
    cancelAnimationFrame(placeFrame);
    placeFrame = requestAnimationFrame(place);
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
    host.style.visibility = "";
    // パネルは文字に重ならない向きに開く。上に入らなければ下に開く
    const panel = open ? panels[open] : undefined;
    const panelHeight = panel ? panel.getBoundingClientRect().height : 0;
    bar.dataset.dir = above && top - panelHeight - 4 >= 4 ? "up" : "down";
  }

  function update(): void {
    if (destroyed) return;
    const state = view().state;
    if (m.strong) strongButton?.setAttribute("aria-pressed", String(markActive(state, m.strong)));
    if (m.em) emButton?.setAttribute("aria-pressed", String(markActive(state, m.em)));

    if (m.size) {
      const size = (markAt(state, m.size)?.attrs.size as string | undefined) ?? "";
      for (const button of sizeButtons) button.setAttribute("aria-pressed", String(button.dataset.size === size));
    }

    const align = currentAlign(state);
    for (const button of alignButtons) button.setAttribute("aria-pressed", String(button.dataset.align === align));

    const current: Partial<Record<ColorPanelName, Mark>> = {};
    for (const panel of colorPanels) {
      const mark = markAt(state, panel.mark);
      const color = mark ? String(mark.attrs.color) : "";
      if (mark) current[panel.name] = mark;
      for (const swatch of panel.swatches) swatch.setAttribute("aria-pressed", String(swatch.dataset.color === color));
      if (!picking) panel.picker.value = color || panel.fallback;
    }
    colorGlyphButton?.style.setProperty("--current", current.color ? String(current.color.attrs.color) : "currentColor");
    if (specs.highlight) {
      const highlight = current.highlight;
      highlightGlyph!.style.backgroundImage = highlight
        ? highlightBackground(String(highlight.attrs.color), highlight.attrs.height as HighlightHeight)
        : "none";
      const sampleColor = highlight ? String(highlight.attrs.color) : specs.highlight.fallback;
      for (const { button, height, sample } of heightButtons) {
        button.setAttribute("aria-pressed", String(height === highlightHeight));
        sample.style.backgroundImage = highlightBackground(sampleColor, height);
      }
    }

    clearButton.disabled = !hasFormatting(state);
    // 動かすもの（項目・用語・説明）はカーソルの位置で決まるので、説明もそれに合わせる（変わったときだけ書き換える）
    const item = movableItem(state);
    const unit = item?.label ?? "項目";
    for (const [button, can, key, word] of [
      [moveUpButton, item?.up === true, "↑", "上へ"],
      [moveDownButton, item?.down === true, "↓", "下へ"],
    ] as const) {
      if (!button) continue;
      button.disabled = !can;
      if (unit !== movedUnit) {
        button.title = `${unit}を${word} (Alt+${key})`;
        button.setAttribute("aria-label", `${unit}を${word}`);
      }
    }
    movedUnit = unit;

    if (linkButton) {
      const inLink = linkRange(state) !== null;
      linkButton.setAttribute("aria-pressed", String(inLink));
      linkButton.title = inLink ? "リンクを外す (Ctrl+K)" : "リンク (Ctrl+K)";
      linkButton.disabled = !inLink && state.selection.empty;
    }
    schedulePlace();
  }

  return {
    host,
    place: schedulePlace,
    update,
    toggleLink,
    pickerOpen: () => picking,
    destroy(): void {
      destroyed = true;
      cancelAnimationFrame(placeFrame);
      doc.removeEventListener("mousedown", onDocumentMouseDown, true);
      host.remove();
    },
  };
}

/** 押してもパネルを閉じないもの: 色見本・高さ・ピッカー・リンクの入力欄と、パネルを開くボタン（開閉は自分で行う） */
const KEEP_PANEL_OPEN = ".swatch, [data-height], .picker, form, .open-color, .open-highlight";

/** 選んでいる色の見本・高さか（もう一度押したらパネルを閉じる） */
function isSelected(button: HTMLElement): boolean {
  return button.getAttribute("aria-pressed") === "true";
}

/** 色のパネル。extra はパネルの先頭に置くもの（背景色の高さ） */
function colorPanelHtml(name: ColorPanelName, spec: ColorPanelSpec, extra: string): string {
  const swatch = (color: string, label: string, className: string): string =>
    `<button type="button" class="${className}" data-color="${escapeHtml(color)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" style="--swatch:${escapeHtml(color)}"></button>`;
  return `
    <div class="panel" data-panel="${name}" hidden>
      ${extra}
      <div class="swatches">${swatch("", spec.none, "swatch none")}${spec.choices.map((c) => swatch(c.color, c.label, "swatch")).join("")}</div>
      <label class="picker"><input type="color" /> その他の色</label>
      <p class="hint">${spec.hint}</p>
    </div>`;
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
  .align, .move { display: inline-grid; place-items: center; padding: 0; }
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
