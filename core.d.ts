
/** HTML 文字列（そのまま出力する） */
export type Html = string;
/** リッチテキスト: 許可したインラインタグだけの HTML 文字列（tajushin は ProseMirror で編集する） */
export type RichTextHtml = string;
/** URL: URL の仕様（WHATWG）で解釈できる絶対 URL・相対 URL（/…・./…・list/・#…・?…）。スキームは http・https・mailto・tel と javascript:void(0) だけ。
 * 相対パスを受けるので型では string と同じ。実行時に検査する */
export type Url = string;
/** YouTube の動画の URL（watch?v=・youtu.be/・embed/ の形） */
export type YouTubeUrl = `https://www.youtube.com/watch?v=${string}` | `https://youtu.be/${string}` | `https://www.youtube.com/embed/${string}`;
/** JavaScript のコード（<script> の中身） */
export type Js = string;
/** JSON のテキスト（JSON-LD など）。受け取ったものをそのまま保つときは、JSON として壊れていることがある */
export type JsonText = string;
/** 色（#rgb・#rrggbb など） */
export type Color = `#${string}`;
/** HTML の id（ページ内リンクの着地点・計測）。空でなく、空白を含まない。数字で始まってもよい。
 * 型では string と同じ（空・空白は型で弾けない）。実行時に検査する */
export type ElementId = string;
/** 長さ: 数字（単位なしは px）・数字＋px / % / em / rem / vw / vh・auto（isLength と同じ規則） */
export type Length = `${number}` | `${number}${'px' | '%' | 'em' | 'rem' | 'vw' | 'vh'}` | 'auto';
/** class 名の配列 */
export type ClassList = string[];
/** 任意属性 { 名前: 値 } */
export type Attrs = Record<string, string>;
/** 日時: ISO 8601 のオフセット付き（2026-12-01T00:00:00+09:00・2026-12-01T00:00Z。秒は省略可）。
 * 型で見るのは形（区切り・数字・オフセットの有無）まで。桁数・値の範囲（13 月など）は実行時に検査する */
export type IsoDateTime = `${number}-${number}-${number}T${number}:${number}${'' | `:${number}`}${'Z' | `${'+' | '-'}${number}:${number}`}`;
/** 日時の範囲（start 以上・end 以下。片方だけでもよい） */
export interface Period { start?: IsoDateTime; end?: IsoDateTime }

// ───────────── 拡張の口 ─────────────

/** 値の選択肢の差し替え（サイトの profile が与える）。キーは "TYPE.設定キー"（"HEADING.classSet" など） */
export interface Choices {}
/** 選択肢の追加（legacy などが足す）。キーは "TYPE.設定キー" */
export interface ExtraChoices {}
/** profile が選択肢を与えていればそれ、なければ Fallback */
export type ChoiceOf<K extends string, Fallback> = K extends keyof Choices ? Choices[K] : Fallback;
/** 拡張が足した選択肢（なければ never） */
export type ExtraOf<K extends string> = K extends keyof ExtraChoices ? ExtraChoices[K] : never;

/** ブロックの種類（type → 型）。拡張は declare module で種類を足す */
export interface BlockTypeMap {
  TEMPLATE_FIXED: TemplateFixed;
  LAYOUT: Layout;
  FREE_HTML: FreeHtml;
  HEADING: Heading;
  TEXT: Text;
  IMAGE: Image;
  VIDEO: Video;
  BUTTON: Button;
  LIST: List;
  DL: Dl;
  CARD_LIST: CardList;
  STEPS: Steps;
  FAQ: Faq;
  BREADCRUMB: Breadcrumb;
  TOC: Toc;
  TAB_NAV: TabNav;
  CALENDAR: Calendar;
}
/** パーツの種類（共通パーツ・ブロック専用パーツ） */
export interface PartTypeMap {
  LINK: Link;
  PICTURE: Picture;
  RICH_TEXT: RichText;
  TEMPLATE_FIXED_FIELD: TemplateFixedField;
  IMAGE_ITEM: ImageItem;
  VIDEO_YOUTUBE: VideoYoutube;
  BUTTON_ITEM: ButtonItem;
  BUTTON_GROUP: ButtonGroup;
  LIST_ITEM: ListItem;
  CARD_LIST_ITEM: CardListItem;
  STEPS_ITEM: StepsItem;
  FAQ_ITEM: FaqItem;
  BREADCRUMB_ITEM: BreadcrumbItem;
  TOC_ITEM: TocItem;
  TOC_LIST: TocList;
  TAB_NAV_ITEM: TabNavItem;
  CALENDAR_ROW: CalendarRow;
  CALENDAR_DAY: CalendarDay;
}
export type Block = BlockTypeMap[keyof BlockTypeMap];
export type Part = PartTypeMap[keyof PartTypeMap];
export type BlockType = keyof BlockTypeMap;
export type PartType = keyof PartTypeMap;

/** ドキュメント: ページ 1 つ分の本文（端末 target ごとに 1 つ） */
export interface Document {
  /** ドキュメントの形の版。形を変えたら上げる */
  version: "0.3";
  target: 'PC' | 'SP';
  /** テンプレート（未定義） */
  templates: unknown[];
  blocks: Block[];
  /** head の自由記述（HeadHtml） */
  headHtml?: Html;
  /** </body> 直前の script（BodyEndScript） */
  bodyEndScript?: Html;
}

/** すべてのブロック・パーツが持てる設定 */
export interface CommonSettings {
  /** ID。ページ内リンクの着地点・計測 */
  elementId?: ElementId;
  /** 追加 class */
  addClasses?: ClassList;
  /** 追加属性 */
  attrs?: Attrs;
  /** 時限表示 */
  displayPeriod?: Period;
  /** 端末別表示
   * @default "all" */
  device?: "all" | "pc" | "sp" | ExtraOf<"COMMON.device">;
}

// ref の extraSettings（親の中だけで使う設定）を受ける interface。拡張が足す
/** IMAGE の中の RICH_TEXT（role: credit）だけの設定 */
export interface ImageCreditExtra {
  /** 置き場所
   * @default "inside" */
  placement?: "inside" | "outside" | ExtraOf<"RICH_TEXT.placement">;
}
/** CARD_LIST_ITEM の中の RICH_TEXT（role: title）だけの設定 */
export interface CardListItemTitleExtra {

}

/** VideoSource に置ける子パーツの種類。拡張が足す（例: 別の動画サービス） */
export interface VideoSourceMap {
  VIDEO_YOUTUBE: VideoYoutube;
}
export type VideoSource = VideoSourceMap[keyof VideoSourceMap];

// ───────────── 共通パーツ ─────────────

/** リンク（共通パーツ）
 * リンク（a）。リンク先は href か blockRef（ページ内のブロック）。中身は content（リンクなしのリッチテキスト）か、子パーツ（RICH_TEXT・PICTURE）
 * R: 親の中での役割（role）。X: 親の定義が足す設定（<親><Role>Extra） */
export interface Link<R extends string = string, X = {}> {
  type: "LINK";
  settings: LinkSettings & { role?: R } & X;
  content?: RichTextHtml;
  parts?: Array<RichText<string> | Picture<string>>;
}

/** リンク の設定（role を除く） */
export interface LinkSettings extends CommonSettings {
  /** リンク先 */
  href?: Url;
  /** ページ内のブロック */
  blockRef?: ElementId;
  /** 背景色。リンクの背景色（ボタンの色） */
  background?: Color;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"LINK.classSet", ClassList>;
}

/** 画像（共通パーツ）
 * 画像 1 枚（img）。alt は「属性なし（null）」と「空（""）」を区別する
 * R: 親の中での役割（role）。X: 親の定義が足す設定（<親><Role>Extra） */
export interface Picture<R extends string = string, X = {}> {
  type: "PICTURE";
  settings: PictureSettings & { role?: R } & X;
  content?: null;
  parts?: [];
}

/** 画像 の設定（role を除く） */
export interface PictureSettings extends CommonSettings {
  /** 画像の URL */
  src: Url;
  /** 代替テキスト */
  alt?: string | null;
  /** 幅 */
  width?: Length;
  /** 高さ */
  height?: Length;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"PICTURE.classSet", ClassList>;
}

/** リッチテキスト（共通パーツ）
 * 文字のパーツ。許可したインラインタグ（改行・リンク・装飾など）だけを含む HTML を content に持つ。tag を付けると p・li・dt などの要素ごと持つ。tajushin は ProseMirror で編集する
 * R: 親の中での役割（role）。X: 親の定義が足す設定（<親><Role>Extra） */
export interface RichText<R extends string = string, X = {}> {
  type: "RICH_TEXT";
  settings: RichTextSettings & { role?: R } & X;
  content?: RichTextHtml;
  parts?: [];
}

/** リッチテキスト の設定（role を除く） */
export interface RichTextSettings extends CommonSettings {
  /** 要素。その場所の要素。なし（親の中に直接置く）が既定 */
  tag?: "none" | "p" | "span" | "div" | "dt" | "dd" | "li" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | ExtraOf<"RICH_TEXT.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"RICH_TEXT.classSet", ClassList>;
  /** 配置 */
  align?: "left" | "center" | "right" | ExtraOf<"RICH_TEXT.align">;
  /** 文字サイズ */
  fontSize?: "S" | "L" | "XL" | ExtraOf<"RICH_TEXT.fontSize">;
  /** 文字色 */
  color?: Color;
}

// ───────────── ブロック・ブロック専用パーツ ─────────────

/** 固定要素ブロック（ブロック）
 * テンプレートにある固定要素 */
export interface TemplateFixed {
  type: "TEMPLATE_FIXED";
  settings: TemplateFixedSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - TemplateFixedField: 0〜20 個 */
  parts?: Array<
    | TemplateFixedField
  >;
}

/** 固定要素ブロック の設定 */
export interface TemplateFixedSettings extends CommonSettings {
  /** テンプレート */
  templateId: string | null;
  /** 固定要素 */
  fixedId: string;
  /** 差し替え */
  mode?: "replace" | ExtraOf<"TEMPLATE_FIXED.mode">;
}

/** 入力値（ブロック専用パーツ） */
export interface TemplateFixedField {
  type: "TEMPLATE_FIXED_FIELD";
  settings: TemplateFixedFieldSettings;
  content?: RichTextHtml;
  parts?: [];
}

/** 入力値 の設定 */
export interface TemplateFixedFieldSettings extends CommonSettings {
  /** 入力項目 */
  field: string;
}

/** レイアウト（ブロック）
 * 複数のブロックを包む入れ物・ページの区切り。将来の段組みもここで表す */
export interface Layout {
  type: "LAYOUT";
  settings: LayoutSettings;
  content?: null;
  parts?: [];
  /** 子ブロックの配列（どのブロックでもよい。LAYOUT の入れ子も可） */
  blocks?: Block[];
}

/** レイアウト の設定 */
export interface LayoutSettings extends CommonSettings {
  /** タグ
   * @default "div" */
  tag: "div" | "section" | "article" | "aside" | "header" | "footer" | "main" | "nav" | "figure" | "center" | ExtraOf<"LAYOUT.tag">;
  /** 入れ物の class */
  classSet?: ChoiceOf<"LAYOUT.classSet", ClassList>;
  /** 段組み（将来）。未実装 */
  columns?: number;
}

/** 任意 HTML（ブロック） */
export interface FreeHtml {
  type: "FREE_HTML";
  settings: FreeHtmlSettings;
  content?: Html;
  parts?: [];
}

/** 任意 HTML の設定 */
export interface FreeHtmlSettings extends CommonSettings {

}

/** 見出し（ブロック）
 * セクションの見出し。中身は共通パーツの並び: アイコン画像・ラベル・見出し文・副題 */
export interface Heading {
  type: "HEADING";
  settings: HeadingSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Picture: role: icon。0〜1 個。見出し文の前のアイコン画像
   * - Picture: role: image。0〜1 個。画像だけの h1
   * - RichText: role: label。0〜1 個。見出し文の前の小さな文言。中身は改行だけ使える
   * - RichText: role: title。0〜1 個。見出し文。a が複数・文と混ざるもの（h4 2・h5 6）はリンクを埋める
   * - Link: role: title。0〜1 個。リンク見出し（h2〜h6 で見出し文が a 1 つ。中身はリンクなしのリッチテキスト）
   * - RichText: role: subtitle。0〜1 個。見出し文の後ろの文言 */
  parts?: Array<
    | Picture<"icon">
    | Picture<"image">
    | RichText<"label">
    | RichText<"title">
    | Link<"title">
    | RichText<"subtitle">
  >;
}

/** 見出し の設定 */
export interface HeadingSettings extends CommonSettings {
  /** レベル。見出し要素のタグ
   * @default "h2" */
  level: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "p" | "dt" | ExtraOf<"HEADING.level">;
  /** 見た目（class のセット）。見出し要素に付ける */
  classSet?: ChoiceOf<"HEADING.classSet", ClassList>;
  /** 配置
   * @default "left" */
  align?: "left" | "center" | "right" | ExtraOf<"HEADING.align">;
}

/** テキスト（ブロック）
 * 段落の文章。入れ物（tag）の中に RICH_TEXT（role: text）を並べる。リード文・まとめ文もこのブロック */
export interface Text {
  type: "TEXT";
  settings: TextSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - RichText: role: text。段落 */
  parts?: Array<
    | RichText<"text">
  >;
}

/** テキスト の設定 */
export interface TextSettings extends CommonSettings {
  /** 入れ物のタグ
   * @default "p" */
  tag?: "p" | "div" | "section" | "article" | "aside" | "none" | ExtraOf<"TEXT.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"TEXT.classSet", ClassList>;
  /** 配置 */
  align?: "left" | "center" | "right" | ExtraOf<"TEXT.align">;
  /** 文字サイズ */
  fontSize?: "S" | "L" | "XL" | ExtraOf<"TEXT.fontSize">;
  /** 文字色 */
  color?: Color;
}

/** 画像（ブロック）
 * 画像のブロック。メインビジュアル・バナー（リンクつきの画像）・画像の見出し・写真クレジットを受ける。画像を置かず、入れ物の背景画像で見せる形もある */
export interface Image {
  type: "IMAGE";
  settings: ImageSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Picture: role: image。0〜20 個。画像 1 枚
   * - Link: role: link。0〜20 個。リンクつきの画像（バナー）
   * - RichText: role: credit。0〜4 個。写真クレジット「写真／店名（エリア）」
   * - ImageItem: 0〜20 個。画像を並べるときの項目（li）、または画像の見出し（h2〜h6。画像の alt が見出し文）。中身は画像かリンクつきの画像 1 つと、見出し文 */
  parts?: Array<
    | Picture<"image">
    | Link<"link">
    | RichText<"credit", ImageCreditExtra>
    | ImageItem
  >;
}

/** 画像 の設定 */
export interface ImageSettings extends CommonSettings {
  /** 入れ物のタグ。未指定なら入れ物なし（パーツがそのままルート） */
  tag?: "div" | "section" | "figure" | "p" | "center" | "ul" | "ol" | ExtraOf<"IMAGE.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"IMAGE.classSet", ClassList>;
  /** 背景画像 */
  backgroundImage?: { src: Url; color: Color | null; repeat: string | null; position: string | null };
  /** 高さ。入れ物の高さ。背景画像で見せるときの枠の高さ */
  height?: Length;
  /** 中の揃え */
  align?: "left" | "center" | "right" | ExtraOf<"IMAGE.align">;
  /** 幅。入れ物の幅 */
  width?: Length;
}

/** 画像の入れ物（li・見出し）（ブロック専用パーツ）
 * 画像を並べるときの項目（li）、または画像の見出し（h2〜h6。画像の alt が見出し文）。中身は画像かリンクつきの画像 1 つと、見出し文 */
export interface ImageItem {
  type: "IMAGE_ITEM";
  settings: ImageItemSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Picture: role: image
   * - Link: role: link
   * - RichText: role: title */
  parts?: Array<
    | Picture<"image">
    | Link<"link">
    | RichText<"title">
  >;
}

/** 画像の入れ物（li・見出し） の設定 */
export interface ImageItemSettings extends CommonSettings {
  /** 要素 */
  tag: "li" | "h2" | "h3" | "h4" | "h5" | "h6" | ExtraOf<"IMAGE_ITEM.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"IMAGE_ITEM.classSet", ClassList>;
}

/** 動画（ブロック） */
export interface Video {
  type: "VIDEO";
  settings: VideoSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - VideoSource: 1〜1 個 */
  parts: [VideoSource];
}

/** 動画 の設定 */
export interface VideoSettings extends CommonSettings {
  /** 入れ物のタグ
   * @default "div" */
  tag?: "div" | "none" | ExtraOf<"VIDEO.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"VIDEO.classSet", ClassList>;
  /** 配置 */
  align?: "left" | "center" | "right" | ExtraOf<"VIDEO.align">;
}

/** YouTube の動画（ブロック専用パーツ） */
export interface VideoYoutube {
  type: "VIDEO_YOUTUBE";
  settings: VideoYoutubeSettings;
  content?: null;
  parts?: [];
}

/** YouTube の動画 の設定 */
export interface VideoYoutubeSettings extends CommonSettings {
  /** 動画の URL */
  url: YouTubeUrl;
  /** タイトル（読み上げ用）
   * @default "YouTube video player" */
  title?: string;
}

/** ボタン（ブロック）
 * 1 つのリンク先へ誘導するボタン。1 つも、並べたもの（価格帯ボタン・キーワードの並び）も同じブロック */
export interface Button {
  type: "BUTTON";
  settings: ButtonSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - ButtonItem: 0〜30 個
   * - ButtonGroup: 0〜10 個
   * 合わせて 1 つ以上 */
  parts: Array<
    | ButtonItem
    | ButtonGroup
  >;
}

/** ボタン の設定 */
export interface ButtonSettings extends CommonSettings {
  /** 入れ物のタグ
   * @default "p" */
  tag?: "p" | "div" | "ul" | "section" | "li" | "span" | "none" | ExtraOf<"BUTTON.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"BUTTON.classSet", ClassList>;
  /** 色（ボタンの背景） */
  color?: Color;
  /** 配置 */
  align?: "left" | "center" | "right" | ExtraOf<"BUTTON.align">;
}

/** ボタン 1 つ（ブロック専用パーツ） */
export interface ButtonItem {
  type: "BUTTON_ITEM";
  settings: ButtonItemSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Link: ボタンのリンク
   * - RichText: role: label。リンクのない閉じるボタン */
  parts?: Array<
    | Link<string>
    | RichText<"label">
  >;
}

/** ボタン 1 つ の設定 */
export interface ButtonItemSettings extends CommonSettings {
  /** 要素。ボタンの入れ物。なければ a を直接置く */
  tag?: "p" | "li" | "div" | "span" | ExtraOf<"BUTTON_ITEM.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"BUTTON_ITEM.classSet", ClassList>;
}

/** ボタンの並び（ul などのまとまり）（ブロック専用パーツ） */
export interface ButtonGroup {
  type: "BUTTON_GROUP";
  settings: ButtonGroupSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - ButtonItem */
  parts?: Array<
    | ButtonItem
  >;
}

/** ボタンの並び（ul などのまとまり） の設定 */
export interface ButtonGroupSettings extends CommonSettings {
  /** 要素。並びと単独のボタンが同じ入れ物にあるもの
   * @default "ul" */
  tag?: "ul" | "div" | "p" | ExtraOf<"BUTTON_GROUP.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"BUTTON_GROUP.classSet", ClassList>;
}

/** リスト（箇条書き・条件リンクの並び）（ブロック）
 * 箇条書き */
export interface List {
  type: "LIST";
  settings: ListSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - ListItem: 0〜100 個 */
  parts?: Array<
    | ListItem
  >;
}

/** リスト（箇条書き・条件リンクの並び） の設定 */
export interface ListSettings extends CommonSettings {
  /** 要素
   * @default "ul" */
  tag?: "ul" | "ol" | "div" | "none" | ExtraOf<"LIST.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"LIST.classSet", ClassList>;
}

/** 項目（li）（ブロック専用パーツ） */
export interface ListItem {
  type: "LIST_ITEM";
  settings: ListItemSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Link: リンク 1 つの項目
   * - RichText: role: text。リンク 1 つでない項目の中身 */
  parts?: Array<
    | Link<string>
    | RichText<"text">
  >;
}

/** 項目（li） の設定 */
export interface ListItemSettings extends CommonSettings {
  /** 要素
   * @default "li" */
  tag?: "li" | "none" | ExtraOf<"LIST_ITEM.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"LIST_ITEM.classSet", ClassList>;
}

/** 定義リスト（ブロック）
 * 定義リスト */
export interface Dl {
  type: "DL";
  settings: DlSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - RichText: role: term
   * - RichText: role: desc */
  parts?: Array<
    | RichText<"term">
    | RichText<"desc">
  >;
}

/** 定義リスト の設定 */
export interface DlSettings extends CommonSettings {
  /** タグ
   * @default "dl" */
  tag?: "dl" | "none" | ExtraOf<"DL.tag">;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"DL.classSet", ClassList>;
}

/** カード一覧（ブロック）
 * 記事・プラン・店舗・ポイント・読み物へのカードの一覧。項目の中身は共通パーツ */
export interface CardList {
  type: "CARD_LIST";
  settings: CardListSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - RichText: role: caption。0〜1 個。一覧の見出し語
   * - CardListItem: 1〜100 個 */
  parts: Array<
    | RichText<"caption">
    | CardListItem
  >;
}

/** カード一覧 の設定 */
export interface CardListSettings extends CommonSettings {
  /** 組み立て（系統.型） */
  markup: ChoiceOf<"CARD_LIST.markup", string>;
  /** ルートのタグ（既定以外のとき） */
  tag?: "div" | "ol" | "none" | ExtraOf<"CARD_LIST.tag">;
  /** 一覧の class */
  classSet?: ChoiceOf<"CARD_LIST.classSet", ClassList>;
}

/** カード 1 件（ブロック専用パーツ） */
export interface CardListItem {
  type: "CARD_LIST_ITEM";
  settings: CardListItemSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Picture: role: image。0〜1 個。画像
   * - RichText: role: title。0〜3 個。タイトル
   * - RichText: role: text。0〜10 個。説明文
   * - RichText: role: label。0〜3 個。エリア・カテゴリ
   * - RichText: role: date。0〜1 個。日付
   * - Link: role: link。0〜1 個。項目のリンク
   * - Link: role: imageLink。0〜1 個。画像を包むリンク
   * - Link: role: titleLink。0〜1 個。タイトルの要素を包むリンク
   * - Link: role: title。0〜1 個。文言そのもののリンク
   * - Link: role: button。0〜1 個。カードのボタン */
  parts?: Array<
    | Picture<"image">
    | RichText<"title", CardListItemTitleExtra>
    | RichText<"text">
    | RichText<"label">
    | RichText<"date">
    | Link<"link">
    | Link<"imageLink">
    | Link<"titleLink">
    | Link<"title">
    | Link<"button">
  >;
}

/** カード 1 件 の設定 */
export interface CardListItemSettings extends CommonSettings {
  /** 組み立て（ブロックと違うときだけ）。同じ一覧の中で項目の組み立てが違うもの */
  markup?: ChoiceOf<"CARD_LIST_ITEM.markup", string>;
  /** 項目のタグ（既定以外のとき） */
  tag?: "div" | ExtraOf<"CARD_LIST_ITEM.tag">;
  /** 項目の class */
  classSet?: ChoiceOf<"CARD_LIST_ITEM.classSet", ClassList>;
}

/** 手順・解説リスト（ブロック）
 * 番号付きの手順・解説（タイトル＋画像＋本文の繰り返し）。ブロックのルートは手順のリスト */
export interface Steps {
  type: "STEPS";
  settings: StepsSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - StepsItem: 1〜10 個 */
  parts: Array<
    | StepsItem
  >;
}

/** 手順・解説リスト の設定 */
export interface StepsSettings extends CommonSettings {
  /** 構造の型
   * @default "accordion" */
  markup?: ChoiceOf<"STEPS.markup", string>;
  /** 見た目（class のセット）。見た目（class のセット） */
  classSet?: ChoiceOf<"STEPS.classSet", ClassList>;
  /** 開閉する（accordion） */
  collapsible?: boolean;
  /** 番号を付ける（accordion） */
  numbering?: boolean;
  /** HowTo の JSON-LD
   * @default "none" */
  jsonLd?: "auto" | "none" | "custom" | ExtraOf<"STEPS.jsonLd">;
  /** HowTo の名前（JSON-LD の name） */
  jsonLdName?: string;
}

/** 手順 1 つ（ブロック専用パーツ） */
export interface StepsItem {
  type: "STEPS_ITEM";
  settings: StepsItemSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Picture: role: icon。0〜1 個
   * - RichText: role: title。0〜1 個
   * - Picture: role: image。0〜1 個
   * - RichText: role: text。0〜1 個 */
  parts?: Array<
    | Picture<"icon">
    | RichText<"title">
    | Picture<"image">
    | RichText<"text">
  >;
}

/** 手順 1 つ の設定 */
export interface StepsItemSettings extends CommonSettings {
  /** 画像の位置（howtoList）
   * @default "after" */
  imagePosition?: "after" | "before" | "inText" | "only" | ExtraOf<"STEPS_ITEM.imagePosition">;
}

/** FAQ（よくある質問）（ブロック）
 * よくある質問・Q&A */
export interface Faq {
  type: "FAQ";
  settings: FaqSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - FaqItem: 1〜20 個 */
  parts: Array<
    | FaqItem
  >;
}

/** FAQ（よくある質問） の設定 */
export interface FaqSettings extends CommonSettings {
  /** 構造の型
   * @default "perItem" */
  markup?: ChoiceOf<"FAQ.markup", string>;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"FAQ.classSet", ClassList>;
  /** 開閉する */
  collapsible?: boolean;
  /** FAQPage の JSON-LD
   * @default "auto" */
  jsonLd?: "auto" | "none" | "custom" | ExtraOf<"FAQ.jsonLd">;
}

/** 質問と回答の組（ブロック専用パーツ） */
export interface FaqItem {
  type: "FAQ_ITEM";
  settings: FaqItemSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Picture: role: logo。0〜1 個
   * - RichText: role: question。1〜1 個
   * - RichText: role: answer。1〜1 個
   * - Picture: role: figure。0〜1 個 */
  parts?: Array<
    | Picture<"logo">
    | RichText<"question">
    | RichText<"answer">
    | Picture<"figure">
  >;
}

/** 質問と回答の組 の設定 */
export interface FaqItemSettings extends CommonSettings {
  /** 最初から開いておく */
  initiallyOpen?: boolean;
  /** JSON-LD に入れない */
  jsonLdExclude?: boolean;
}

/** パンくず（ブロック）
 * サイト内の階層を示すパンくず */
export interface Breadcrumb {
  type: "BREADCRUMB";
  settings: BreadcrumbSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - BreadcrumbItem: 1〜10 個 */
  parts: Array<
    | BreadcrumbItem
  >;
}

/** パンくず の設定 */
export interface BreadcrumbSettings extends CommonSettings {
  /** HTML の形
   * @default "sp" */
  markup: ChoiceOf<"BREADCRUMB.markup", string>;
  /** JSON-LD を出す
   * @default "markup が sp・ldOnly なら true" */
  jsonLd?: boolean;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"BREADCRUMB.classSet", ClassList>;
}

/** パンくずの項目（li）（ブロック専用パーツ） */
export interface BreadcrumbItem {
  type: "BREADCRUMB_ITEM";
  settings: BreadcrumbItemSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Link: role: link。リンクのある項目
   * - RichText: role: current。リンクのない項目（現在のページ） */
  parts?: Array<
    | Link<"link">
    | RichText<"current">
  >;
}

/** パンくずの項目（li） の設定 */
export interface BreadcrumbItemSettings extends CommonSettings {

}

/** 目次（ページ内リンク）（ブロック）
 * ページ内の各所へ移動するリンクの一覧（目次）。リンク先はブロックを選ぶ（LINK の blockRef）。2 階層目は TOC_LIST。目次の見出しは前に HEADING として置く */
export interface Toc {
  type: "TOC";
  settings: TocSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - TocItem: 1〜20 個 */
  parts: Array<
    | TocItem
  >;
}

/** 目次（ページ内リンク） の設定 */
export interface TocSettings extends CommonSettings {
  /** 項目の形
   * @default "link" */
  markup?: ChoiceOf<"TOC.markup", string>;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"TOC.classSet", ClassList>;
}

/** 目次の項目（li）（ブロック専用パーツ） */
export interface TocItem {
  type: "TOC_ITEM";
  settings: TocItemSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Link: role: link。a
   * - TocList: 0〜1 個 */
  parts?: Array<
    | Link<"link">
    | TocList
  >;
}

/** 目次の項目（li） の設定 */
export interface TocItemSettings extends CommonSettings {
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"TOC_ITEM.classSet", ClassList>;
}

/** 子のリスト（2 階層目の ul）（ブロック専用パーツ） */
export interface TocList {
  type: "TOC_LIST";
  settings: TocListSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - TocItem */
  parts?: Array<
    | TocItem
  >;
}

/** 子のリスト（2 階層目の ul） の設定 */
export interface TocListSettings extends CommonSettings {
  /** 項目の形
   * @default "link" */
  markup?: ChoiceOf<"TOC_LIST.markup", string>;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"TOC_LIST.classSet", ClassList>;
}

/** タブ（ページ切り替え）（ブロック）
 * 関連ページをタブの形で並べ、表示中のページをリンクなしで示す */
export interface TabNav {
  type: "TAB_NAV";
  settings: TabNavSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - TabNavItem: 0〜8 個 */
  parts?: Array<
    | TabNavItem
  >;
}

/** タブ（ページ切り替え） の設定 */
export interface TabNavSettings extends CommonSettings {
  /** 形
   * @default "list" */
  markup?: ChoiceOf<"TAB_NAV.markup", string>;
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"TAB_NAV.classSet", ClassList>;
}

/** タブ（li）（ブロック専用パーツ） */
export interface TabNavItem {
  type: "TAB_NAV_ITEM";
  settings: TabNavItemSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Link: 別ページへのタブ
   * - Picture: リンクのない画像タブ（表示中）
   * - RichText: role: label。リンクのない文字タブ（表示中） */
  parts?: Array<
    | Link<string>
    | Picture<string>
    | RichText<"label">
  >;
}

/** タブ（li） の設定 */
export interface TabNavItemSettings extends CommonSettings {
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"TAB_NAV_ITEM.classSet", ClassList>;
}

/** 日付から探す（ブロック）
 * 日付ごとの絞り込みリンクを週・月ごとのリストで並べたカレンダー */
export interface Calendar {
  type: "CALENDAR";
  settings: CalendarSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - RichText: role: month
   * - CalendarRow: 1〜12 個 */
  parts: Array<
    | RichText<"month">
    | CalendarRow
  >;
}

/** 日付から探す の設定 */
export interface CalendarSettings extends CommonSettings {

}

/** 週（月）のリスト（ul）（ブロック専用パーツ） */
export interface CalendarRow {
  type: "CALENDAR_ROW";
  settings: CalendarRowSettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - CalendarDay: 0〜42 個 */
  parts?: Array<
    | CalendarDay
  >;
}

/** 週（月）のリスト（ul） の設定 */
export interface CalendarRowSettings extends CommonSettings {
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"CALENDAR_ROW.classSet", ClassList>;
}

/** 日付（li）（ブロック専用パーツ） */
export interface CalendarDay {
  type: "CALENDAR_DAY";
  settings: CalendarDaySettings;
  content?: null;
  /** 子パーツ（並び順どおりに描く）
   * - Link: role: date。日付のリンク
   * - RichText: role: label。リンクのない欄 */
  parts?: Array<
    | Link<"date">
    | RichText<"label">
  >;
}

/** 日付（li） の設定 */
export interface CalendarDaySettings extends CommonSettings {
  /** 見た目（class のセット） */
  classSet?: ChoiceOf<"CALENDAR_DAY.classSet", ClassList>;
}
