import type { RootSnapshot } from "tajushin/core";
import { basicBlockSet } from "tajushin/blocks";
import { alertDialog, mountPreview, type EditorHandle, type PreviewOption } from "tajushin/editor";
import { createLocalStorageAdapter, createMemoryStorageAdapter, loadOrCreate } from "tajushin/storage";
import { registry, siteBlockSet } from "./definitions";
import { createMediaDriver, startMediaServer } from "./media";
import { DEMO_STORAGE_PREFIX } from "./reset";
import { createHomeSeed } from "./seed";

// 管理画面の例（admin.html。CORE_DESIGN.md 13.3）。ページの設定の欄と一緒に、本文をこの画面の枠の中で編集する。
// 枠には本文を見るだけのプレビューを出し（mountPreview）、「本文を編集」で同じ枠に Editor を開く（edit()）。
// 本文は、サイトのホーム（index.html の data-root="home"）と同じ Root。
// 本文とページの設定は、この画面の「保存する」でまとめて保存する（13.3.4）:
//   編集画面の「反映」… 本文をこの画面のメモリ（body）に返すだけ（saveMode: "apply" と createMemoryStorageAdapter）
//   この画面の「保存する」… 編集画面を開いていれば先に反映させ（editor.save()）、本文とページの設定をサイトの保存先へ送る

/** デモのサイトの一番上（このファイル site/admin.ts の 1 つ上）。main.ts と同じく、ここからプレビュー・画像の URL を求める */
const siteRoot = new URL("../", import.meta.url);
/** サイトの保存先（サイトのホームが読むもの）。この画面の「保存する」で送る先 */
const siteStorage = createLocalStorageAdapter({ prefix: DEMO_STORAGE_PREFIX });
const ROOT_ID = "home";
/** ページの設定の保存先（デモの「初期の内容に戻す」で一緒に消えるよう、同じ頭のキーにする） */
const SETTINGS_KEY = `${DEMO_STORAGE_PREFIX}admin-settings:${ROOT_ID}`;
/** 本文のプレビュー。サイトのホームを、PC と SP（幅 375px）で読み込む（main.ts の「このページを編集」と同じ） */
const previewUrl = new URL("./?tajushin=preview", siteRoot).href;
const previews: PreviewOption[] = [
  { name: "pc", label: "PC", url: previewUrl, context: { device: "pc" } },
  { name: "sp", label: "SP", url: previewUrl, width: 375, context: { device: "sp" } },
];

const form = document.querySelector<HTMLFormElement>("#page-form")!;
const frame = document.querySelector<HTMLElement>("#body-frame")!;
const previewSwitch = document.querySelector<HTMLElement>("#body-preview-switch")!;
const editButton = document.querySelector<HTMLButtonElement>("#edit-body")!;
const saveButton = document.querySelector<HTMLButtonElement>("#save-page")!;
const status = document.querySelector<HTMLElement>("#save-status")!;

/** 本文（編集画面で反映したもの）。「保存する」でサイトの保存先へ送る */
let body: RootSnapshot;
/** サイトの保存先での本文の版（保存するときに渡す）。編集画面のメモリの Storage の版とは別のもの */
let siteRevision: number;
/** 開いている編集画面。閉じたら null */
let editor: EditorHandle | null = null;

/** 編集画面の保存先。この画面のメモリに置き、反映したら body に受け取る */
let editorStorage: ReturnType<typeof createMemoryStorageAdapter>;

/** 本文を編集する間は、この画面のプレビューの切り替えを止める（隠れている見るだけのプレビューにしか効かない） */
function setEditing(editing: boolean): void {
  editButton.disabled = editing;
  for (const button of previewSwitch.querySelectorAll("button")) button.disabled = editing;
}

async function openEditor(): Promise<void> {
  setEditing(true);
  try {
    // 見せているプレビュー（PC・SP）と倍率は、Editor に引き継がれる。閉じたら、反映した本文を見るだけのプレビューに描き直す
    editor = await preview.edit({
      storage: editorStorage,
      rootId: ROOT_ID,
      saveMode: "apply",
      blockSets: [siteBlockSet, basicBlockSet],
      assets: createMediaDriver("either", siteRoot),
      onClose: () => {
        editor = null;
        setEditing(false);
      },
    });
  } catch (err) {
    setEditing(false);
    console.error(err);
    const message = err instanceof Error ? err.message : String(err);
    await alertDialog({ title: "編集画面を開けませんでした", message, error: true });
  }
}

/** 本文とページの設定を、サイトの保存先へ送る */
async function savePage(): Promise<void> {
  saveButton.disabled = true;
  status.textContent = "";
  try {
    // 編集画面を開いていれば、反映していない本文を先に反映させる。できなければ送らない（理由は編集画面のツールバーに出ている）
    if (editor && !(await editor.save())) return;
    const result = await siteStorage.save(body, siteRevision);
    if (!result.ok) {
      status.textContent = "ほかの場所で更新されたため、保存できませんでした";
      return;
    }
    siteRevision = result.revision;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(Object.fromEntries(new FormData(form))));
    status.textContent = "保存しました";
  } catch (err) {
    console.error(err);
    status.textContent = `保存できませんでした: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    saveButton.disabled = false;
  }
}

/** 保存したページの設定を欄に入れる（無ければ HTML の初めの値のまま） */
function loadSettings(): void {
  const saved = localStorage.getItem(SETTINGS_KEY);
  if (!saved) return;
  for (const [name, value] of Object.entries(JSON.parse(saved) as Record<string, string>)) {
    const field = form.elements.namedItem(name);
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.value = value;
  }
}

try {
  await startMediaServer(siteRoot); // 画像を返す Service Worker（プレビューに画像を出す）
} catch (err) {
  console.warn("画像を返す Service Worker を起動できませんでした", err);
}
// サイトのホームを開く前でも編集できるよう、保存が無ければ初期の内容で作っておく
body = await loadOrCreate(siteStorage, ROOT_ID, () => createHomeSeed(registry));
siteRevision = body.revision;
editorStorage = createMemoryStorageAdapter({
  initial: body,
  onSave: (snapshot) => {
    body = snapshot;
    status.textContent = "保存していない変更があります";
  },
});
/** 本文を見るだけのプレビュー（枠に出す）。「本文を編集」で、同じ枠に Editor を開く。画像を返す Service Worker を起動してから置く */
const preview = mountPreview({ container: frame, registry, previews });
preview.show(body);
for (const button of previewSwitch.querySelectorAll<HTMLButtonElement>("button")) {
  button.addEventListener("click", () => {
    preview.select(button.dataset.preview!);
    for (const other of previewSwitch.querySelectorAll("button")) other.setAttribute("aria-pressed", String(other === button));
  });
}
loadSettings();
form.addEventListener("input", () => {
  status.textContent = "保存していない変更があります";
});
form.addEventListener("submit", (e) => {
  e.preventDefault();
  void savePage();
});
editButton.addEventListener("click", () => void openEditor());
editButton.disabled = false;
saveButton.disabled = false;
