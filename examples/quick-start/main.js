// main.js
import { basicBlockSet, basicBlocks, commonMarginProps } from "tajushin/blocks";
import { basicBlockComponents, commonMarginStyle } from "tajushin/blocks/html";
import { enableBlocks } from "tajushin/blocks/client";
import { Registry, defineType } from "tajushin/core";
import { createHtmlRenderer, html, renderPublished } from "tajushin/renderer";
import { createLocalStorageAdapter, loadOrCreate } from "tajushin/storage";

// ───── 1. Definition（型の定義。持てる設定・中に置けるもの・編集画面での名前） ─────

const page = defineType({
  // 型の名前。保存した内容に書き込まれる。基本ブロックセットの型（"tajushin:heading" など）と重ならないよう、
  // 頭にサイトの名前を付ける(この例ではmysite)
  type: "mysite:page",
  version: 1, // 型の版。後で props の形を変えたときに、古い内容を直すのに使う
  groups: [], // ほかのブロックの中には置かない（ページはいちばん外側）
  props: commonMarginProps(), // 持てる設定。ここでは、全ブロック共通の余白（ブロックが既定で使う値）
  // 中に置けるもの。main に、基本ブロック（"block" の仲間）をいくつでも並べられる
  slots: { main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" } },
  editor: { label: "ページ" }, // 編集画面での名前
});

// 使う型をすべて登録する。保存した内容に出てくる型は、ここから引く
const registry = new Registry([page, ...basicBlocks]);

// ───── 2. Renderer（保存した内容（JSON）を HTML にする描き方） ─────

const renderer = createHtmlRenderer({
  [page.type]: ({ props, slots }) =>
    html`<div class="tajushin-slot" style="${commonMarginStyle(props, page)}">${slots.main ?? ""}</div>`,
  ...basicBlockComponents,
});

// ───── 3. 公開ページ・編集画面・プレビュー ─────

const storage = createLocalStorageAdapter({ prefix: "mysite:" });
const content = document.querySelector("#content");

/** 初めて開いたときのページ。保存した内容が無ければ、これを保存する（編集画面は、保存してある内容を開く） */
function createFirstPage() {
  const node = registry.createNode(page.type);
  node.slots.main.push(
    registry.createNode("tajushin:heading", { text: "ようこそ", level: "h1" }),
    registry.createNode("tajushin:text", { text: "<p>「編集」を押すと、このページを編集できます。</p>" }),
  );
  return node;
}

if (new URLSearchParams(location.search).get("tajushin") === "preview") {
  // 編集画面のプレビュー iframe として開かれた。中身は編集画面から受け取って描く
  const [{ startPreviewAgent }, { createRichTextEditors }] = await Promise.all([import("tajushin/preview"), import("tajushin/richtext")]);
  startPreviewAgent({ container: content, renderer, editors: createRichTextEditors() });
} else {
  // 公開ページ。保存した内容を描き、ディスクロージャーの開閉などの動きを付ける
  const render = async () => {
    const root = await loadOrCreate(storage, "home", createFirstPage);
    // 表示条件（端末・期間）は、今の端末と日時で評価する。幅 600px 以下をスマートフォン（sp）とみなす
    const context = { device: matchMedia("(max-width: 600px)").matches ? "sp" : "pc", now: new Date().toISOString() };
    content.innerHTML = await renderPublished(root, { registry, renderer, context });
  };
  await render();
  enableBlocks(content);

  document.querySelector("#edit").addEventListener("click", async () => {
    try {
      const { mountEditor } = await import("tajushin/editor");
      await mountEditor({
        container: document.querySelector("#editor"),
        registry,
        storage,
        rootId: "home",
        preview: { url: "?tajushin=preview" }, // このページに ?tajushin=preview を付けたもの
        blockSets: [basicBlockSet], // パレットに「基本ブロックセット」の見出しを付ける
        onClose: ({ saved }) => {
          if (saved) void render();
        },
      });
    } catch (err) {
      // 開けなかった理由を出す（HTTPS か localhost ではないページでは、mountEditor が開かずに例外を投げる）
      alert(`編集画面を開けませんでした: ${err instanceof Error ? err.message : err}`);
    }
  });
}
