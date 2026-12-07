import { enableBlocks } from "tajushin/blocks/client";
import { isFixedTemplateBlock, type Node, type Registry, type RootSnapshot } from "tajushin/core";
import type { EditorPlacement, MountEditorPreviews } from "tajushin/editor";
import { renderPublished } from "tajushin/renderer";
import { createLocalStorageAdapter, loadOrCreate } from "tajushin/storage";
import { basicBlockSet } from "tajushin/blocks";
import { registry, siteBlockSet } from "./definitions";
import { createMediaDriver, startMediaServer } from "./media";
import { DEMO_STORAGE_PREFIX, resetDemo } from "./reset";
import { renderer as initialRenderer } from "./renderer";
import { addTemplateBlocks, createBlocksSeed, createHomeSeed, createLayoutsSeed } from "./seed";
import { TEMPLATES, campaignHue } from "./template-blocks";
import { startTour } from "./tour";

// サイトの CSS は index.html の <link> で読む。HTML で渡すテンプレートにも足すので URL を求めておく
// （バンドラを使わない npm run build のデモでも同じコードで動くように、Vite の ?url を使わない）
const siteCssUrl = new URL("./site.css", import.meta.url).href;
/**
 * デモのサイトの一番上（このファイル site/main.ts の 1 つ上）。デモはサイトの一番上に置くとは限らない
 * （GitHub Pages では /tajushin/ の下）ので、テンプレートのページ・画像・Service Worker の URL は "/" からではなく、ここから求める
 */
const siteRoot = new URL("../", import.meta.url);
/** URL で渡すテンプレートのページ */
const noticeTemplateUrl = new URL("templates/notice.html", siteRoot).href;

// 既存サイトのページに tajushin を後付けする部分。サイトのどのページ（index.html・blocks.html・layouts.html）も読み込む。
// 同じページが 2 通りに動く:
//   通常       … 保存された内容を公開モードで描き、「編集」の各ボタンで Editor を開く
//   ?tajushin=preview … Editor のプレビュー iframe として、Preview Agent を起動する
// Editor の置き方は 2 通り。ボタンの data-placement で選ぶ（省いたら全画面）:
//   ページの中（"inline"） … 上メニューの下に置き、ページの内容と入れ替える。上メニューは使えるまま
//   全画面（"dialog"）     … 画面全体を覆う

/**
 * ページごとの、内容を保存する単位（Root）。名前は描く場所（#content）の data-root に書く。
 * seed は保存が無いときの初期内容。templateBlocks は、テンプレートで開けるページか。
 * テンプレートで開くボタンはテンプレートのページにだけあるので、テンプレート固有ブロックもそのページにだけ置く
 */
const PAGES: Record<string, { seed: (registry: Registry) => Node; templateBlocks: boolean }> = {
  home: { seed: createHomeSeed, templateBlocks: false },
  blocks: { seed: createBlocksSeed, templateBlocks: false },
  layouts: { seed: createLayoutsSeed, templateBlocks: true },
};

const storage = createLocalStorageAdapter({ prefix: DEMO_STORAGE_PREFIX });
const content = document.querySelector<HTMLElement>("#content")!;
const ROOT_ID = content.dataset.root ?? "";
// 関数の中からも使うので、if で絞るのではなく式で undefined を外す（関数宣言の中には if の絞り込みが届かない）
const PAGE = PAGES[ROOT_ID] ?? throwError(`#content の data-root（${ROOT_ID}）が、PAGES に無い`);
const isPreview = new URLSearchParams(location.search).get("tajushin") === "preview";
let renderer = initialRenderer;

// #region previewSource
type PreviewMode = "page" | "url" | "static" | "dynamic";

/**
 * 「編集」の各ボタンで、プレビューに何を読み込むか（mountEditor の preview か previews）と、そのテンプレートの名前
 * （mountEditor の template。そのテンプレートのテンプレート固有ブロックだけを表示する）
 */
async function previewSource(mode: PreviewMode): Promise<MountEditorPreviews & { template?: string; templateLabel?: string }> {
  switch (mode) {
    case "page": {
      // このページそのもの。サイト全体の中で、tajushin が描く場所（#content）だけを差し替える。テンプレートは使わない。
      // PC と SP（幅 375px。サイトの CSS は 600px 以下を SP の見た目にする）のプレビューを、ツールバーで切り替える。
      // context の device は、描き方に RenderContext.context で渡る（表示条件の端末と同じ名前）
      const url = `${location.pathname}?tajushin=preview`;
      return {
        previews: [
          { name: "pc", label: "PC", url, context: { device: "pc" } },
          { name: "sp", label: "SP", url, width: 375, context: { device: "sp" } },
        ],
      };
    }
    case "url":
      // テンプレートのページ。サイトの CSS と Preview Agent の入口はページ自身が読み込む
      // このテンプレートは、利用者が追加できるブロック（お知らせの帯）も提供する。パレットでは templateLabel の見出しの下に出る
      return { preview: { url: noticeTemplateUrl }, template: TEMPLATES.notice, templateLabel: "お知らせのテンプレート" };
    case "static":
    case "dynamic": {
      // HTML で渡すテンプレートには、サイトの CSS と Preview Agent の入口を Editor に足してもらう
      const { PREVIEW_SCRIPT_URL } = await import("./preview-entry");
      const add = { stylesheets: [siteCssUrl], scripts: [PREVIEW_SCRIPT_URL] };
      if (mode === "static") {
        const html = document.querySelector<HTMLTemplateElement>("#tajushin-template")!.innerHTML;
        return { preview: { html, ...add }, template: TEMPLATES.lp };
      }
      return { preview: { html: buildCampaignTemplate, ...add }, template: TEMPLATES.campaign };
    }
  }
}
// #endregion previewSource

// #region buildCampaignTemplate
/** 動的に作るテンプレート。開くたびに呼ばれる（実際には API から取る・条件で作り分けるなど） */
async function buildCampaignTemplate(): Promise<string> {
  const now = new Date();
  const hue = campaignHue(now); // 月ごとに色を変える（商品カードと同じ色）
  const date = now.toLocaleString("ja-JP", { dateStyle: "long", timeStyle: "short" });
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <title>キャンペーン — デモサイト</title>
    <style>
      .campaign { padding: 16px 24px; background: hsl(${hue} 70% 92%); border-bottom: 4px solid hsl(${hue} 60% 45%); }
      .campaign strong { color: hsl(${hue} 60% 30%); }
      .campaign small { display: block; color: var(--site-muted); }
    </style>
  </head>
  <body>
    <div class="campaign">
      <strong>${now.getMonth() + 1}月のキャンペーン</strong>
      <small>キャンペーンのテンプレート（動的）: ${date} に JavaScript で作った HTML</small>
    </div>
    <main class="content" data-tajushin-root></main>
  </body>
</html>`;
}
// #endregion buildCampaignTemplate

function throwError(message: string): never {
  throw new Error(message);
}

/** node の木に、テンプレート固有ブロックがあるか */
function hasFixedTemplateBlock(node: Node): boolean {
  const def = registry.get(node.type);
  if (def && isFixedTemplateBlock(def)) return true;
  return Object.values(node.slots ?? {}).some((children) => children.some(hasFixedTemplateBlock));
}

async function loadRoot(): Promise<RootSnapshot> {
  let snapshot = await loadOrCreate(storage, ROOT_ID, () => PAGE.seed(registry));
  // 前の版のデモ（1 ページに全部入り）がトップに保存した内容は、今の初期内容に作り直す。テンプレートを使わないページに
  // テンプレート固有ブロックがあるのは、その内容だけ（利用者は足せず、今のデモはテンプレートのページにだけ置く）
  if (!PAGE.templateBlocks && hasFixedTemplateBlock(snapshot.node)) {
    await storage.remove(ROOT_ID);
    snapshot = await loadOrCreate(storage, ROOT_ID, () => PAGE.seed(registry));
  }
  // テンプレート固有ブロックより前に保存したデータには、それを足して保存し直す。
  // ほかのタブが先に保存していたら、その版に足し直す
  while (PAGE.templateBlocks && addTemplateBlocks(registry, snapshot.node)) {
    const result = await storage.save(snapshot, snapshot.revision);
    if (result.ok) return { ...snapshot, revision: result.revision };
    snapshot = result.conflict;
  }
  return snapshot;
}

// #region conditions
/**
 * 端末の見分け方はサイトが決める。このサイトは、基本ブロックセットの CSS と同じ 600px を境にする。
 * 名前（"pc"・"sp"）は、編集画面の表示条件で選ぶ端末（mountEditor の devices。既定は pc・sp）と揃える
 */
const spQuery = matchMedia("(max-width: 600px)");

/** 描き始めた回数。描き終えたときに、後から描き始めたものがあれば入れない（幅を往復したときなどに、古い端末の結果で上書きしない） */
let renderCount = 0;

async function renderPage(): Promise<void> {
  const count = ++renderCount;
  const root = await loadRoot();
  // テンプレートを使わないので、テンプレート固有ブロックは描かない。
  // ブラウザで描くので、表示条件は今の端末と日時で評価し、満たさないブロックは描かない
  const context = { device: spQuery.matches ? "sp" : "pc", now: new Date().toISOString() };
  const html = await renderPublished(root, { registry, renderer, context });
  if (count === renderCount) content.innerHTML = html;
}
// #endregion conditions

let editorOpen = false;

/**
 * 編集のボタンと「初期の内容に戻す」。Editor を開いている間は押せなくする（ページの中に置いた Editor では、上メニューが使えるまま。
 * 開いている内容を消したり、2 つ目を開こうとしたりしない）。HTML で初めから押せないもの（テンプレートのページの編集のボタン）は含めない
 */
const demoButtons = [...document.querySelectorAll<HTMLButtonElement>("button[data-preview], #reset-demo")].filter(
  (button) => !button.disabled,
);

/** Editor を開いている間の、ページの状態。ページの中に置くときは、上メニューの下を Editor で埋める（site.css） */
function setEditing(placement: EditorPlacement | null): void {
  for (const button of demoButtons) button.disabled = placement !== null;
  if (placement === "inline") document.body.dataset.editing = placement;
  else delete document.body.dataset.editing;
}

async function openEditor(mode: PreviewMode, placement: EditorPlacement): Promise<void> {
  if (editorOpen) return;
  editorOpen = true;
  try {
    const [{ mountEditor }, source] = await Promise.all([
      import("tajushin/editor"),
      previewSource(mode),
    ]);
    const opening = mountEditor({
      container: document.querySelector<HTMLElement>("#tajushin-editor")!,
      placement,
      registry,
      storage,
      rootId: ROOT_ID,
      // プレビュー（preview か previews）と、テンプレートの名前（template・templateLabel）
      ...source,
      // パレットは、サイトのブロック → テンプレートが提供するブロック（見出しはテンプレートの名前）→ 基本ブロックセットの順
      blockSets: [siteBlockSet, basicBlockSet],
      // 画像は保存するときに IndexedDB に入れ、サイトの media/ の下で公開する。公開パスは指定でき、
      // 空欄なら中身の SHA-256 から自動で決まる（"auto" は自動だけ、"manual" は指定だけ）
      assets: createMediaDriver("either", siteRoot),
      // 閉じたら、押したボタンにフォーカスが戻る（ここで押せるようにしておく）
      onClose: ({ saved }) => {
        editorOpen = false;
        setEditing(null);
        if (saved) void renderPage();
      },
    });
    // ボタンを押せなくするのは、Editor が開く前のフォーカス（押したボタン）を覚えてから（mountEditor を呼んだ直後）。
    // 先に押せなくすると、読み込みを待つ間にフォーカスがボタンから外れ、閉じたときに戻せない
    setEditing(placement);
    await opening;
  } catch (err) {
    editorOpen = false;
    setEditing(null);
    console.error(err);
    // 知らせは tajushin のダイアログで出す（window.alert() の代わり）。Editor を読み込めなかったときは alert に戻る
    const message = err instanceof Error ? err.message : String(err);
    try {
      const { alertDialog } = await import("tajushin/editor");
      await alertDialog({ title: "編集画面を開けませんでした", message, error: true });
    } catch {
      alert(`編集画面を開けませんでした: ${message}`);
    }
  }
}

if (isPreview) {
  // プレビューでは押しても動かない、デモの操作（data-demo-control。右上のリンクとボタン・テンプレートごとのボタン）だけを消す。上メニューは残す
  for (const control of document.querySelectorAll("[data-demo-control]")) control.remove();
  const { startPreview } = await import("./preview");
  await startPreview(content);
} else {
  try {
    await startMediaServer(siteRoot); // 画像を返す Service Worker。任せてから描かないと、最初の表示で画像が出ない
  } catch (err) {
    console.warn("画像を返す Service Worker を起動できませんでした", err);
  }
  await renderPage();
  enableBlocks(content); // 基本ブロックの動き（ディスクロージャーの開閉）。描き直しても効く
  // 端末の境目をまたいだら、表示条件を評価し直して描き直す
  spQuery.addEventListener("change", () => void renderPage());
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-preview]")) {
    const placement = (button.dataset.placement ?? "dialog") as EditorPlacement;
    button.addEventListener("click", () => void openEditor(button.dataset.preview as PreviewMode, placement));
  }
  document.querySelector("#reset-demo")!.addEventListener("click", async () => {
    if (await resetDemo()) await renderPage();
  });
  // URL に ?tour があれば、「ページの中で編集」のボタンを吹き出しで示す（テンプレートのページでは押せないので出さない）
  const tourTarget = document.querySelector<HTMLButtonElement>('button[data-preview="page"][data-placement="inline"]');
  if (tourTarget) startTour(tourTarget);
  if (import.meta.hot) {
    import.meta.hot.accept("./renderer", (mod) => {
      if (!mod) return;
      renderer = mod.renderer;
      void renderPage();
    });
  }
}
