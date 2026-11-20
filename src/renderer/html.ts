// HTML 文字列を組み立てるときの補助。DOM に依存しない（SSR でも使える）

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** テキストと属性値の両方に使えるエスケープ */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

/** 開始タグに書ける属性の名前 */
const ATTRIBUTE_NAME = /^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/;

/** 属性の名前が開始タグに書けるものか確かめる。書けなければ例外を投げる（空白・引用符・> で別の属性を差し込ませない） */
export function checkAttributeName(name: string): string {
  if (!ATTRIBUTE_NAME.test(name)) throw new Error(`属性の名前に使えません: ${name}`);
  return name;
}

const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel"]);

/** href に入れてよい URL だけを通す。危険なもの（javascript: など）は "#" にする */
export function safeUrl(value: string): string {
  const scheme = urlScheme(value);
  if (scheme && !SAFE_SCHEMES.has(scheme)) return "#";
  return value.trim();
}

const IMAGE_SCHEMES = new Set(["http", "https", "blob"]);

/**
 * img の src に入れてよい URL だけを通す。通さないものは空文字にする。
 * blob: は、編集中に選んだまだ保存していない画像（ImageProp の仮の URL）のため。data: は画像だけ通す
 */
export function safeImageUrl(value: string): string {
  const scheme = urlScheme(value);
  if (scheme === "data") return /^data:image\//i.test(value.trim()) ? value.trim() : "";
  if (scheme && !IMAGE_SCHEMES.has(scheme)) return "";
  return value.trim();
}

/** URL のスキーム（小文字）。相対 URL なら undefined */
export function urlScheme(value: string): string | undefined {
  // ブラウザは URL の中のタブ・改行などを無視するので、それを除いてからスキームを見る
  const compact = value.replace(/[\u0000- \u007f]/g, "");
  return /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(compact)?.[1]?.toLowerCase();
}

/** 値の検査。正規形の値を返し、許さない値なら null を返す */
export type ValueCheck = (value: string) => string | null;

/** sanitizeHtml で残すもの */
export interface HtmlAllowList {
  /** 許すタグと、そのタグに許す属性 */
  tags: Readonly<Record<string, readonly string[]>>;
  /**
   * タグごとの、style 属性に許す CSS プロパティと、値の検査。
   * style を許したタグでも、ここに無いプロパティは落とす
   */
  styles?: Readonly<Record<string, Readonly<Record<string, ValueCheck>>>>;
  /**
   * タグごとの、class 属性に許す名前。ここに無い名前は落とす（全部落ちたら属性ごと消す）。
   * タグが無ければ class の値は見ない（tags で class を許していれば、そのまま残す）
   */
  classes?: Readonly<Record<string, readonly string[]>>;
  /**
   * タグごとの、属性の値の検査（tags で許した属性のうち、値も確かめるもの）。許さない値なら属性を落とす。
   * ここに無い属性は、名前だけを見る。href・src は、検査の前に safeUrl を通す
   */
  attributes?: Readonly<Record<string, Readonly<Record<string, ValueCheck>>>>;
  /**
   * タグごとの、必ず要る属性。どれかが無い（検査に通らない）要素は、タグを外して中身を残す（ほかの属性も出さない）。
   * 必ず要る属性で見分ける装飾（リンクの href）でない要素に、その装飾の属性（権限の要る onclick など）を残さないため
   */
  required?: Readonly<Record<string, readonly string[]>>;
}

// ── リッチテキストの装飾（色・背景色・行の揃え）。tajushin/richtext と、形式の宣言（text-format.ts）で使う ──

/** 背景色を塗る高さ。値は塗り始める位置（文字の上端からの %）。full は文字の高さ全体 */
export const HIGHLIGHT_HEIGHTS = { hairline: 90, bold: 70, half: 50, full: 0 } as const;
export type HighlightHeight = keyof typeof HIGHLIGHT_HEIGHTS;

/** 色は "#rrggbb"（小文字）に揃える。"#rgb" も受ける */
export function normalizeHexColor(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map((c) => c + c).join("")}`;
  return null;
}

/** 背景色の CSS（background-image の値）。高さを持たせるため、背景色ではなくグラデーションで塗る */
export function highlightBackground(color: string, height: HighlightHeight): string {
  const at = HIGHLIGHT_HEIGHTS[height];
  return `linear-gradient(transparent ${at}%, ${color} ${at}%)`;
}

/**
 * highlightBackground の出力を読み戻す。それ以外の形なら null。
 * toHex で色を "#rrggbb" にする。ブラウザが読み直した style（色が rgb()、transparent が rgba(0, 0, 0, 0)）を
 * 読むときは、CSS の色を解釈できる関数を渡す
 */
export function parseHighlightBackground(
  value: string,
  toHex: (color: string) => string | null = normalizeHexColor,
): { color: string; height: HighlightHeight } | null {
  const m = /^linear-gradient\(\s*(?:transparent|rgba\(\s*0,\s*0,\s*0,\s*0\s*\))\s+(\d+)%\s*,\s*(.+?)\s+(\d+)%\s*\)$/.exec(
    value.trim(),
  );
  if (!m || m[1] !== m[3]) return null;
  const height = (Object.keys(HIGHLIGHT_HEIGHTS) as HighlightHeight[]).find((h) => String(HIGHLIGHT_HEIGHTS[h]) === m[1]);
  const color = toHex(m[2]!);
  return height && color ? { color, height } : null;
}

/** 行の揃え。左詰め（left）は既定なので、リッチテキストでは印を付けない */
export const TEXT_ALIGNS = ["left", "center", "right"] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

/** text-align の値から行の揃えを読む。TEXT_ALIGNS のどれでもなければ null */
export function parseTextAlign(value: string): TextAlign | null {
  const v = value.trim().toLowerCase();
  return (TEXT_ALIGNS as readonly string[]).includes(v) ? (v as TextAlign) : null;
}

const VOID_TAGS = new Set(["br", "hr", "img", "wbr"]);
/** 開くときに、先に閉じる要素（段落の中に段落、用語の中に説明は入れられない。ブラウザの解釈と揃える） */
const AUTO_CLOSE_TAGS: Readonly<Record<string, readonly string[]>> = {
  p: ["p"],
  li: ["li"],
  dt: ["dt", "dd"],
  dd: ["dt", "dd"],
};
/** 許さないとき、タグだけでなく中身も捨てる要素 */
const DROP_CONTENT_TAGS = new Set([
  "script", "style", "template", "textarea", "title", "iframe", "object", "noscript", "noembed", "noframes", "xmp",
]);
const URL_ATTRIBUTES = new Set(["href", "src"]);

const TOKEN =
  /<!--[\s\S]*?(?:-->|$)|<([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|<\/([a-zA-Z][a-zA-Z0-9-]*)[^>]*>|<[!?][^>]*>/g;
/** タグの中の属性 1 つ（名前と、"…"・'…'・引用符無しの値）。exec で lastIndex を動かさず、matchAll だけで読む */
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/**
 * タグの中（タグ名の後ろ）の属性を順に読む。1 つごとに [全体, 名前, "…" の値, '…' の値, 引用符無しの値]。
 * tajushin/blocks も、描いた HTML の属性を読むのに使う
 */
export function readAttributes(source: string): IterableIterator<RegExpMatchArray> {
  return source.matchAll(ATTRIBUTE);
}

/**
 * 保存されたリッチテキストの HTML から、許したタグと属性だけを残す。
 * 許さないタグは外して中身を残す（script などは中身ごと捨てる）。閉じ忘れは閉じ、URL の属性は safeUrl に通す。
 * Renderer はリッチテキストの値をこれに通してから出す
 */
export function sanitizeHtml(html: string, allow: HtmlAllowList): string {
  let out = "";
  /** 開いている要素。shown が false のものは、必ず要る属性が無くてタグを外した要素（閉じタグも出さない） */
  const open: OpenTag[] = [];
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(html); m; m = TOKEN.exec(html)) {
    out += escapeText(html.slice(last, m.index));
    last = TOKEN.lastIndex;
    const [, openName, attrs, closeName] = m;
    if (openName !== undefined) {
      const name = openName.toLowerCase();
      const allowed = Object.hasOwn(allow.tags, name) ? allow.tags[name]! : null;
      if (!allowed) {
        if (DROP_CONTENT_TAGS.has(name)) {
          const end = new RegExp(`</${name}[^>]*>`, "ig");
          end.lastIndex = last;
          last = end.exec(html) ? end.lastIndex : html.length;
          TOKEN.lastIndex = last;
        }
        continue;
      }
      // 段落の中に段落（項目の中に項目）は入れられないので、開いているものを先に閉じる（ブラウザの解釈と揃える）
      const closes = AUTO_CLOSE_TAGS[name];
      const closing = closes && open.findLast((tag) => closes.includes(tag.name));
      if (closing !== undefined) out += closeUntil(open, closing.name);
      const kept = sanitizeAttributes(attrs ?? "", allowed, {
        styles: allow.styles?.[name] ?? {},
        classes: allow.classes?.[name],
        values: allow.attributes?.[name] ?? {},
      });
      const shown = (allow.required?.[name] ?? []).every((attr) => kept.names.has(attr));
      if (shown) out += `<${name}${kept.html}>`;
      if (!VOID_TAGS.has(name)) open.push({ name, shown });
    } else if (closeName !== undefined) {
      const name = closeName.toLowerCase();
      if (open.some((tag) => tag.name === name)) out += closeUntil(open, name);
    }
    // コメント・<!DOCTYPE>・<?…> は捨てる
  }
  out += escapeText(html.slice(last));
  out += closeUntil(open, null);
  return out;
}

interface OpenTag {
  name: string;
  /** タグを出したか（必ず要る属性が無くて外した要素は false。閉じタグも出さない） */
  shown: boolean;
}

/** 開いているタグを、name まで内側から順に閉じる（null なら全部） */
function closeUntil(open: OpenTag[], name: string | null): string {
  let out = "";
  for (let tag = open.pop(); tag !== undefined; tag = open.pop()) {
    if (tag.shown) out += `</${tag.name}>`;
    if (tag.name === name) break;
  }
  return out;
}

type Checks = Readonly<Record<string, ValueCheck>>;

/** タグ 1 つの属性の検査（sanitizeHtml が HtmlAllowList から取り出したもの） */
interface AttributeChecks {
  styles: Checks;
  /** undefined なら class の値は見ない */
  classes: readonly string[] | undefined;
  values: Checks;
}

/** 許した属性を検査に通して出す。html は出す属性の並び、names は出した属性の名前 */
function sanitizeAttributes(source: string, allowed: readonly string[], checks: AttributeChecks): { html: string; names: Set<string> } {
  let out = "";
  const names = new Set<string>();
  for (const [name, raw] of attributePairs(source)) {
    if (!allowed.includes(name)) continue;
    const value =
      name === "style"
        ? sanitizeStyle(raw, checks.styles)
        : name === "class" && checks.classes
          ? sanitizeClass(raw, checks.classes)
          : checkAttribute(name, raw, Object.hasOwn(checks.values, name) ? checks.values[name] : undefined);
    if (value === null || (value === "" && (name === "style" || name === "class"))) continue;
    out += ` ${name}="${escapeHtml(value)}"`;
    names.add(name);
  }
  return { html: out, names };
}

/**
 * 属性の値を検査に通す（無ければそのまま）。href・src は、検査の前に safeUrl を通す（javascript: の URL は検査でも許せない）。
 * 許可リストと、リッチテキストの装飾の読み込み（readMarkAttrs）が同じ規則で見る
 */
export function checkAttribute(name: string, value: string, check?: ValueCheck): string | null {
  const v = URL_ATTRIBUTES.has(name) ? safeUrl(value) : value;
  return check ? check(v) : v;
}

/** タグの中の属性を [名前（小文字）, 値（文字参照を戻したもの）] で読む。同じ名前は最初のものだけ（ブラウザと同じ） */
function* attributePairs(source: string): Generator<[string, string]> {
  const seen = new Set<string>();
  for (const m of readAttributes(source)) {
    const name = m[1]!.toLowerCase();
    if (seen.has(name)) continue;
    seen.add(name);
    yield [name, decodeEntities(m[2] ?? m[3] ?? m[4] ?? "")];
  }
}

/** style 属性から、許したプロパティだけを正規形にして残す */
function sanitizeStyle(source: string, styles: Checks): string {
  const out = new Map<string, string>();
  for (const [property, raw] of readStyle(source)) {
    const check = Object.hasOwn(styles, property) ? styles[property] : undefined;
    const value = check?.(raw);
    if (value) out.set(property, value);
  }
  return [...out].map(([property, value]) => `${property}: ${value}`).join("; ");
}

/** class 属性から、許した名前だけを残す（並びはそのまま、重なりは除く） */
function sanitizeClass(source: string, names: readonly string[]): string {
  return [...new Set(source.split(/\s+/).filter((name) => names.includes(name)))].join(" ");
}

/**
 * style 属性の文字列を、[プロパティ（小文字）, 値] の並びにする。値はそのまま（前後の空白だけ除く）。
 * ブラウザが読み直した値（色が rgb() になるなど）ではなく、書かれた文字列を検査に通すために使う
 */
export function readStyle(source: string): [string, string][] {
  const out: [string, string][] = [];
  for (const declaration of source.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    if (property) out.push([property, declaration.slice(colon + 1).trim()]);
  }
  return out;
}

/** HTML の開きタグを順に読む（タグ名は小文字、属性の値は文字参照を戻したもの）。値の中の印を DOM を使わずに拾うときに使う */
export function* readTags(html: string): Generator<{ name: string; attributes: Map<string, string> }> {
  const token = new RegExp(TOKEN.source, "g");
  for (let m = token.exec(html); m; m = token.exec(html)) {
    const [, openName, attrs] = m;
    if (openName !== undefined) yield { name: openName.toLowerCase(), attributes: new Map(attributePairs(attrs ?? "")) };
  }
}

/** テキストを出す。文字参照（&amp; など）はそのまま通し、それ以外の & と < > をエスケープする */
function escapeText(text: string): string {
  return text.replace(/&(?!#\d+;|#x[0-9a-fA-F]+;|[a-zA-Z][a-zA-Z0-9]*;)|[<>]/g, (c) => ESCAPES[c]!);
}

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** 属性値の文字参照を戻す。URL のスキームを確かめる前に要る（&#106;avascript: など） */
function decodeEntities(value: string): string {
  return value.replace(/&(#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);/g, (all, ref: string) => {
    if (ref[0] !== "#") return NAMED_ENTITIES[ref] ?? all;
    const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}
