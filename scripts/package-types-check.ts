import { Registry, defineType, resolve } from "tajushin/core";
import { HTML_BLOCK_FORMAT, createHtmlRenderer, renderPublished } from "tajushin/renderer";
import { basicBlocks } from "tajushin/blocks";
import { basicBlockComponents } from "tajushin/blocks/html";
import { createLocalStorageAdapter } from "tajushin/storage";
import { applyConditions } from "tajushin/client";
import { enableBlocks } from "tajushin/blocks/client";
import { mountEditor } from "tajushin/editor";
import { startPreviewAgent } from "tajushin/preview";
import { createRichTextEditor, createRichTextEditors } from "tajushin/richtext";

// 配布物の型の検査（npm run build:lib の最後に、scripts/build-lib.ts が使う）。
// dist/tajushin/ だけを node_modules/tajushin に置いた、リポジトリの外のプロジェクトで型検査する。
// import する名前ごとに、型が付いているか（any になっていないか）を @ts-expect-error で確かめる。
// リポジトリの型検査（npm run typecheck）では、同じことを src/ に対して確かめる。実行はしない

export async function check(container: HTMLElement): Promise<void> {
  const page = defineType({
    type: "site:page",
    version: 1,
    groups: [],
    props: {},
    slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
    editor: { label: "ページ" },
  });
  const registry = new Registry([page, ...basicBlocks]);
  const renderer = createHtmlRenderer({ ...basicBlockComponents, [page.type]: ({ slots }) => String(slots.main ?? "") });
  const storage = createLocalStorageAdapter({ prefix: "site:" });
  const root = registry.createNode(page.type);
  const tree = resolve(root, { registry, context: { device: "sp", now: new Date().toISOString() } });
  const html: string = await renderer.renderToString(tree, { mode: "publish" });
  container.innerHTML = html + (await renderPublished({ format: "tajushin/1", id: "home", kind: "page", revision: 0, node: root }, { registry, renderer }));
  applyConditions(container, { context: { device: "sp" } });
  enableBlocks(container);
  await mountEditor({ container, registry, storage, rootId: "home", preview: { url: "/?tajushin=preview" } });
  startPreviewAgent({ container, renderer, editors: [...createRichTextEditors(), createRichTextEditor(HTML_BLOCK_FORMAT)] });

  // 型が付いていれば（any でなければ）、どれも型のエラーになる
  // @ts-expect-error tajushin/core
  new Registry(1);
  // @ts-expect-error tajushin/renderer
  createHtmlRenderer(1);
  // @ts-expect-error tajushin/blocks
  const blocks: number = basicBlocks;
  // @ts-expect-error tajushin/blocks/html
  const components: number = basicBlockComponents;
  // @ts-expect-error tajushin/storage
  createLocalStorageAdapter(1);
  // @ts-expect-error tajushin/client
  applyConditions(1);
  // @ts-expect-error tajushin/blocks/client
  enableBlocks(1);
  // @ts-expect-error tajushin/editor
  await mountEditor(1);
  // @ts-expect-error tajushin/preview
  startPreviewAgent(1);
  // @ts-expect-error tajushin/richtext
  createRichTextEditors(1);
  void [blocks, components];
}
