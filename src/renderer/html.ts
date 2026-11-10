// HTML 文字列を組み立てるときの補助。DOM に依存しない（SSR でも使える）

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** テキストと属性値の両方に使えるエスケープ */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel"]);

/** href に入れてよい URL だけを通す。危険なもの（javascript: など）は "#" にする */
export function safeUrl(value: string): string {
  // ブラウザは URL の中のタブ・改行などを無視するので、それを除いてからスキームを見る
  const compact = value.replace(/[\u0000- \u007f]/g, "");
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(compact)?.[1];
  if (scheme && !SAFE_SCHEMES.has(scheme.toLowerCase())) return "#";
  return value.trim();
}

/** sanitizeHtml で残すもの */
export interface HtmlAllowList {
  /** 許すタグと、そのタグに許す属性 */
  tags: Readonly<Record<string, readonly string[]>>;
  /**
   * style 属性に許す CSS プロパティと、値の検査。検査は正規形の値を返し、許さない値なら null を返す。
   * style を許したタグでも、ここに無いプロパティは落とす
   */
  styles?: Readonly<Record<string, (value: string) => string | null>>;
}

// ── リッチテキストの装飾（文字の大きさ・色・背景）。tajushin/richtext の ProseMirror と共有する ──

/** 文字の大きさ。今の大きさを「中」とし、中は印を付けない */
export const TEXT_SIZES = { large: "1.25em", small: "0.8em" } as const;
export type TextSize = keyof typeof TEXT_SIZES;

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

/** highlightBackground の出力を読み戻す。それ以外の形なら null */
export function parseHighlightBackground(value: string): { color: string; height: HighlightHeight } | null {
  const m = /^linear-gradient\(\s*transparent\s+(\d+)%\s*,\s*(#[0-9a-fA-F]{3,6})\s+(\d+)%\s*\)$/.exec(value.trim());
  if (!m || m[1] !== m[3]) return null;
  const height = (Object.keys(HIGHLIGHT_HEIGHTS) as HighlightHeight[]).find((h) => String(HIGHLIGHT_HEIGHTS[h]) === m[1]);
  const color = normalizeHexColor(m[2]!);
  return height && color ? { color, height } : null;
}

/**
 * リッチテキストの形式 "html-block" で残すもの。段落（p）の並びで、中に改行・太字・斜体・リンクと、
 * span の style による文字の大きさ・色・背景色を持てる。tajushin/richtext の ProseMirror のスキーマと揃えておく
 */
export const HTML_BLOCK: HtmlAllowList = {
  tags: {
    p: [],
    br: [],
    strong: [],
    em: [],
    a: ["href"],
    span: ["style"],
  },
  styles: {
    color: normalizeHexColor,
    "font-size": (value) => (Object.values(TEXT_SIZES) as string[]).find((size) => size === value.trim()) ?? null,
    "background-image": (value) => {
      const bg = parseHighlightBackground(value);
      return bg ? highlightBackground(bg.color, bg.height) : null;
    },
  },
};

const VOID_TAGS = new Set(["br", "hr", "img", "wbr"]);
/** 許さないとき、タグだけでなく中身も捨てる要素 */
const DROP_CONTENT_TAGS = new Set([
  "script", "style", "template", "textarea", "title", "iframe", "object", "noscript", "noembed", "noframes", "xmp",
]);
const URL_ATTRIBUTES = new Set(["href", "src"]);

const TOKEN =
  /<!--[\s\S]*?(?:-->|$)|<([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|<\/([a-zA-Z][a-zA-Z0-9-]*)[^>]*>|<[!?][^>]*>/g;
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const ENTITY = /&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/y;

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
      // 段落の中に段落は入れられないので、開いている p を先に閉じる（ブラウザの解釈と揃える）
      if (name === "p" && open.includes("p")) out += closeUntil(open, "p");
      out += `<${name}${sanitizeAttributes(attrs ?? "", allowed, allow.styles ?? {})}>`;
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

function sanitizeAttributes(
  source: string,
  allowed: readonly string[],
  styles: NonNullable<HtmlAllowList["styles"]>,
): string {
  const seen = new Set<string>();
  let out = "";
  ATTRIBUTE.lastIndex = 0;
  for (let m = ATTRIBUTE.exec(source); m; m = ATTRIBUTE.exec(source)) {
    const name = m[1]!.toLowerCase();
    if (!allowed.includes(name) || seen.has(name)) continue;
    seen.add(name);
    let value = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
    if (URL_ATTRIBUTES.has(name)) value = safeUrl(value);
    if (name === "style") value = sanitizeStyle(value, styles);
    if (name === "style" && !value) continue;
    out += ` ${name}="${escapeHtml(value)}"`;
  }
  return out;
}

/** style 属性から、許したプロパティだけを正規形にして残す */
function sanitizeStyle(source: string, styles: NonNullable<HtmlAllowList["styles"]>): string {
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
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "&") {
      ENTITY.lastIndex = i;
      out += ENTITY.test(text) ? "&" : "&amp;";
    } else if (c === "<") out += "&lt;";
    else if (c === ">") out += "&gt;";
    else out += c;
  }
  return out;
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
