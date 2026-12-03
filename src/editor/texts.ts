// 保存まわりの文言と、保存の使い方（CORE_DESIGN.md 13.2）。
// 使い方（saveMode）が既定の文言を選び、mountEditor の texts が 1 つずつ上書きする

/**
 * 「保存」が何をするか。"save" は保存先に保存する。"apply" は本文を呼び出し元に返すだけで（反映）、保存は呼び出し元が後で行う
 * （Storage は呼び出し元のメモリなど）
 */
export type SaveMode = "save" | "apply";

/** 編集画面の、保存まわりの文言 */
export interface EditorTexts {
  /** 保存のボタン */
  save: string;
  /** まだ保存していない変更があるときの、ツールバーの印 */
  dirty: string;
  /** 保存できたときの知らせ */
  saved: string;
  /** 保存できなかったとき（Storage の save が reject した）の知らせ。reason は例外のメッセージ */
  saveFailed: (reason: string) => string;
  /** 画像を置けなかったとき（AssetDriver の put が reject した）の知らせ */
  assetsFailed: (reason: string) => string;
  /** 版がぶつかったとき（Storage の save が { ok: false } を返した）の知らせ */
  conflict: string;
  /** 保存している途中で閉じようとしたときの知らせ */
  busy: string;
  /** 保存していない変更があるまま閉じるときの、確認の見出し */
  closeTitle: string;
  /** その確認の本文 */
  closeMessage: string;
  /** 確認のボタン: 保存して閉じる */
  saveAndClose: string;
  /** 確認のボタン: 破棄して閉じる */
  discardAndClose: string;
  /** 確認のボタン: 編集を続ける（Esc と同じ） */
  keepEditing: string;
}

const SAVE_TEXTS: EditorTexts = Object.freeze({
  save: "保存",
  dirty: "未保存の変更があります",
  saved: "保存しました",
  saveFailed: (reason: string) => `保存できませんでした: ${reason}`,
  assetsFailed: (reason: string) => `画像を保存できませんでした: ${reason}`,
  conflict: "ほかの場所で更新されたため保存できませんでした。閉じて開き直してください。",
  busy: "保存が終わってから閉じてください",
  closeTitle: "保存していない変更があります",
  closeMessage: "保存せずに閉じると、変更は失われます。",
  saveAndClose: "保存して閉じる",
  discardAndClose: "破棄して閉じる",
  keepEditing: "編集を続ける",
});

const APPLY_TEXTS: EditorTexts = Object.freeze({
  ...SAVE_TEXTS,
  save: "反映",
  dirty: "反映していない変更があります",
  saved: "反映しました（まだ保存していません）",
  saveFailed: (reason: string) => `反映できませんでした: ${reason}`,
  // 呼び出し元のメモリの Storage では、ほかの場所での更新は起きない（ぶつかるかは、呼び出し元の保存で分かる）
  conflict: "反映できませんでした。閉じて開き直してください。",
  busy: "反映が終わってから閉じてください",
  closeTitle: "反映していない変更があります",
  closeMessage: "反映せずに閉じると、変更は失われます。",
  saveAndClose: "反映して閉じる",
});

/** 保存の使い方ごとの、既定の文言。サイトはこれを元に texts を作れる（{ ...EDITOR_TEXTS.apply, save: "本文を反映" }） */
export const EDITOR_TEXTS: Readonly<Record<SaveMode, EditorTexts>> = Object.freeze({ save: SAVE_TEXTS, apply: APPLY_TEXTS });

/**
 * 使い方の既定の文言に、texts を上書きしたもの。使い方が "save"・"apply" でなければ、文言が空でない文字列（理由を差し込むものは関数）
 * でなければ例外を投げる。知らないキーはコンソールに知らせる（書き違いに気付けるように）
 */
export function editorTexts(saveMode: SaveMode | undefined, texts: Partial<EditorTexts> | undefined): EditorTexts {
  const mode = saveMode ?? "save";
  if (mode !== "save" && mode !== "apply") throw new Error(`saveMode は "save" か "apply" にしてください: ${String(mode)}`);
  const base = EDITOR_TEXTS[mode];
  if (texts === undefined) return base;
  if (typeof texts !== "object" || texts === null) throw new Error("texts には、文言のオブジェクトを渡してください");
  const result: EditorTexts = { ...base };
  for (const [key, value] of Object.entries(texts)) {
    // in ではなく自分のキーで見る（toString など、Object のプロパティの名前をすり抜けさせない）
    if (!Object.hasOwn(base, key)) {
      console.warn(`[tajushin] texts の ${key} は、知らない文言です（無視します）`);
      continue;
    }
    if (value === undefined) continue;
    // 理由を差し込む文言（既定が関数のもの）は関数、ほかは文字列
    if (typeof base[key as keyof EditorTexts] === "function") {
      if (typeof value !== "function") throw new Error(`texts の ${key} には、理由（文字列）を受けて文言を返す関数を渡してください`);
    } else if (typeof value !== "string" || value === "") {
      throw new Error(`texts の ${key} には、空でない文字列を渡してください`);
    }
    (result as unknown as Record<string, unknown>)[key] = value;
  }
  return result;
}
