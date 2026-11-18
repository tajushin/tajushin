// HTML 文字列を組み立てるときの補助。DOM に依存しない（SSR でも使える）

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** テキストと属性値の両方に使えるエスケープ */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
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
function urlScheme(value: string): string | undefined {
  // ブラウザは URL の中のタブ・改行などを無視するので、それを除いてからスキームを見る
  const compact = value.replace(/[\u0000- \u007f]/g, "");
  return /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(compact)?.[1]?.toLowerCase();
}

/** sanitizeHtml で残すもの */
export interface HtmlAllowList {
  /** 許すタグと、そのタグに許す属性 */
  tags: Readonly<Record<string, readonly string[]>>;
  /**
   * タグごとの、style 属性に許す CSS プロパティと、値の検査。検査は正規形の値を返し、許さない値なら null を返す。
   * style を許したタグでも、ここに無いプロパティは落とす
   */
  styles?: Readonly<Record<string, Readonly<Record<string, (value: string) => string | null>>>>;
}

// ── リッチテキストの装飾（文字の大きさ・色・背景）。tajushin/richtext の ProseMirror と共有する ──

/** 文字の大きさ。今の大きさを「中」とし、中は印を付けない */
export const TEXT_SIZES = { large: "1.25em", small: "0.8em" } as const;
export type TextSize = keyof typeof TEXT_SIZES;

/** font-size の値から文字の大きさを読む。TEXT_SIZES のどれでもなければ null */
export function parseTextSize(value: string): TextSize | null {
  const v = value.trim();
  return (Object.keys(TEXT_SIZES) as TextSize[]).find((size) => TEXT_SIZES[size] === v) ?? null;
}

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

const ALIGN_STYLE = { "text-align": parseTextAlign };
const COLOR_STYLE = { color: normalizeHexColor };
const HIGHLIGHT_STYLE = {
  "background-image": (value: string) => {
    const bg = parseHighlightBackground(value);
    return bg ? highlightBackground(bg.color, bg.height) : null;
  },
};

/** 段落・項目の中の span の装飾（文字の色・大きさ・背景色） */
const DECORATION_STYLE: Readonly<Record<string, (value: string) => string | null>> = {
  ...COLOR_STYLE,
  "font-size": (value) => {
    const size = parseTextSize(value);
    return size && TEXT_SIZES[size];
  },
  ...HIGHLIGHT_STYLE,
};

/** 段落・項目・用語・説明の中に置けるもの（改行・太字・斜体・リンクと、span の style による文字の大きさ・色・背景色） */
const INLINE_TAGS = {
  br: [],
  strong: [],
  em: [],
  a: ["href"],
  span: ["style"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

/**
 * リッチテキストの形式 "html-block" で残すもの。段落（p）の並びで、段落ごとに行の揃え（p の text-align）を持てる。
 * 段落の中に改行・太字・斜体・リンクと、span の style による文字の大きさ・色・背景色を持てる。
 * tajushin/richtext の ProseMirror のスキーマと揃えておく
 */
export const HTML_BLOCK: HtmlAllowList = {
  tags: { p: ["style"], ...INLINE_TAGS },
  styles: {
    p: ALIGN_STYLE,
    span: DECORATION_STYLE,
  },
};

/**
 * リッチテキストの形式 "html-inline" で残すもの。段落を持たない 1 つの文（見出しなど）で、
 * 改行・太字・斜体と、span の style による色・背景色を持てる（大きさとリンクは持たない）。
 * 行を揃えるときは、行ごとに <span style="display: block; text-align: …"> で包む（見出しの中に p は置けないため）
 */
export const HTML_INLINE: HtmlAllowList = {
  tags: {
    br: [],
    strong: [],
    em: [],
    span: ["style"],
  },
  styles: {
    span: {
      ...COLOR_STYLE,
      ...HIGHLIGHT_STYLE,
      display: (value) => (value.trim().toLowerCase() === "block" ? "block" : null),
      ...ALIGN_STYLE,
    },
  },
};

/**
 * リッチテキストの形式 "html-list" で残すもの。リストの項目（li）の並びで、項目ごとに行の揃え（li の text-align）を持てる。
 * 項目の中は html-block の段落と同じく、改行・太字・斜体・リンクと、span の style による文字の大きさ・色・背景色を持てる。
 * 値は項目だけで、ul・ol は Renderer が包む
 */
export const HTML_LIST: HtmlAllowList = {
  tags: { li: ["style"], ...INLINE_TAGS },
  styles: {
    li: ALIGN_STYLE,
    span: DECORATION_STYLE,
  },
};

/**
 * リッチテキストの形式 "html-dl" で残すもの。用語（dt）と説明（dd）の組を div で包んだものの並び。
 * 用語・説明の中は html-block の段落と同じく、改行・太字・斜体・リンクと、span の style による文字の大きさ・色・背景色を持てる。
 * 値は組だけで、dl は Renderer が包む
 */
export const HTML_DL: HtmlAllowList = {
  tags: { div: [], dt: [], dd: [], ...INLINE_TAGS },
  styles: {
    span: DECORATION_STYLE,
  },
};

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
  const open: string[] = [];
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
      const closing = closes && open.findLast((tag) => closes.includes(tag));
      if (closing !== undefined) out += closeUntil(open, closing);
      out += `<${name}${sanitizeAttributes(attrs ?? "", allowed, allow.styles?.[name] ?? {})}>`;
      if (!VOID_TAGS.has(name)) open.push(name);
    } else if (closeName !== undefined) {
      const name = closeName.toLowerCase();
      if (open.includes(name)) out += closeUntil(open, name);
    }
    // コメント・<!DOCTYPE>・<?…> は捨てる
  }
  out += escapeText(html.slice(last));
  while (open.length > 0) out += `</${open.pop()}>`;
  return out;
}

/** 開いているタグを、name まで内側から順に閉じる */
function closeUntil(open: string[], name: string): string {
  let out = "";
  for (let tag = open.pop(); tag !== undefined; tag = open.pop()) {
    out += `</${tag}>`;
    if (tag === name) break;
  }
  return out;
}

type StyleChecks = NonNullable<HtmlAllowList["styles"]>[string];

function sanitizeAttributes(source: string, allowed: readonly string[], styles: StyleChecks): string {
  const seen = new Set<string>();
  let out = "";
  for (const m of readAttributes(source)) {
    const name = m[1]!.toLowerCase();
    if (!allowed.includes(name) || seen.has(name)) continue;
    seen.add(name);
    let value = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
    if (URL_ATTRIBUTES.has(name)) value = safeUrl(value);
    if (name === "style") {
      value = sanitizeStyle(value, styles);
      if (!value) continue;
    }
    out += ` ${name}="${escapeHtml(value)}"`;
  }
  return out;
}

/** style 属性から、許したプロパティだけを正規形にして残す */
function sanitizeStyle(source: string, styles: StyleChecks): string {
  const out = new Map<string, string>();
  for (const declaration of source.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const check = Object.hasOwn(styles, property) ? styles[property] : undefined;
    const value = check?.(declaration.slice(colon + 1));
    if (value) out.set(property, value);
  }
  return [...out].map(([property, value]) => `${property}: ${value}`).join("; ");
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
