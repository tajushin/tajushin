import { checkContext, type ConditionContext } from "../core/index";
import { classTokens, type PreviewSource } from "./template";

// 編集画面のプレビュー（CORE_DESIGN.md 10.6）。mountEditor の preview・previews を検査して、プレビューの並びにする

/**
 * 切り替えて見せるプレビュー 1 つ（mountEditor の previews）。読み込むもの（PreviewSource）に、名前・幅・文脈を足したもの
 */
export type PreviewOption = PreviewSource & {
  /** プレビューの名前。編集画面の中で一意にする */
  name: string;
  /** ツールバーの切り替えに出す名前 */
  label: string;
  /**
   * iframe の幅（CSS の px）。省くと枠の幅いっぱい。初めは、枠より広ければ枠の幅に収まるまで縮めて見せる（倍率。CORE_DESIGN.md 10.7）
   */
  width?: number;
  /**
   * 表示条件を評価する文脈（端末・日時など。resolve に渡す context と同じ形）。描き方には RenderContext.context で渡る。
   * JSON の値に限る（描画のメッセージでプレビューに送る）。省くと評価しない
   */
  context?: ConditionContext;
};

/** 検査したプレビュー */
export interface PreviewEntry {
  /** previews の name（preview（1 つだけ）のときは無い） */
  name?: string;
  label: string;
  width?: number;
  context?: ConditionContext;
  /** 中身を描く場所に足す class（rootClass を名前ごとに分けたもの） */
  rootClass: string[];
  source: PreviewSource;
}

/**
 * preview・previews を検査し、プレビューの並びにする。正しくなければ例外を投げる。
 * deviceNames は mountEditor の devices の名前。空でなく、文脈の device がそこに無ければ、コンソールに知らせる（書き違いに気付けるように）。
 * caller は、例外の文に出す呼び出し元の関数の名前
 */
export function previewEntries(
  options: { preview?: PreviewSource; previews?: readonly PreviewOption[] },
  deviceNames: readonly string[],
  caller = "mountEditor",
): PreviewEntry[] {
  const { preview, previews } = options;
  if ((preview === undefined) === (previews === undefined)) {
    throw new Error(`${caller} には、preview か previews のどちらか一方を渡してください`);
  }
  if (preview !== undefined) return [{ label: "プレビュー", rootClass: rootClassOf(preview), source: preview }];
  if (previews!.length === 0) throw new Error("previews に、プレビューを 1 つ以上渡してください");
  const names = new Set<string>();
  return previews!.map((option) => {
    const { name, label, width, context } = option;
    if (typeof name !== "string" || name === "") throw new Error("プレビューの name に、空でない文字列を渡してください");
    if (names.has(name)) throw new Error(`プレビューの name が重なっています: ${name}`);
    names.add(name);
    if (typeof label !== "string") throw new Error(`プレビューの label に、文字列を渡してください: ${name}`);
    if (width !== undefined && !(typeof width === "number" && Number.isFinite(width) && width > 0)) {
      throw new Error(`プレビューの width は正の数にしてください: ${name}`);
    }
    if (context !== undefined) {
      if (!isJsonObject(context)) throw new Error(`プレビューの context は、JSON の値だけを持つオブジェクトにしてください: ${name}`);
      checkContext(context);
      const device = context.device;
      if (device !== undefined && deviceNames.length > 0 && !deviceNames.includes(device)) {
        console.warn(`[tajushin] プレビュー「${label}」の context.device（${device}）が、mountEditor の devices にありません`);
      }
    }
    return {
      name,
      label,
      ...(width !== undefined ? { width } : {}),
      ...(context !== undefined ? { context } : {}),
      rootClass: rootClassOf(option),
      source: option,
    };
  });
}

/** 中身を描く場所に足す class。bodyClass・rootClass が文字列でなければ例外を投げる（bodyClass は srcdoc を作るときに使う） */
function rootClassOf(source: PreviewSource): string[] {
  const bodyClass = "html" in source ? source.bodyClass : undefined;
  for (const [key, value] of [["bodyClass", bodyClass], ["rootClass", source.rootClass]] as const) {
    if (value !== undefined && typeof value !== "string") throw new Error(`${key} には文字列を渡してください`);
  }
  return classTokens(source.rootClass);
}

/** JSON の値だけを持つ、配列でないオブジェクトか（postMessage で送れて、受け取った側で同じ値になる） */
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && isJson(value);
}

function isJson(value: unknown): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJson);
  if (typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return false;
  return Object.values(value).every((v) => v === undefined || isJson(v));
}

// ───────────── 倍率（CORE_DESIGN.md 10.7） ─────────────

/** プレビューの倍率。"fit" は、枠の幅に収まるまで縮める（等倍より大きくはしない） */
export type PreviewZoom = "fit" | number;

/** 縮小・拡大のボタンで選ぶ倍率（50〜200%） */
export const ZOOM_LEVELS: readonly number[] = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

/** 幅に合わせるときの、いちばん小さい倍率（枠がとても狭いときに、読めないほど縮めない）。縮小のボタンの下限と同じ */
export const MIN_FIT_SCALE = ZOOM_LEVELS[0]!;

/**
 * 倍率（"fit" なら、幅に合わせた倍率）。幅を決めていないプレビューは、幅に合わせると常に等倍（iframe が枠の幅になる）。
 * available は枠の幅（CSS の px）
 */
export function zoomScale(zoom: PreviewZoom, width: number | undefined, available: number): number {
  if (zoom !== "fit") return zoom;
  if (width === undefined || !(available > 0)) return 1;
  return Math.min(1, Math.max(MIN_FIT_SCALE, Math.floor(available) / width));
}

/** 倍率を、表に出す百分率（四捨五入した整数）にする */
export function zoomPercent(scale: number): number {
  return Math.round(scale * 100);
}

/** 縮小（-1）・拡大（1）のボタンで次に選ぶ倍率。今の倍率の次の段（幅に合わせた半端な倍率からも、その次の段）。無ければ null */
export function nextZoomLevel(scale: number, direction: -1 | 1): number | null {
  // 表に出す百分率が同じものは、同じ倍率とみなす（幅に合わせた 0.666… は 67% の段にいる）
  const percent = zoomPercent(scale);
  const levels = direction > 0 ? ZOOM_LEVELS : [...ZOOM_LEVELS].reverse();
  return levels.find((level) => (zoomPercent(level) - percent) * direction > 0) ?? null;
}

/** 倍率が "fit" か正の数でなければ、例外を投げる */
export function checkZoom(zoom: PreviewZoom): void {
  if (zoom !== "fit" && !(typeof zoom === "number" && Number.isFinite(zoom) && zoom > 0)) {
    throw new Error(`zoom は "fit" か正の数にしてください: ${String(zoom)}`);
  }
}
