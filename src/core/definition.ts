import type { Json, TypeName } from "./types";

// CORE_DESIGN.md 4.1 の叩き台のうち、極小構成で使う部分だけを実装している

export interface StringProp {
  kind: "string";
  label: string;
  default: string;
  /** 複数行の入力にする */
  multiline?: boolean;
  /**
   * プレビューで直接（装飾の無い文字として）編集できるようにする（ボタンのラベルなど）。
   * Renderer は editableProp() を付けた要素に、値をエスケープしただけの文字を入れて描く
   */
  inline?: boolean;
}

export interface UrlProp {
  kind: "url";
  label: string;
  default: string;
}

/** 数値。min〜max の範囲に限る */
export interface NumberProp {
  kind: "number";
  label: string;
  default: number;
  min: number;
  max: number;
  /** 刻み。既定は 1 */
  step?: number;
  /** インスペクタで値の後ろに出す単位（"%" など）。値には含めない */
  unit?: string;
  /** インスペクタをスライダーにする（既定は数値の入力欄） */
  slider?: boolean;
}

export interface EnumOption {
  value: string;
  label: string;
}

export interface EnumProp {
  kind: "enum";
  label: string;
  options: readonly EnumOption[];
  default: string;
}

/**
 * リッチテキスト（CORE_DESIGN.md 4.2）。Core にとっては 1 つの不透明な文字列で、
 * 中身の意味は format（例: "html-block"）ごとに Part 編集 UI と Renderer が決める
 */
export interface RichTextProp {
  kind: "richText";
  label: string;
  format: string;
  default: string;
}

/**
 * 画像。値は公開する URL の文字列（空文字は画像なし）。
 * 編集中に選んだ画像は Editor のメモリに置き、保存するときに AssetDriver で公開する URL に置く
 */
export interface ImageProp {
  kind: "image";
  label: string;
  default: string;
  /** 選べるファイルの種類（<input type="file"> の accept）。既定は PNG・JPEG・GIF・WebP・AVIF */
  accept?: string;
}

export type PropSpec = StringProp | UrlProp | NumberProp | EnumProp | RichTextProp | ImageProp;

/** 子の置き場所の定義（CORE_DESIGN.md 3.2） */
export interface SlotSpec {
  /** blocks: 自由に追加・移動できる。parts: 親の Definition が決めた範囲で編集する */
  kind: "blocks" | "parts";
  /** 置ける型。groups と types のどちらかに当たれば置ける */
  accept: { groups?: readonly string[]; types?: readonly TypeName[] };
  max?: number;
  label?: string;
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
   * テンプレート固有ブロックにする。値はそのブロックを持つテンプレートの名前。
   * テンプレート固有ブロックは利用者が追加・削除できない（props の設定と移動はできる）。
   * Resolve でテンプレートを指定したとき、そのテンプレートのものだけを描く
   */
  template?: string;
}

const TYPE_NAME = /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/;
const TEMPLATE_NAME = /^[a-z][a-z0-9-]*$/;

/** Definition を検査して返す。型推論のために const 型引数で受ける */
export function defineType<const D extends Definition>(def: D): D {
  if (!TYPE_NAME.test(def.type)) {
    throw new Error(`型名は "名前空間:名前" の形にしてください: ${def.type}`);
  }
  if (def.type.startsWith("core:")) {
    throw new Error(`"core:" は本体が予約しています: ${def.type}`);
  }
  if (def.template !== undefined && !TEMPLATE_NAME.test(def.template)) {
    throw new Error(`${def.type}: template は英小文字・数字・"-" の名前にしてください: ${def.template}`);
  }
  if (!Number.isInteger(def.version) || def.version < 1) {
    throw new Error(`${def.type}: version は 1 以上の整数にしてください`);
  }
  for (const [key, spec] of Object.entries(def.props)) {
    if (spec.kind === "number" && !(spec.min <= spec.max && (spec.step ?? 1) > 0)) {
      throw new Error(`${def.type}.${key}: min・max・step が不正です`);
    }
    const error = checkPropValue(spec, spec.default);
    if (error) throw new Error(`${def.type}.${key}: 既定値が不正です（${error}）`);
  }
  return def;
}

/** 値が props の定義に合うかを見る。合わなければ理由を返す（hard の検査） */
export function checkPropValue(spec: PropSpec, value: Json): string | null {
  switch (spec.kind) {
    case "string":
    case "url":
    case "richText":
    case "image":
      return typeof value === "string" ? null : "文字列ではありません";
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) return "数値ではありません";
      return value >= spec.min && value <= spec.max ? null : `${spec.min}〜${spec.max} の範囲にありません`;
    case "enum":
      return typeof value === "string" && spec.options.some((o) => o.value === value)
        ? null
        : "選択肢にない値です";
  }
}
