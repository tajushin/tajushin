import type { Condition, Node, Registry, TypeName } from "tajushin/core";
import { templateBlocks } from "./template-blocks";

/** 保存されたデータが無いときの初期内容（ページの Node） */
export function createSeed(registry: Registry): Node {
  const page = registry.createNode("demo:page");
  page.slots!.main!.push(
    registry.createNode("tajushin:heading", {
      text: 'tajushin で<span style="color: #c2410c">ページを編集</span>する',
      level: "h1",
    }),
    registry.createNode("tajushin:text", {
      text:
        "<p>tajushin のデモページです。<br>右上の「編集」から、このページの内容を変更できます。</p>" +
        "<p>編集画面でテキストを選び、もう一度クリックすると、その場で書き換えたり" +
        '<strong>重要</strong>・<span class="tajushin-italic">斜体</span>・' +
        '<span style="color: #dc2626">文字の色</span>・<span class="tajushin-color-accent">色の役割</span>・' +
        '<span class="tajushin-size-large">大きさ</span>・' +
        '<span style="background-image: linear-gradient(transparent 50%, #fff176 50%)">背景色</span>・' +
        "リンクを付けたりできます。</p>",
    }),
    registry.createNode("tajushin:heading", { text: "見出しとボタンも直接編集できます", level: "h2" }),
    registry.createNode("tajushin:text", {
      text: "<p>見出しは重要・斜体・色・背景色を、ボタンのラベルは装飾の無い文字を、その場で書き換えられます。</p>",
    }),
    registry.createNode("tajushin:button", { label: "詳しく見る", href: "#" }),
    registry.createNode("tajushin:heading", { text: "グリッドで並べられます", level: "h2" }),
    gridOf(registry, [
      registry.createNode("tajushin:text", {
        text: "<p>グリッドは横 4 列・縦 10 行まで。マスごとにブロックを 1 つ置けます。</p>",
      }),
      registry.createNode("tajushin:text", {
        text: "<p>列の幅は等幅か、列ごとに 1fr・% で指定できます。横と縦の間隔も別々に変えられます。</p>",
      }),
    ]),
    registry.createNode("tajushin:heading", { text: "リストの項目もその場で編集できます", level: "h2" }),
    registry.createNode("tajushin:list", {
      items:
        "<li>Enter で項目を足す</li><li>項目の先頭で Backspace を押すと、前の項目とつながる</li>" +
        "<li>Alt+↑・Alt+↓ で項目を並べ替える</li>" +
        "<li>種類を「説明」にすると、“用語＋説明” の説明リストも作成できます</li>",
    }),
    registry.createNode("tajushin:list", {
      marker: "dl",
      items: "",
      layout: "side",
      entries:
        "<div><dt>箇条書き・番号付き</dt><dd>項目を並べる。Enter で項目を足す</dd></div>" +
        "<div><dt>説明</dt><dd>用語と説明の組を並べる</dd><dd>説明は 1 つの用語にいくつでも付けられる</dd></div>",
    }),
    registry.createNode("tajushin:divider"),
    frameOf(registry, "tajushin:frame", "枠線", [
      registry.createNode("tajushin:text", {
        text: "<p>枠線の中にはブロックをいくつでも置けます。区切り線と枠線は、線の種類・太さ・色と余白を指定できます。</p>",
      }),
    ]),
    registry.createNode("demo:accent-heading", { text: "見出しも装飾できます", eyebrow: "CUSTOM BLOCK", level: "h2" }),
    frameOf(registry, "demo:callout", "お知らせ枠", [
      registry.createNode("tajushin:text", {
        text: "<p>基本ブロックの枠線を元に、サイトが作ったブロックです。種類（お知らせ・注意）の設定を足し、背景色と見出しの前の印を付けています。</p>",
      }),
    ]),
    registry.createNode("tajushin:heading", { text: "ディスクロージャーで開け閉めできます", level: "h2" }),
    disclosureOf(
      registry,
      "ディスクロージャーとは？",
      registry.createNode("tajushin:text", {
        text: "<p>見出しのボタンで中身を開け閉めするブロックです。中身にはブロックを 1 つ置けます（グリッドを置けば複数並べられます）。</p>",
      }),
    ),
    disclosureOf(
      registry,
      "公開ページでの初めの状態は？",
      registry.createNode("tajushin:text", {
        text: "<p>閉じているか開いているかを選べます。編集画面では、中身を編集できるよう常に開いて表示します。</p>",
      }),
    ),
    registry.createNode("tajushin:heading", { text: "端末や期間で出し分けられます", level: "h2" }),
    // 表示条件（Node の when）。公開ページでは条件を満たすものだけを描き、編集画面では両方を描く
    withConditions(
      registry.createNode("tajushin:text", {
        text: "<p><strong>PC</strong> の幅で見ています。このテキストには、端末が PC のときだけ表示する条件が付いています。</p>",
      }),
      [{ kind: "core:device", in: ["pc"] }],
    ),
    withConditions(
      registry.createNode("tajushin:text", {
        text: "<p><strong>スマートフォン</strong>の幅（600px 以下）で見ています。このテキストは、端末がスマートフォンのときだけ表示します。</p>",
      }),
      [{ kind: "core:device", in: ["sp"] }],
    ),
    registry.createNode("tajushin:text", {
      text: "<p>編集画面では、条件にかかわらずどちらも表示し、右上に「表示条件」の印を付けます。選ぶと、インスペクタの「表示条件」で端末と期間を変えられます。</p>",
    }),
  );
  addTemplateBlocks(registry, page);
  return page;
}

/** node に表示条件を付けて返す */
function withConditions(node: Node, when: Condition[]): Node {
  return { ...node, when };
}

/** 2 列 1 行のグリッドを作り、マスに左から blocks を入れる */
function gridOf(registry: Registry, blocks: Node[]): Node {
  const grid = registry.createNode("tajushin:grid", { columns: 2, rows: 1 });
  grid.slots!.cells!.forEach((cell, i) => {
    const block = blocks[i];
    if (block) cell.slots!.content = [block];
  });
  return grid;
}

/** 中身が blocks の枠線（か、その派生）を作る */
function frameOf(registry: Registry, type: TypeName, title: string, blocks: Node[]): Node {
  const frame = registry.createNode(type, { title });
  frame.slots!.content = blocks;
  return frame;
}

/** 見出しが title で、中身が content のディスクロージャーを作る */
function disclosureOf(registry: Registry, title: string, content: Node): Node {
  const disclosure = registry.createNode("tajushin:disclosure", { title });
  disclosure.slots!.content = [content];
  return disclosure;
}

// #region addTemplateBlocks
/** テンプレート固有ブロックを置く位置（本文の何番目の後ろか）。本文の途中に置く */
const TEMPLATE_BLOCKS_AT = 2;

/**
 * ページのどこにも無いテンプレート固有ブロックを、本文の途中に足す。足したら true。
 * 本文の外（箱の中など）へ移したものもあるとみなす（利用者は消せないので、二重に足すと消せないものが増える）。
 * テンプレート固有ブロックは利用者が追加できないので、ページを作るとき（と、この仕組みより前に保存したデータを
 * 読むとき）にサイトが置く。Session を通さずに足すので、Editor を開く前に呼ぶ
 */
export function addTemplateBlocks(registry: Registry, page: Node): boolean {
  const main = (page.slots ??= {}).main ??= [];
  const missing = templateBlocks.filter((def) => !contains(page, def.type));
  main.splice(Math.min(TEMPLATE_BLOCKS_AT, main.length), 0, ...missing.map((def) => registry.createNode(def.type)));
  return missing.length > 0;
}

/** 木のどこかに type の Node があるか */
function contains(node: Node, type: TypeName): boolean {
  return node.type === type || Object.values(node.slots ?? {}).some((children) => children.some((c) => contains(c, type)));
}
// #endregion addTemplateBlocks
