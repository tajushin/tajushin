import { checkName, isCondition } from "./condition";
import type { Condition, Json, TypeName } from "./types";

// CORE_DESIGN.md 4.1 の叩き台のうち、極小構成で使う部分だけを実装している

/** 入力欄を出す条件の 1 つ。in は値がそのどれかに等しい、min は値が数値でそれ以上（両方書けば両方） */
export interface PropCondition {
  in?: readonly (string | number | boolean | null)[];
  min?: number;
}

/** props の定義に共通するもの */
interface PropBase {
  label: string;
  /** インスペクタで入力欄の下に出す説明 */
  hint?: string;
  /**
   * インスペクタに入力欄を出す条件（キーはほかの props。すべて満たすときだけ出す）。
   * 値の持ち方は変えない（隠れている間も値は残り、検査もされる）
   */
  visibleWhen?: Readonly<Record<string, PropCondition>>;
  /**
   * インスペクタでまとめて出す組の名前（「余白」など）。同じ組の props は、組の名前の見出しの下に、組でない props の後ろに並べる。
   * 組の中に値の無い props（optional）があれば「既定に戻す」を、inherit（ルートの型が持つもの）があれば「全ブロックに揃える」のボタンを付ける
   */
  group?: string;
  /**
   * インスペクタに入力欄を出さない（移行データの属性など、編集画面では直さないが落とせない値）。
   * 値の持ち方は変えない（検査・保持・保存はほかの props と同じ）。その場の編集は、描き方が editableProp を付けたときだけ
   */
  hidden?: boolean;
}

export interface StringProp extends PropBase {
  kind: "string";
  default: string;
  /** 複数行の入力にする */
  multiline?: boolean;
  /**
   * プレビューで直接（装飾の無い文字として）編集できるようにする（ボタンのラベルなど）。
   * Renderer は editableProp() を付けた要素に、値をエスケープしただけの文字を入れて描く
   */
  inline?: boolean;
}

/** 真偽値。インスペクタではチェックボックスにする */
export interface BooleanProp extends PropBase {
  kind: "boolean";
  default: boolean;
}

export interface UrlProp extends PropBase {
  kind: "url";
  default: string;
}

/** 数値。min〜max の範囲に限る */
export interface NumberProp extends PropBase {
  kind: "number";
  default: number;
  min: number;
  max: number;
  /** 刻み。既定は 1 */
  step?: number;
  /** インスペクタで値の後ろに出す単位（"%" など）。値には含めない */
  unit?: string;
  /** インスペクタをスライダーにする（既定は数値の入力欄） */
  slider?: boolean;
  /**
   * インスペクタを min〜max を step 刻みにした選択肢にする（列の数など、範囲の狭い整数向け）。
   * 入力欄と違い、打っている途中の値（"10" を打つ途中の "1"）が入らない
   */
  select?: boolean;
  /**
   * 値が無くてよい。Registry.createNode は値を入れず、値が無いときは inherit（あれば）か default を使う。
   * 値を消す（setProps の unset）と、既定に戻る
   */
  optional?: boolean;
  /**
   * 値が無いときに使う、ルートの Node（ページ）の props のキー（全ブロック共通の余白など）。optional と一緒に書く。
   * 無いときは default を使う（型ごとの既定）。ルートの型がその props を持たないときも default を使う
   */
  inherit?: string;
  /**
   * この数値を使わない状態に切り替える真偽値の props（列の幅を 1fr にする、など）。select でない入力欄で使える。
   * インスペクタは見出しの下にチェックボックス（label）を置き、チェック中は数値の入力欄だけを無効にして、
   * 見出しの横に値の代わりに text を出す。prop の側は単独の入力欄を出さない
   */
  toggle?: NumberToggle;
}

export interface NumberToggle {
  /** 真偽値の props のキー。true のとき、この数値を使わない */
  prop: string;
  /** チェックボックスの文言 */
  label: string;
  /** チェック中に、値の代わりに出す文字（"1fr" など） */
  text: string;
}

export interface EnumOption {
  value: string;
  label: string;
}

export interface EnumProp extends PropBase {
  kind: "enum";
  options: readonly EnumOption[];
  default: string;
}

/**
 * リッチテキスト（CORE_DESIGN.md 4.2）。Core にとっては 1 つの不透明な文字列で、
 * 中身の意味は format（例: "html-block"）ごとに Part 編集 UI と Renderer が決める
 */
export interface RichTextProp extends PropBase {
  kind: "richText";
  format: string;
  default: string;
}

/**
 * 画像。値は公開する URL の文字列（空文字は画像なし）。
 * 編集中に選んだ画像は Editor のメモリに置き、保存するときに AssetDriver で公開する URL に置く
 */
export interface ImageProp extends PropBase {
  kind: "image";
  default: string;
  /** 選べるファイルの種類（<input type="file"> の accept）。既定は PNG・JPEG・GIF・WebP・AVIF */
  accept?: string;
}

/** 色。値は "#rrggbb"（小文字でも大文字でもよい）。インスペクタでは色を選ぶ入力欄にする */
export interface ColorProp extends PropBase {
  kind: "color";
  default: string;
}

export type PropSpec = StringProp | BooleanProp | UrlProp | NumberProp | EnumProp | RichTextProp | ImageProp | ColorProp;

/**
 * props の定義 1 つの値の型。選択肢は、値をリテラルで書いていれば（defineType に直接書いたもの）その値の合併型、
 * そうでなければ string。文字列・URL・リッチテキスト・画像・色は string
 */
export type PropValue<S extends PropSpec> = S extends { kind: "number" }
  ? number
  : S extends { kind: "boolean" }
    ? boolean
    : S extends { kind: "enum"; options: readonly { value: infer V }[] }
      ? V
      : string;

/**
 * Definition の props の値の型（キーごと）。フレームワークの部品の props の型に使う
 *
 *   type CardProps = PropsOf<typeof card>;  // { title: string; columns: number; ... }
 */
export type PropsOf<D extends { props: Readonly<Record<string, PropSpec>> }> = {
  readonly [K in keyof D["props"]]: PropValue<D["props"][K]>;
};

/** 子の置き場所の定義（CORE_DESIGN.md 3.2） */
export interface SlotSpec {
  /** blocks: 自由に追加・移動できる。parts: 親の Definition が決めた範囲で編集する */
  kind: "blocks" | "parts";
  /** 置ける型。groups と types のどちらかに当たれば置ける */
  accept: { groups?: readonly string[]; types?: readonly TypeName[] };
  max?: number;
  label?: string;
  /**
   * parts の Slot の子の数を props から決める（グリッドのマスなど）。子は fill.type の Node で、利用者は足し引きしない。
   * Registry.createNode が既定の props に合う数だけ作り、Session.planProps が props の変更に合わせて足し引き・並べ替えをする
   */
  fill?: SlotFill;
}

export interface SlotFill {
  /** 子の型 */
  type: TypeName;
  /** props に合う子の数。整数でない・負の値は 0、max を超える値は max として扱う */
  count(props: Readonly<Record<string, Json>>): number;
  /**
   * props を prev から next に変えたとき、index 番目の子を何番目に置くか。置かない（消す）なら null。
   * 省くと同じ位置に置く（数が減ったら後ろから消える）
   */
  place?(index: number, prev: Readonly<Record<string, Json>>, next: Readonly<Record<string, Json>>): number | null;
}

export interface Definition {
  type: TypeName;
  version: number;
  /** Slot の受け入れ判定に使うグループ */
  groups: readonly string[];
  props: Readonly<Record<string, PropSpec>>;
  slots: Readonly<Record<string, SlotSpec>>;
  editor: { label: string };
  /**
   * この型を入れ子にできる数（自分を含めて、祖先にこの型がいくつまであってよいか）。
   * 1 なら自分の中に自分を置けない。2 なら 1 段だけ置ける。省くと制限しない。
   * 派生元（baseType）が同じ型は、同じ型として数える
   */
  maxNesting?: number;
  /**
   * 派生元の型（extendType が、元の型の派生元か、元の型そのものを入れる）。
   * 入れ子の数（maxNesting）を、元の型と派生の型を合わせて数えるのに使う
   */
  baseType?: TypeName;
  /**
   * props を prev から next に変えるとき、ほかの props も合わせて変える（種類を変えたら値を写し替えるなど）。
   * set は一緒に変える props。confirm を返すと、Editor は適用する前に利用者に確かめる（消える内容があるときなど）。
   * Session.planProps が呼ぶ。合わせて変えるものが無ければ null
   */
  adjust?(
    prev: Readonly<Record<string, Json>>,
    next: Readonly<Record<string, Json>>,
  ): { set?: { [key: string]: Json }; confirm?: string } | null;
  /**
   * そのテンプレートのブロックにする。値はテンプレートの名前か、その配列（同じ形のブロックを、いくつものテンプレートで使うとき）。
   * Resolve でテンプレートを指定したとき、そのテンプレートのものだけを描く。
   * addable を付けなければテンプレート固有ブロック（テンプレートが置き、利用者は追加・削除できない。props の設定と移動はできる。
   * movable: false で移動もできなくなる）
   */
  template?: string | readonly string[];
  /**
   * テンプレートが提供する、利用者が追加・削除できるブロックにする（template と一緒に書く）。
   * Editor は、そのテンプレートで開いたときだけパレットに出す
   */
  addable?: boolean;
  /**
   * テンプレート固有ブロックを、利用者が動かせるか。false にすると、Session がそのブロック（を含む部分木）の move を拒否し、
   * Editor は ↑↓ を出さない（テンプレートの骨格の並びを保つ）。ほかのブロックがその前後へ移るのはできる。
   * 省くと動かせる。テンプレート固有ブロック（template を付け、addable を付けない型）にだけ書ける
   */
  movable?: boolean;
  /**
   * 型で決まる表示条件（CORE_DESIGN.md 10.6.5）。この型の Node は、Node の when の前にこれがあるものとして扱う
   * （Resolve・公開ページ・編集画面で畳むのも同じ）。テンプレートのブロック（template を書いた型）にだけ書ける。
   * 端末で骨格の違うテンプレートの、片方の端末にしか無い固有ブロックに使う（{ kind: "core:device", in: ["sp"] } など）。
   * 利用者は変えられない。条件の値は Registry が検査する
   */
  when?: readonly Condition[];
  /**
   * この型が出しうる危ない出力（CORE_DESIGN.md 10.4）。"raw-html"（任意の HTML）・"script"（スクリプト）など。
   * Core は強制せず、宣言を公開するだけ。Editor は、"raw-html"・"script" の型を描いたプレビューを無害化し
   * （on* 属性・javascript: の URL・埋め込みなどを外す）、mountEditor の allowedCapabilities に無いものを宣言した型は、
   * 追加・編集させない（移動・削除はできる）
   */
  capabilities?: readonly string[];
}

/**
 * capabilities（型・リッチテキストの装飾や属性が宣言したもの）に、利用者に許されていないものがあるか。
 * allowed は mountEditor の allowedCapabilities と同じもので、undefined ならすべて許す
 */
export function isRestricted(capabilities: readonly string[] | undefined, allowed: readonly string[] | undefined): boolean {
  return allowed !== undefined && (capabilities ?? []).some((c) => !allowed.includes(c));
}

/** プレビューで無害化する capabilities（CORE_DESIGN.md 10.4） */
const INERT_CAPABILITIES: readonly string[] = ["raw-html", "script"];

/**
 * 危ない出力（任意の HTML・スクリプト）を宣言した型か。Editor は、この型を描いたプレビューを無害化する。
 * フレームワークの部品で描くと、Preview Agent は文字列で描く（フレームワークが入れる要素は、文書に入れる前に無害化できないため）
 */
export function hasInertOutput(def: Pick<Definition, "capabilities">): boolean {
  return def.capabilities?.some((c) => INERT_CAPABILITIES.includes(c)) ?? false;
}

/**
 * ブロックセット。Editor のパレットで、ブロックをまとめて見出しを付けて出す単位（mountEditor の blockSets）。
 * Registry には、blocks を別に登録する
 */
export interface BlockSet {
  /** 名前（"tajushin:basic" など） */
  name: string;
  /** パレットに出す見出し */
  label: string;
  /** パレットに並べる順の Definition */
  blocks: readonly Definition[];
  /** 土台のセット（基本ブロックセットなど）。パレットの一番下に出す */
  base?: boolean;
}

/** template（mountEditor・resolve に渡すテンプレートの名前。省くとテンプレートを使わない）で表示する型か */
export function isShownInTemplate(def: Definition, template: string | undefined): boolean {
  return def.template === undefined || (template !== undefined && templatesOf(def).includes(template));
}

/** Definition の template を、テンプレートの名前の配列にする（template が無ければ空） */
export function templatesOf(def: Definition): readonly string[] {
  if (def.template === undefined) return [];
  return typeof def.template === "string" ? [def.template] : def.template;
}

/** テンプレート固有ブロック（テンプレートが置き、利用者は追加・削除できない）か */
export function isFixedTemplateBlock(def: Definition): boolean {
  return def.template !== undefined && def.addable !== true;
}

const TEMPLATE_NAME = /^[a-z][a-z0-9-]*$/;

/**
 * props に使えない名前。フレームワークの Adapter が部品に渡すときに、ほかの意味で使う（Slot の子を渡す slots、
 * React・Vue が自分で扱う key・ref と、Vue の ref_for・ref_key・onVnode〜、余白の属性と混ざる class・style）
 */
const RESERVED_PROPS: ReadonlySet<string> = new Set(["slots", "key", "ref", "ref_for", "ref_key", "class", "style"]);

/** props に使えない名前か（RESERVED_PROPS と、Vue が VNode の動きに使う onVnode〜） */
function isReservedProp(name: string): boolean {
  return RESERVED_PROPS.has(name) || name.startsWith("onVnode");
}

/** Definition を検査して返す。型推論のために const 型引数で受ける */
export function defineType<const D extends Definition>(def: D): D {
  checkName(def.type, "型名");
  if (def.template !== undefined) {
    const names = templatesOf(def);
    const bad = names.find((name) => typeof name !== "string" || !TEMPLATE_NAME.test(name));
    if (names.length === 0 || bad !== undefined) {
      throw new Error(`${def.type}: template は英小文字・数字・"-" の名前（か、その 1 つ以上の配列）にしてください: ${String(bad ?? "[]")}`);
    }
  }
  if (def.addable && def.template === undefined) {
    throw new Error(`${def.type}: addable は template と一緒に書いてください`);
  }
  if (def.capabilities !== undefined && !def.capabilities.every((c) => typeof c === "string" && c !== "")) {
    throw new Error(`${def.type}: capabilities は空でない文字列の配列にしてください`);
  }
  if (def.movable !== undefined && !isFixedTemplateBlock(def)) {
    throw new Error(`${def.type}: movable はテンプレート固有ブロック（template を付け、addable を付けない型）に書いてください`);
  }
  if (def.when !== undefined) {
    if (def.template === undefined) throw new Error(`${def.type}: when はテンプレートのブロック（template を書いた型）に書いてください`);
    if (!Array.isArray(def.when) || def.when.length === 0 || !def.when.every(isCondition)) {
      throw new Error(`${def.type}: when は表示条件（kind を持つオブジェクト）を 1 つ以上並べた配列にしてください`);
    }
  }
  if (!Number.isInteger(def.version) || def.version < 1) {
    throw new Error(`${def.type}: version は 1 以上の整数にしてください`);
  }
  if (def.maxNesting !== undefined && !(Number.isInteger(def.maxNesting) && def.maxNesting >= 1)) {
    throw new Error(`${def.type}: maxNesting は 1 以上の整数にしてください`);
  }
  const reserved = Object.keys(def.props).find(isReservedProp);
  if (reserved !== undefined) throw new Error(`${def.type}: props の名前に "${reserved}" は使えません（フレームワークの部品に渡すときに使う名前）`);
  for (const [key, spec] of Object.entries(def.props)) {
    if (spec.kind === "number" && !(spec.min <= spec.max && (spec.step ?? 1) > 0)) {
      throw new Error(`${def.type}.${key}: min・max・step が不正です`);
    }
    const error = checkPropValue(spec, spec.default);
    if (error) throw new Error(`${def.type}.${key}: 既定値が不正です（${error}）`);
    if (spec.kind === "number" && spec.inherit !== undefined && !spec.optional) {
      throw new Error(`${def.type}.${key}: inherit は optional と一緒に書いてください`);
    }
    if (spec.kind === "number" && spec.toggle) {
      const target = def.props[spec.toggle.prop];
      if (spec.select || spec.toggle.prop === key || target?.kind !== "boolean") {
        throw new Error(`${def.type}.${key}: toggle は select でない数値に、真偽値の props を指して書いてください`);
      }
    }
    for (const other of Object.keys(spec.visibleWhen ?? {})) {
      if (other === key || !Object.hasOwn(def.props, other)) {
        throw new Error(`${def.type}.${key}: visibleWhen が指す props がありません: ${other}`);
      }
    }
  }
  for (const [name, slot] of Object.entries(def.slots)) {
    if (slot.fill && (slot.kind !== "parts" || !slot.accept.types?.includes(slot.fill.type))) {
      throw new Error(`${def.type}.${name}: fill は parts の Slot に、accept.types に含めた型で指定してください`);
    }
  }
  return def;
}

/**
 * 既存の型を元に、型を作る（extendType）ときに変えるもの。type は必須。
 * props・slots は元のものに足す（同じキーなら置き換える）。元の props・slots は消せない。
 * version を省くと、別の型名なら 1（新しい型の版の始まり）、同じ型名なら元の版にする
 */
export interface TypeExtension extends Partial<Omit<Definition, "type" | "props" | "slots" | "editor">> {
  type: TypeName;
  props?: Readonly<Record<string, PropSpec>>;
  slots?: Readonly<Record<string, SlotSpec>>;
  editor?: Partial<Definition["editor"]>;
}

/**
 * extendType の結果の型。props は元の props に、足した props を重ねたもの。version は型名で変わるので number。
 * baseType（派生元の型名）は必ず入る
 */
export type ExtendedType<B extends Definition, E extends TypeExtension> = Omit<
  B,
  keyof E | "props" | "slots" | "editor" | "version" | "baseType"
> &
  Omit<E, "props" | "slots" | "editor" | "version" | "baseType"> & {
    version: number;
    baseType: TypeName;
    props: E["props"] extends Readonly<Record<string, PropSpec>> ? Omit<B["props"], keyof E["props"]> & E["props"] : B["props"];
    slots: E["slots"] extends Readonly<Record<string, SlotSpec>> ? Omit<B["slots"], keyof E["slots"]> & E["slots"] : B["slots"];
    editor: Definition["editor"];
  };

/**
 * base を元に型を作る（基本ブロックの派生など）。adjust・maxNesting などの、ext に書かなかったものは base のものを使う。
 * 結果は defineType と同じく検査する
 */
export function extendType<const B extends Definition, const E extends TypeExtension>(base: B, ext: E): ExtendedType<B, E> {
  const { props, slots, editor, ...rest } = ext;
  const def: Definition = {
    ...base,
    version: ext.type === base.type ? base.version : 1,
    baseType: base.baseType ?? base.type,
    ...rest,
    props: { ...base.props, ...props },
    slots: { ...base.slots, ...slots },
    editor: { ...base.editor, ...editor },
  };
  return defineType(def) as ExtendedType<B, E>;
}

/**
 * インスペクタに def の props の key の入力欄を出すか（visibleWhen をすべて満たすか）。
 * 条件の props の値は、描き方と同じく、無い・不正なら既定値として見る
 */
export function isPropVisible(def: Pick<Definition, "props">, key: string, props: Readonly<Record<string, Json>>): boolean {
  return Object.entries(def.props[key]?.visibleWhen ?? {}).every(([name, cond]) => {
    // visibleWhen が指す props は、defineType が同じ Definition にあることを確かめている
    const value = validValue(def.props[name]!, props[name]);
    if (cond.in && !cond.in.some((v) => v === value)) return false;
    if (cond.min !== undefined && !(typeof value === "number" && value >= cond.min)) return false;
    return true;
  });
}

/** fill の子の数を、0〜max の整数に収める */
export function fillCount(slot: SlotSpec, props: Readonly<Record<string, Json>>): number {
  if (!slot.fill) return 0;
  const raw = slot.fill.count(props);
  const count = Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
  return slot.max !== undefined ? Math.min(count, slot.max) : count;
}

/** 値が props の定義（範囲・選択肢）に合えばその値、合わなければ（値が無いときも）既定値 */
export function validValue<S extends PropSpec>(spec: S, value: Json | undefined): Widen<S["default"]> {
  return (value !== undefined && checkPropValue(spec, value) === null ? value : spec.default) as Widen<S["default"]>;
}

/** 既定値のリテラル型（"left"・100 など）を、値の型（string・number・boolean）に広げる */
type Widen<T> = T extends number ? number : T extends string ? string : T extends boolean ? boolean : T;

/** 値が props の定義に合うかを見る。合わなければ理由を返す（hard の検査） */
export function checkPropValue(spec: PropSpec, value: Json): string | null {
  switch (spec.kind) {
    case "string":
    case "url":
    case "richText":
    case "image":
      return typeof value === "string" ? null : "文字列ではありません";
    case "boolean":
      return typeof value === "boolean" ? null : "真偽値ではありません";
    case "color":
      return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? null : "#rrggbb の形の色ではありません";
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) return "数値ではありません";
      return value >= spec.min && value <= spec.max ? null : `${spec.min}〜${spec.max} の範囲にありません`;
    case "enum":
      return typeof value === "string" && spec.options.some((o) => o.value === value)
        ? null
        : "選択肢にない値です";
  }
}
