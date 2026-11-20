import { isRestricted } from "../core/index";
import {
  HIGHLIGHT_HEIGHTS,
  checkAttribute,
  highlightBackground,
  normalizeHexColor,
  parseHighlightBackground,
  parseTextAlign,
  readStyle,
  sanitizeHtml,
  type HighlightHeight,
  type HtmlAllowList,
  type ValueCheck,
} from "./html";

// リッチテキストの形式の宣言（CORE_DESIGN.md 13.1）。DOM も ProseMirror も使わない（サーバーの描画でも読む）。
// 形式は値の形（構造と装飾）を宣言し、そこから Renderer の許可リストを作る。
// その場の編集（tajushin/richtext）は、同じ宣言から ProseMirror のスキーマとツールバーを作る。
// 装飾（マーク）は書き出す HTML（要素と、その属性・style・class）で宣言する。マーク 1 つは要素 1 つで、
// 属性・style・class の値がマークの属性になる

/** 値の形。inline は段落の無い 1 つの文、paragraphs は段落（p）、list は項目（li）、dl は用語と説明の組 */
export type TextStructure = "inline" | "paragraphs" | "list" | "dl";

/** 色の役割（class で書き、見た目は CSS 変数で決める）。color は既定の色（CSS 変数の既定値） */
export interface ColorRole {
  name: string;
  label: string;
  color: string;
}

/** パレットの色（style にそのまま書く） */
export interface ColorChoice {
  label: string;
  /** "#rrggbb" */
  color: string;
}

/** マークの属性 1 つ */
export interface AttributeRule {
  /** 値の検査。正規形を返し、許さない値なら null。href・src は、検査の前に safeUrl を通す */
  check: ValueCheck;
  /** 入力欄に出す名前（リンクの追加の属性） */
  label?: string;
  /** これが無い（検査に通らない）要素は、このマークにしない（リンクの href） */
  required?: boolean;
  /** 公開の描画でだけ出す（その場の編集の表示と、編集モードの描画には出さない。値には持つ） */
  publishOnly?: boolean;
  /** この属性を編集できる人を絞る（mountEditor の allowedCapabilities） */
  capabilities?: readonly string[];
}

/** 候補の 1 つ。value が null なら、マークを外す */
export interface MarkChoice {
  value: string | null;
  label: string;
  title?: string;
}

/** ツールバーの部品 */
export type MarkControl =
  /** 属性の無いマーク（class の候補が 1 つだけのものを含む）を付け外しする。key は ProseMirror のキーの名前（"Mod-b"） */
  | { kind: "toggle"; key?: string; glyph?: string; title?: string }
  /** マークの属性 1 つ（属性・style・class の組の名前）を候補から選ぶ */
  | { kind: "choice"; attr: string; choices: readonly MarkChoice[] }
  /** 文字の色。役割は class の組 "role"、パレットの色と色ピッカーの色は style の color */
  | { kind: "color"; roles: readonly ColorRole[]; colors: readonly ColorChoice[]; custom: boolean }
  /** 背景色。役割は class の組 "role" と "height"、パレットの色と色ピッカーの色は style の background-image */
  | {
      kind: "highlight";
      roles: readonly ColorRole[];
      colors: readonly ColorChoice[];
      custom: boolean;
      heights: readonly HighlightHeight[];
    }
  /** リンク（属性 href）。anchors はページ内の候補、newTab は新しいタブ（target・rel） */
  | { kind: "link"; anchors: boolean; newTab: boolean };

/** 標準のマークの種類。編集側が、貼り付けで来る形の読み方を足すのに使う（標準のマークの関数が付ける） */
export type StandardMark = "strong" | "italic" | "underline" | "size" | "color" | "highlight" | "link";

/** 装飾（マーク）。書き出す HTML で宣言する */
export interface TextMark {
  /** 形式の中で一意。ProseMirror のマークの名前にもなる */
  name: string;
  /** ツールバー・案内に出す名前 */
  label: string;
  /** 書き出す要素（小文字） */
  tag: string;
  /** 要素に付ける属性 */
  attributes?: Readonly<Record<string, AttributeRule>>;
  /** style に書く CSS のプロパティと、値の検査 */
  styles?: Readonly<Record<string, ValueCheck>>;
  /** class に書く名前の候補を、マークの属性ごとに。候補が 1 つなら常に付く */
  classes?: Readonly<Record<string, readonly string[]>>;
  control: MarkControl;
  /** この装飾を付け外しできる人を絞る（mountEditor の allowedCapabilities） */
  capabilities?: readonly string[];
  /** class ごとの既定の見た目（CSS の宣言）。textFormatCss が集める */
  css?: Readonly<Record<string, string>>;
  standard?: StandardMark;
}

/** マークの属性の値（キーは属性の名前・style のプロパティ・class の組の名前。無いものは null） */
export type MarkAttrs = Record<string, string | null>;

export interface TextFormatSpec {
  /** props の richText の format に書く名前 */
  name: string;
  structure: TextStructure;
  /** 使う装飾。並び順が入れ子の順（外側から） */
  marks: readonly TextMark[];
  /** 行・段落・項目ごとの揃えを持つか。dl には無い。既定は false */
  align?: boolean;
  /** inline だけ。Enter で編集を終えるか（"exit"、既定）、改行するか（"break"） */
  enter?: "exit" | "break";
  /** 空のときに出す案内 */
  placeholder?: string;
}

export interface TextFormat {
  readonly name: string;
  readonly structure: TextStructure;
  readonly marks: readonly TextMark[];
  readonly align: boolean;
  readonly enter: "exit" | "break";
  readonly placeholder: string | undefined;
  /** 編集用の許可リスト。公開でだけ出す属性（publishOnly）を除く */
  readonly allowList: HtmlAllowList;
  /** 公開用の許可リスト */
  readonly publishAllowList: HtmlAllowList;
}

/** 構造が使う要素。マークには使えない */
const STRUCTURE_TAGS: Readonly<Record<TextStructure, readonly string[]>> = {
  inline: ["br"],
  paragraphs: ["p", "br"],
  list: ["li", "br"],
  dl: ["div", "dt", "dd", "br"],
};
const RESERVED_TAGS = new Set(Object.values(STRUCTURE_TAGS).flat());
/** 揃えを書く要素（inline は行の span） */
const ALIGNED_TAG: Readonly<Record<Exclude<TextStructure, "dl">, string>> = { inline: "span", paragraphs: "p", list: "li" };
/** inline の行の span が使う style。span のマークには使えない */
const LINE_STYLES = new Set(["display", "text-align"]);
const CLASS_NAME = /^-?[_a-zA-Z][_a-zA-Z0-9-]*$/;
const ATTRIBUTE_NAME = /^[a-z][a-z0-9_.:-]*$/;

/** 形式を宣言する。宣言に誤りがあれば例外を投げる */
export function defineTextFormat(spec: TextFormatSpec): TextFormat {
  if (typeof spec.name !== "string" || !spec.name.trim()) throw new Error("リッチテキストの形式の name が空です");
  const fail = (message: string): never => {
    throw new Error(`リッチテキストの形式 "${spec.name}": ${message}`);
  };
  if (!Object.hasOwn(STRUCTURE_TAGS, spec.structure)) fail(`structure "${String(spec.structure)}" は使えません`);
  const align = spec.align ?? false;
  if (align && spec.structure === "dl") fail("dl は揃え（align）を持てません");
  if (spec.enter !== undefined && spec.structure !== "inline") fail("enter は structure が inline のときだけ書けます");
  if (spec.enter !== undefined && spec.enter !== "exit" && spec.enter !== "break") fail(`enter "${String(spec.enter)}" は使えません`);
  checkMarks(spec.marks, fail);
  const marks = Object.freeze([...spec.marks]);
  const base = { name: spec.name, structure: spec.structure, marks, align };
  return Object.freeze({
    ...base,
    enter: spec.enter ?? "exit",
    placeholder: spec.placeholder,
    allowList: allowListOf(base, false),
    publishAllowList: allowListOf(base, true),
  });
}

function checkMarks(marks: readonly TextMark[], fail: (message: string) => never): void {
  const names = new Set<string>();
  /** 要素ごとに、使われた属性・style・class の名前と、使ったマーク */
  const claimed = new Map<string, string>();
  const claim = (key: string, what: string, mark: TextMark): void => {
    const owner = claimed.get(key);
    if (owner !== undefined) fail(`マーク "${owner}" と "${mark.name}" が、<${mark.tag}> の同じ${what}を使っています`);
    claimed.set(key, mark.name);
  };
  for (const mark of marks) {
    if (typeof mark.name !== "string" || !mark.name) fail("名前の無いマークがあります");
    if (names.has(mark.name)) fail(`マーク "${mark.name}" が 2 つあります`);
    names.add(mark.name);
    const tag = mark.tag;
    if (!/^[a-z][a-z0-9-]*$/.test(tag)) fail(`マーク "${mark.name}" の要素 "${tag}" は、小文字の要素名で書いてください`);
    if (RESERVED_TAGS.has(tag)) fail(`マーク "${mark.name}" に、構造が使う要素 <${tag}> は使えません`);

    const keys = new Set<string>();
    const addKey = (key: string): void => {
      if (keys.has(key)) fail(`マーク "${mark.name}" の属性の名前 "${key}" が重なっています`);
      keys.add(key);
    };
    for (const [name, rule] of Object.entries(mark.attributes ?? {})) {
      addKey(name);
      if (!ATTRIBUTE_NAME.test(name)) fail(`マーク "${mark.name}" の属性の名前 "${name}" は使えません`);
      if (name === "style" || name === "class") {
        fail(`マーク "${mark.name}": ${name} は attributes ではなく ${name === "style" ? "styles" : "classes"} に書いてください`);
      }
      if (typeof rule.check !== "function") fail(`マーク "${mark.name}" の属性 "${name}" に検査（check）がありません`);
      if (name.startsWith("on")) {
        const capabilities = [...(rule.capabilities ?? []), ...(mark.capabilities ?? [])];
        if (!rule.publishOnly || !capabilities.includes("script")) {
          fail(`マーク "${mark.name}" の属性 "${name}" には、publishOnly と、capabilities の "script" が要ります`);
        }
      }
      claim(`${tag} @${name}`, "属性", mark);
    }
    for (const property of Object.keys(mark.styles ?? {})) {
      addKey(property);
      if (tag === "span" && LINE_STYLES.has(property)) fail(`マーク "${mark.name}": span の style "${property}" は行が使うので使えません`);
      claim(`${tag} style:${property}`, " style のプロパティ", mark);
    }
    for (const [group, names] of Object.entries(mark.classes ?? {})) {
      addKey(group);
      if (names.length === 0) fail(`マーク "${mark.name}" の class の組 "${group}" に名前がありません`);
      for (const name of names) {
        if (!CLASS_NAME.test(name)) fail(`マーク "${mark.name}" の class の名前 "${name}" は使えません`);
        claim(`${tag} .${name}`, " class の名前", mark);
      }
    }
    if (!identifiedByTag({ marks }, mark) && keys.size === 0) {
      fail(`マーク "${mark.name}" は <${tag}> だけでは見分けられないので、classes・styles・attributes のどれかを持たせてください`);
    }
    checkControl(mark, fail);
  }
}

function checkControl(mark: TextMark, fail: (message: string) => never): void {
  const control = mark.control;
  const of = `マーク "${mark.name}" の部品（${control?.kind}）`;
  switch (control?.kind) {
    case "toggle":
      // 押すだけで付けられる形（候補が 1 つの class の組だけ）でないと、付けたときの属性が決まらない
      if (mark.styles && Object.keys(mark.styles).length > 0) fail(`${of}: style を持つマークは切り替えにできません`);
      if (Object.values(mark.attributes ?? {}).some((rule) => rule.required)) fail(`${of}: 必ず要る属性を持つマークは切り替えにできません`);
      if (Object.values(mark.classes ?? {}).some((names) => names.length !== 1)) fail(`${of}: 候補が 2 つ以上の class の組を持つマークは切り替えにできません`);
      return;
    case "choice":
      if (!markAttrNames(mark).includes(control.attr)) fail(`${of}: 属性 "${control.attr}" がマークにありません`);
      return;
    case "color":
    case "highlight": {
      // 役割は、classes.role の同じ位置の class で書く（背景色の高さも、classes.height の同じ位置）
      const roles = mark.classes?.role ?? [];
      if (control.roles.length > 0 && roles.length !== control.roles.length) fail(`${of}: class の組 "role" に、役割と同じ数の名前が要ります`);
      const heights = mark.classes?.height ?? [];
      if (control.kind === "highlight" && control.roles.length > 0 && heights.length !== control.heights.length) {
        fail(`${of}: class の組 "height" に、高さと同じ数の名前が要ります`);
      }
      const property = control.kind === "color" ? "color" : "background-image";
      if ((control.colors.length > 0 || control.custom) && !mark.styles?.[property]) fail(`${of}: パレットの色には style の ${property} が要ります`);
      return;
    }
    case "link":
      if (!mark.attributes?.href?.required) fail(`${of}: 必ず要る属性 href が要ります`);
      return;
    default:
      fail(`マーク "${mark.name}" の部品（control）が無いか、使えない種類です`);
  }
}

function allowListOf(format: Pick<TextFormat, "structure" | "marks" | "align">, publish: boolean): HtmlAllowList {
  const tags: Record<string, string[]> = {};
  const styles: Record<string, Record<string, ValueCheck>> = {};
  const classes: Record<string, string[]> = {};
  const attributes: Record<string, Record<string, ValueCheck>> = {};
  const allow = (tag: string, ...names: string[]): void => {
    const list = (tags[tag] ??= []);
    for (const name of names) if (!list.includes(name)) list.push(name);
  };
  for (const tag of STRUCTURE_TAGS[format.structure]) allow(tag);
  if (format.align && format.structure !== "dl") {
    const tag = ALIGNED_TAG[format.structure];
    allow(tag, "style");
    (styles[tag] ??= {})["text-align"] = parseTextAlign;
    if (format.structure === "inline") styles.span!.display = (value) => (value.trim().toLowerCase() === "block" ? "block" : null);
  }
  for (const mark of format.marks) {
    allow(mark.tag);
    for (const [name, rule] of Object.entries(mark.attributes ?? {})) {
      if (rule.publishOnly && !publish) continue;
      allow(mark.tag, name);
      (attributes[mark.tag] ??= {})[name] = rule.check;
    }
    if (mark.styles && Object.keys(mark.styles).length > 0) {
      allow(mark.tag, "style");
      Object.assign((styles[mark.tag] ??= {}), mark.styles);
    }
    if (mark.classes && Object.keys(mark.classes).length > 0) {
      allow(mark.tag, "class");
      (classes[mark.tag] ??= []).push(...Object.values(mark.classes).flat());
    }
  }
  // 必ず要る属性（この描き方で出すもの）が無い要素は、どのマークでもないので、タグを外す（readMarkAttrs と同じ見方）。
  // 同じ要素を使うマークが複数あれば、どのマークにも必ず要る属性だけにする（ほかのマークの要素を外さないように）。
  // 構造（段落・項目、揃えのある 1 行の形式の行の span）にも使う要素は、マークでなくても出るので外さない
  const structural = new Set<string>(STRUCTURE_TAGS[format.structure]);
  if (format.align && format.structure !== "dl") structural.add(ALIGNED_TAG[format.structure]);
  const required: Record<string, string[]> = {};
  for (const tag of new Set(format.marks.map((mark) => mark.tag))) {
    if (structural.has(tag)) continue;
    const lists = format.marks
      .filter((mark) => mark.tag === tag)
      .map((mark) => Object.entries(mark.attributes ?? {}).flatMap(([name, rule]) => (rule.required && (publish || !rule.publishOnly) ? [name] : [])));
    const common = lists.reduce((a, b) => a.filter((name) => b.includes(name)));
    if (common.length > 0) required[tag] = common;
  }
  return { tags, styles, classes, attributes, required };
}

/** 形式の許可リストに値を通す。mode は描画の ctx.mode。"edit" なら公開でだけ出す属性も落とす */
export function sanitizeText(value: string, format: TextFormat, mode: "edit" | "publish"): string {
  return sanitizeHtml(value, mode === "publish" ? format.publishAllowList : format.allowList);
}

// ── マークの読み書き（DOM を使わない。tajushin/richtext と、保存の検査が使う） ──

/** マークを要素だけで見分けられるか（形式のほかのマークと要素が違い、span でない） */
export function identifiedByTag(format: Pick<TextFormat, "marks">, mark: TextMark): boolean {
  return mark.tag !== "span" && format.marks.every((other) => other === mark || other.tag !== mark.tag);
}

/**
 * 要素の属性から、そのマークの属性を読む。このマークの要素でなければ null。
 * attribute は要素の属性の生の値（無ければ null）を返す関数。style は書かれた文字列のまま検査に通す
 */
export function readMarkAttrs(mark: TextMark, attribute: (name: string) => string | null, byTag: boolean): MarkAttrs | null {
  const attrs: MarkAttrs = {};
  let found = false;
  for (const [name, rule] of Object.entries(mark.attributes ?? {})) {
    const raw = attribute(name);
    const value = raw === null ? null : checkAttribute(name, raw, rule.check);
    if (rule.required && value === null) return null;
    if (value !== null) found = true;
    attrs[name] = value;
  }
  // class・style は、そのマークが持つときだけ読む（span には装飾が 1 つずつ付き、マークごとに読むため）
  const classes = Object.entries(mark.classes ?? {});
  const classList = classes.length > 0 ? (attribute("class") ?? "").split(/\s+/) : [];
  for (const [group, names] of classes) {
    const name = names.find((n) => classList.includes(n)) ?? null;
    if (name !== null) found = true;
    attrs[group] = name;
  }
  const styles = Object.entries(mark.styles ?? {});
  const style = styles.length > 0 ? new Map(readStyle(attribute("style") ?? "")) : null;
  for (const [property, check] of styles) {
    const raw = style?.get(property);
    const value = raw === undefined ? null : check(raw);
    if (value) found = true;
    attrs[property] = value || null;
  }
  return byTag || found ? attrs : null;
}

/**
 * マークを書き出すときの属性（[名前, 値] の並び）。属性は宣言の順、その後に class・style を正規形で。
 * publish が false なら、公開でだけ出す属性を除く（その場の編集の表示）
 */
export function markAttributes(mark: TextMark, attrs: MarkAttrs, publish: boolean): [string, string][] {
  const out: [string, string][] = [];
  for (const [name, rule] of Object.entries(mark.attributes ?? {})) {
    const value = attrs[name];
    if (value != null && (publish || !rule.publishOnly)) out.push([name, value]);
  }
  const names = Object.keys(mark.classes ?? {}).flatMap((group) => (attrs[group] ? [attrs[group]!] : []));
  if (names.length > 0) out.push(["class", names.join(" ")]);
  const declarations = Object.keys(mark.styles ?? {}).flatMap((property) =>
    attrs[property] ? [`${property}: ${attrs[property]}`] : [],
  );
  if (declarations.length > 0) out.push(["style", declarations.join("; ")]);
  return out;
}

/** マークの属性の名前（属性・class の組・style のプロパティ）。ProseMirror のマークの属性と同じ */
export function markAttrNames(mark: TextMark): string[] {
  return [...Object.keys(mark.attributes ?? {}), ...Object.keys(mark.classes ?? {}), ...Object.keys(mark.styles ?? {})];
}

/** マークの属性を全部 null にしたもの（付け替えるときの土台） */
export function emptyMarkAttrs(mark: TextMark): MarkAttrs {
  return Object.fromEntries(markAttrNames(mark).map((name) => [name, null]));
}

/** マークを切り替えで付けるときの属性（候補が 1 つの class の組は、その名前） */
export function toggleAttrs(mark: TextMark): MarkAttrs {
  const attrs = emptyMarkAttrs(mark);
  for (const [group, names] of Object.entries(mark.classes ?? {})) if (names.length === 1) attrs[group] = names[0]!;
  return attrs;
}

/**
 * マークのうち、利用者に許されていないもの。mark はマークそのもの（capabilities）が、attributes は値のある属性のうち
 * その属性の capabilities が許されていないもの。貼り付けの読み込みと、保存の検査が同じ規則で見る
 */
export function restrictedParts(
  mark: TextMark,
  attrs: Readonly<MarkAttrs>,
  allowed: readonly string[] | undefined,
): { mark: boolean; attributes: string[] } {
  return {
    mark: isRestricted(mark.capabilities, allowed),
    attributes: Object.entries(mark.attributes ?? {}).flatMap(([name, rule]) =>
      attrs[name] != null && isRestricted(rule.capabilities, allowed) ? [name] : [],
    ),
  };
}

// ── 見た目（CSS） ──

/**
 * 形式の、class で書く装飾の既定の見た目（CSS）。サイトの CSS より先に読み込み、CSS 変数か規則で上書きする。
 * 同じ class に違う見た目を宣言した形式を渡すと、例外を投げる（名前はサイト全体で 1 つの見た目を指すため）
 */
export function textFormatCss(...formats: readonly TextFormat[]): string {
  const rules = new Map<string, string>();
  for (const format of formats) {
    for (const mark of format.marks) {
      for (const [name, declarations] of Object.entries(mark.css ?? {})) {
        const previous = rules.get(name);
        if (previous !== undefined && previous !== declarations) {
          throw new Error(`class "${name}" の既定の見た目が、形式によって違います（${previous} / ${declarations}）。見た目は CSS 変数で変えてください`);
        }
        rules.set(name, declarations);
      }
    }
  }
  return [...rules].map(([name, declarations]) => `.${name} {\n  ${declarations};\n}\n`).join("");
}

// ── 標準のマーク ──

/** 文字の色の、パレットの既定 */
export const DEFAULT_TEXT_COLORS: readonly ColorChoice[] = [
  { label: "黒", color: "#1f2328" },
  { label: "灰", color: "#6b7280" },
  { label: "赤", color: "#dc2626" },
  { label: "橙", color: "#ea580c" },
  { label: "黄", color: "#ca8a04" },
  { label: "緑", color: "#16a34a" },
  { label: "青", color: "#2563eb" },
  { label: "紫", color: "#9333ea" },
  { label: "桃", color: "#db2777" },
];

/** 背景色の、パレットの既定 */
export const DEFAULT_HIGHLIGHT_COLORS: readonly ColorChoice[] = [
  { label: "黄", color: "#fff176" },
  { label: "橙", color: "#ffcc80" },
  { label: "赤", color: "#ef9a9a" },
  { label: "桃", color: "#f8bbd0" },
  { label: "紫", color: "#d1c4e9" },
  { label: "青", color: "#90caf9" },
  { label: "水", color: "#b2ebf2" },
  { label: "緑", color: "#c5e1a5" },
  { label: "灰", color: "#e0e0e0" },
];

/** 文字の色の、役割の既定。CSS 変数は基本ブロックセットの色（--tajushin-color-accent・--tajushin-color-muted）と同じ */
export const DEFAULT_TEXT_ROLES: readonly ColorRole[] = [
  { name: "accent", label: "アクセント", color: "#2563eb" },
  { name: "muted", label: "控えめ", color: "#6b7280" },
];

/** 背景色の、役割の既定 */
export const DEFAULT_HIGHLIGHT_ROLES: readonly ColorRole[] = [{ name: "marker", label: "マーカー", color: "#fff176" }];

/** 大きさの段階 1 つ。name の無い段階は標準の大きさ（印を付けない）。size は既定の大きさ（CSS 変数の既定値） */
export interface SizeStep {
  name?: string;
  label: string;
  title?: string;
  size?: string;
}

/** 標準の名前の大きさの既定値（size を省いたときに使う） */
const STANDARD_SIZES: Readonly<Record<string, string>> = { small: "0.8em", large: "1.25em" };

export const DEFAULT_SIZE_STEPS: readonly SizeStep[] = [
  { name: "small", label: "小", title: "文字を小さく" },
  { label: "中", title: "標準の大きさ" },
  { name: "large", label: "大", title: "文字を大きく" },
];

const ALL_HEIGHTS = Object.keys(HIGHLIGHT_HEIGHTS) as HighlightHeight[];

/** 重要（<strong>）。ツールバーの名前は見た目（太字）ではなく意味で付ける */
export function strongMark(options: { label?: string } = {}): TextMark {
  const label = options.label ?? "重要";
  return {
    name: "strong",
    label,
    tag: "strong",
    standard: "strong",
    control: { kind: "toggle", key: "Mod-b", glyph: "B", title: `${label}（太字で表示）` },
  };
}

/** 斜体（<span class="tajushin-italic">）。<em> は強勢を表し、見た目の斜体ではないので使わない */
export function italicMark(options: { label?: string } = {}): TextMark {
  return {
    name: "italic",
    label: options.label ?? "斜体",
    tag: "span",
    standard: "italic",
    classes: { italic: ["tajushin-italic"] },
    css: { "tajushin-italic": "font-style: var(--tajushin-italic, italic)" },
    control: { kind: "toggle", key: "Mod-i", glyph: "I" },
  };
}

/** 下線（<span class="tajushin-underline">）。<u> は注記を表し、見た目の下線ではないので使わない */
export function underlineMark(options: { label?: string } = {}): TextMark {
  return {
    name: "underline",
    label: options.label ?? "下線",
    tag: "span",
    standard: "underline",
    classes: { underline: ["tajushin-underline"] },
    css: { "tajushin-underline": "text-decoration: var(--tajushin-underline, underline)" },
    control: { kind: "toggle", key: "Mod-u", glyph: "U" },
  };
}

/** 文字の大きさ（<span class="tajushin-size-<名前>">）。大きさは CSS 変数（--tajushin-size-<名前>）で変える */
export function sizeMark(options: { steps?: readonly SizeStep[]; label?: string } = {}): TextMark {
  const steps = options.steps ?? DEFAULT_SIZE_STEPS;
  const named = steps.filter((step): step is SizeStep & { name: string } => step.name !== undefined);
  const css: Record<string, string> = {};
  for (const step of named) {
    const size = step.size ?? STANDARD_SIZES[step.name];
    if (size === undefined) throw new Error(`大きさの段階 "${step.name}" に既定の大きさ（size）がありません`);
    css[`tajushin-size-${step.name}`] = `font-size: var(--tajushin-size-${step.name}, ${size})`;
  }
  const choices: MarkChoice[] = steps.map((step) => ({
    value: step.name === undefined ? null : `tajushin-size-${step.name}`,
    label: step.label,
    title: step.title,
  }));
  // 標準の大きさに戻す段階が無ければ、先頭に足す
  if (named.length === steps.length) choices.unshift({ value: null, label: "標準", title: "標準の大きさ" });
  return {
    name: "size",
    label: options.label ?? "大きさ",
    tag: "span",
    standard: "size",
    classes: { size: named.map((step) => `tajushin-size-${step.name}`) },
    css,
    control: { kind: "choice", attr: "size", choices },
  };
}

interface ColorOptions {
  /** 役割（class で書き、CSS で変わる） */
  roles?: readonly ColorRole[];
  /** パレットの色（style にそのまま書く） */
  colors?: readonly ColorChoice[];
  /** 色ピッカーで好きな色を選べるか。false なら、役割とパレットの色だけを許す */
  custom?: boolean;
  label?: string;
}

/** パレットの色（と、custom なら好きな色）だけを通す検査 */
function colorCheck(colors: readonly ColorChoice[], custom: boolean): ValueCheck {
  const allowed = new Set(colors.map((c) => normalizeHexColor(c.color)));
  return (value) => {
    const color = normalizeHexColor(value);
    return color && (custom || allowed.has(color)) ? color : null;
  };
}

function checkRoles(roles: readonly ColorRole[], reserved: readonly string[] = []): void {
  for (const role of roles) {
    if (!/^[a-z][a-z0-9-]*$/.test(role.name) || reserved.includes(role.name)) throw new Error(`色の役割の名前 "${role.name}" は使えません`);
    if (!normalizeHexColor(role.color)) throw new Error(`色の役割 "${role.name}" の既定の色 "${role.color}" は #rrggbb で書いてください`);
  }
}

/** 文字の色。役割は <span class="tajushin-color-<名前>">、パレットの色と色ピッカーの色は <span style="color: #rrggbb"> */
export function colorMark(options: ColorOptions = {}): TextMark {
  const roles = options.roles ?? DEFAULT_TEXT_ROLES;
  const colors = options.colors ?? DEFAULT_TEXT_COLORS;
  const custom = options.custom ?? true;
  checkRoles(roles);
  return {
    name: "color",
    label: options.label ?? "文字の色",
    tag: "span",
    standard: "color",
    ...(roles.length > 0 ? { classes: { role: roles.map((r) => `tajushin-color-${r.name}`) } } : {}),
    ...(colors.length > 0 || custom ? { styles: { color: colorCheck(colors, custom) } } : {}),
    css: Object.fromEntries(
      roles.map((r) => [`tajushin-color-${r.name}`, `color: var(--tajushin-color-${r.name}, ${normalizeHexColor(r.color)})`]),
    ),
    control: { kind: "color", roles, colors, custom },
  };
}

/**
 * 背景色（文字の下側を塗る）。役割は <span class="tajushin-highlight-<名前> tajushin-highlight-<高さ>">、
 * パレットの色と色ピッカーの色は <span style="background-image: linear-gradient(…)">
 */
export function highlightMark(options: ColorOptions & { heights?: readonly HighlightHeight[] } = {}): TextMark {
  const roles = options.roles ?? DEFAULT_HIGHLIGHT_ROLES;
  const colors = options.colors ?? DEFAULT_HIGHLIGHT_COLORS;
  const custom = options.custom ?? true;
  const heights = options.heights ?? ALL_HEIGHTS;
  checkRoles(roles, ALL_HEIGHTS);
  if (heights.length === 0 || heights.some((h) => !ALL_HEIGHTS.includes(h))) throw new Error("背景色の高さ（heights）が正しくありません");
  const color = colorCheck(colors, custom);
  const css: Record<string, string> = {};
  for (const r of roles) css[`tajushin-highlight-${r.name}`] = `--tajushin-highlight: var(--tajushin-highlight-${r.name}, ${normalizeHexColor(r.color)})`;
  for (const h of heights) {
    css[`tajushin-highlight-${h}`] = `background-image: ${highlightBackground("var(--tajushin-highlight, transparent)", h)}`;
  }
  return {
    name: "highlight",
    label: options.label ?? "背景色",
    tag: "span",
    standard: "highlight",
    ...(roles.length > 0
      ? { classes: { role: roles.map((r) => `tajushin-highlight-${r.name}`), height: heights.map((h) => `tajushin-highlight-${h}`) } }
      : {}),
    ...(colors.length > 0 || custom
      ? {
          styles: {
            "background-image": (value: string) => {
              const bg = parseHighlightBackground(value);
              const c = bg && heights.includes(bg.height) ? color(bg.color) : null;
              return bg && c ? highlightBackground(c, bg.height) : null;
            },
          },
        }
      : {}),
    css,
    control: { kind: "highlight", roles, colors, custom, heights },
  };
}

/** 属性の値の検査: 改行の無い文字列（前後の空白を除く。空なら無し） */
export function plainText(value: string): string | null {
  const v = value.trim();
  return v && !/[\r\n]/.test(v) ? v : null;
}

/** 属性の値の検査: 候補のどれか */
export function oneOf(values: readonly string[]): ValueCheck {
  return (value) => (values.includes(value.trim()) ? value.trim() : null);
}

/** linkMark が持つ属性（ほかの属性は、追加の属性としてリンクのパネルに入力欄を出す） */
export const LINK_ATTRIBUTES: readonly string[] = ["href", "target", "rel"];

/** 「新しいタブで開く」の属性 */
export const NEW_TAB_ATTRS = { target: "_blank", rel: "noopener noreferrer" } as const;

/** href の検査（safeUrl を通した後の値。空なら無し） */
function hrefCheck(value: string): string | null {
  return value.trim() ? value.trim() : null;
}

/**
 * リンク（<a href>）。anchors でページ内のブロックを候補に出し、newTab で「新しいタブで開く」（target・rel）を付けられる。
 * attributes・classes で、追加の属性と class を足せる（計測の onclick は publishOnly と capabilities の "script" を付ける）
 */
export function linkMark(
  options: {
    anchors?: boolean;
    newTab?: boolean;
    attributes?: Readonly<Record<string, AttributeRule>>;
    classes?: Readonly<Record<string, readonly string[]>>;
    label?: string;
    capabilities?: readonly string[];
  } = {},
): TextMark {
  const newTab = options.newTab ?? false;
  for (const name of LINK_ATTRIBUTES) {
    if (options.attributes && Object.hasOwn(options.attributes, name)) throw new Error(`リンクの属性 "${name}" は linkMark が持つので、attributes に書けません`);
  }
  return {
    name: "link",
    label: options.label ?? "リンク",
    tag: "a",
    standard: "link",
    attributes: {
      href: { check: hrefCheck, required: true, label: "リンク先" },
      ...(newTab
        ? {
            target: { check: oneOf([NEW_TAB_ATTRS.target]) },
            rel: { check: (value) => (/^[a-z ]+$/i.test(value.trim()) ? value.trim().toLowerCase() : null) },
          }
        : {}),
      ...options.attributes,
    },
    ...(options.classes ? { classes: options.classes } : {}),
    ...(options.capabilities ? { capabilities: options.capabilities } : {}),
    control: { kind: "link", anchors: options.anchors ?? false, newTab },
  };
}

/** 候補の class（<span class="…">）。site の CSS の class を、装飾として付け外しする */
export function classMark(options: {
  name: string;
  label: string;
  choices: readonly { class: string; label: string; title?: string }[];
  capabilities?: readonly string[];
}): TextMark {
  return {
    name: options.name,
    label: options.label,
    tag: "span",
    classes: { [options.name]: options.choices.map((c) => c.class) },
    ...(options.capabilities ? { capabilities: options.capabilities } : {}),
    control: {
      kind: "choice",
      attr: options.name,
      choices: [{ value: null, label: "なし" }, ...options.choices.map((c) => ({ value: c.class, label: c.label, title: c.title }))],
    },
  };
}

// ── 標準の 4 形式 ──

/** 本文の装飾（html-block・html-list・html-dl）。並びが入れ子の順（色はリンクの内側） */
function bodyMarks(): TextMark[] {
  return [linkMark(), sizeMark(), highlightMark(), colorMark(), italicMark(), strongMark()];
}

/** 段落のある本文（テキスト） */
export const HTML_BLOCK_FORMAT = defineTextFormat({
  name: "html-block",
  structure: "paragraphs",
  align: true,
  marks: bodyMarks(),
  placeholder: "テキストを入力",
});

/** 段落の無い 1 つの文（見出し・キャプション）。大きさとリンクは無い。Enter で編集を終える */
export const HTML_INLINE_FORMAT = defineTextFormat({
  name: "html-inline",
  structure: "inline",
  align: true,
  enter: "exit",
  marks: [highlightMark(), colorMark(), italicMark(), strongMark()],
  placeholder: "見出しを入力",
});

/** リストの項目（li）の並び。ul・ol は Renderer が包む */
export const HTML_LIST_FORMAT = defineTextFormat({
  name: "html-list",
  structure: "list",
  align: true,
  marks: bodyMarks(),
  placeholder: "項目を入力",
});

/** 説明リストの、用語（dt）と説明（dd）の組（div）の並び。dl は Renderer が包む */
export const HTML_DL_FORMAT = defineTextFormat({ name: "html-dl", structure: "dl", marks: bodyMarks() });

export const STANDARD_TEXT_FORMATS: readonly TextFormat[] = [HTML_BLOCK_FORMAT, HTML_INLINE_FORMAT, HTML_LIST_FORMAT, HTML_DL_FORMAT];

/** 標準の形式の許可リスト（今までの名前。標準の形式に公開でだけ出す属性は無いので、編集用と公開用は同じ） */
export const HTML_BLOCK: HtmlAllowList = HTML_BLOCK_FORMAT.allowList;
export const HTML_INLINE: HtmlAllowList = HTML_INLINE_FORMAT.allowList;
export const HTML_LIST: HtmlAllowList = HTML_LIST_FORMAT.allowList;
export const HTML_DL: HtmlAllowList = HTML_DL_FORMAT.allowList;
