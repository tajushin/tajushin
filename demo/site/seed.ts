import type { Condition, Json, Node, Registry, TypeName } from "tajushin/core";
import { templateBlocks } from "./template-blocks";

// 保存されたデータが無いときの初期内容（ページの Node）。ページごとに 1 つ:
//   トップ（index.html）            … サイトのカスタムブロックを主にした、サイトらしいページ
//   基本ブロック（blocks.html）      … tajushin の基本ブロックセットをひととおり並べた見本
//   テンプレート（layouts.html）     … テンプレートで開いて編集する内容。テンプレート固有ブロックを持つ

/** トップの初期内容。カスタムブロック（装飾見出し・お知らせ枠）を主にし、基本ブロックをサイトの CSS で混ぜて使う */
export function createHomeSeed(registry: Registry): Node {
  const page = registry.createNode("demo:page");
  page.slots!.main!.push(
    registry.createNode("demo:accent-heading", { text: "既存のサイトに、あとから編集を", eyebrow: "DEMO SITE", level: "h1" }),
    textOf(
      registry,
      "<p>このデモサイトは、<strong><span class=\"tajushin-highlight-marker tajushin-highlight-bold\">tajushin</span></strong> を後付けした「既存のサイト」です。" +
        "右上の「ページの中で編集」から、このページの内容をその場で変えられます（「全画面で編集」なら、画面全体に開きます）。</p>",
    ),
    frameOf(registry, "demo:callout", "このページのブロック", [
      textOf(
        registry,
        "<p>装飾見出しとこのお知らせ枠は、サイトが基本ブロックを元に作ったカスタムブロックです。" +
          "見出しの線の色や、枠の種類（お知らせ・注意）を変えられます。" +
          "基本ブロックをひととおり並べたページは、上のメニューの「基本ブロック」にあります。</p>",
      ),
    ]),
    registry.createNode("demo:accent-heading", { text: "サイトの見た目のまま編集できます", eyebrow: "FEATURES", level: "h2" }),
    gridOf(registry, 3, [
      textOf(registry, "<p><strong>サイトの CSS で描く</strong><br>プレビューは、公開ページと同じ Renderer と CSS で描きます。</p>"),
      textOf(registry, "<p><strong>決めたブロックだけ</strong><br>編集できるのは、サイトが型で決めたブロックだけ。デザインは崩れません。</p>"),
      textOf(registry, "<p><strong>ビルドが要らない</strong><br>既存のページの 1 区画に、ファイルを置くだけで組み込めます。</p>"),
    ]),
    registry.createNode("demo:accent-heading", { text: "テンプレートでも編集できます", eyebrow: "TEMPLATES", level: "h2" }),
    textOf(
      registry,
      "<p>同じ内容を、お知らせ・特集・キャンペーンのように骨格の違うページに入れて編集できます。" +
        "説明と編集のボタンは、上のメニューの「テンプレート」のページにあります。</p>",
    ),
    frameOf(
      registry,
      "demo:callout",
      "保存先について",
      [
        textOf(
          registry,
          "<p>このデモの保存先は、お使いのブラウザ（localStorage と IndexedDB）です。ほかの人には見えません。" +
            "右上の「初期の内容に戻す」で、すべてのページが初めの内容に戻ります。</p>",
        ),
      ],
      { tone: "warning", lineColor: "#fdba74" },
    ),
  );
  return page;
}

/**
 * テンプレートのページの初期内容。どのテンプレートで開いても、本文の場所にこの内容が入る。
 * テンプレート固有ブロック（テンプレートごとのカード）は本文の途中に置き、そのテンプレートで開いたときだけ描かれる
 */
export function createLayoutsSeed(registry: Registry): Node {
  const page = registry.createNode("demo:page");
  page.slots!.main!.push(
    registry.createNode("demo:accent-heading", { text: "新しいサービスを始めました", eyebrow: "NEWS", level: "h2" }),
    textOf(
      registry,
      "<p>この内容は、上のボタンで選んだテンプレートの本文の場所に入ります。テンプレートを変えても、編集して保存する内容は同じです。</p>",
    ),
    frameOf(registry, "demo:callout", "テンプレートごとのカード", [
      textOf(
        registry,
        "<p>テンプレートで開くと、この枠の上に、そのテンプレートにだけあるカードが出ます。編集画面では薄い灰色の覆いが掛かり、" +
          "設定の変更はできますが、追加と削除はできません。このページで見ているときは出ません。</p>",
      ),
    ]),
    registry.createNode("tajushin:button", { label: "詳しく見る", href: "#" }),
  );
  addTemplateBlocks(registry, page);
  return page;
}

/** 基本ブロックのページの初期内容。基本ブロックセットをひととおり並べる */
export function createBlocksSeed(registry: Registry): Node {
  const page = registry.createNode("demo:page");
  page.slots!.main!.push(
    registry.createNode("tajushin:heading", {
      text: 'tajushin の<span style="color: #c2410c">基本ブロック</span>',
      level: "h1",
    }),
    textOf(
      registry,
      "<p>tajushin が用意する基本ブロックセットを並べたページです。<br>右上の「ページの中で編集」か「全画面で編集」から、このページの内容を変更できます。</p>" +
        "<p>編集画面でテキストを選び、もう一度クリックすると、その場で書き換えたり" +
        '<strong>重要</strong>・<span class="tajushin-italic">斜体</span>・' +
        '<span style="color: #dc2626">文字の色</span>・<span class="tajushin-color-accent">色の役割</span>・' +
        '<span class="tajushin-size-large">大きさ</span>・' +
        '<span style="background-image: linear-gradient(transparent 50%, #fff176 50%)">背景色</span>・' +
        "リンクを付けたりできます。</p>",
    ),
    registry.createNode("tajushin:heading", { text: "見出しとボタンも直接編集できます", level: "h2" }),
    textOf(registry, "<p>見出しは重要・斜体・色・背景色を、ボタンのラベルは装飾の無い文字を、その場で書き換えられます。</p>"),
    registry.createNode("tajushin:button", { label: "詳しく見る", href: "#" }),
    registry.createNode("tajushin:heading", { text: "グリッドで並べられます", level: "h2" }),
    gridOf(registry, 2, [
      textOf(registry, "<p>グリッドは横 4 列・縦 10 行まで。マスごとにブロックを 1 つ置けます。</p>"),
      textOf(registry, "<p>列の幅は等幅か、列ごとに 1fr・% で指定できます。横と縦の間隔も別々に変えられます。</p>"),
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
      textOf(
        registry,
        "<p>枠線の中にはブロックをいくつでも置けます。区切り線と枠線は、線の種類・太さ・色と余白を指定できます。</p>" +
          "<p>枠線を元にサイトが作ったお知らせ枠（カスタムブロック）は、トップのページにあります。</p>",
      ),
    ]),
    registry.createNode("tajushin:heading", { text: "ディスクロージャーで開け閉めできます", level: "h2" }),
    disclosureOf(
      registry,
      "ディスクロージャーとは？",
      textOf(registry, "<p>見出しのボタンで中身を開け閉めするブロックです。中身にはブロックを 1 つ置けます（グリッドを置けば複数並べられます）。</p>"),
    ),
    disclosureOf(
      registry,
      "公開ページでの初めの状態は？",
      textOf(registry, "<p>閉じているか開いているかを選べます。編集画面では、中身を編集できるよう常に開いて表示します。</p>"),
    ),
    registry.createNode("tajushin:heading", { text: "タブで切り替えられます", level: "h2" }),
    tabsOf(registry, [
      [
        "タブとは？",
        [
          textOf(registry, "<p>タブを押して、パネルを切り替えるブロックです。パネルにはブロックをいくつでも置けます。</p>"),
          textOf(registry, "<p>編集画面では、プレビューでタブを押すとそのパネルに切り替わり、パネルが選ばれます。選んでからもう一度押すと、タブの文字を書き換えられます。</p>"),
        ],
      ],
      ["狭い画面では", [textOf(registry, "<p>幅が 600px 以下のときは、縦に積む（アコーディオン）か、タブを横にスクロールするかを選べます。</p>")]],
      ["JavaScript が無くても", [textOf(registry, "<p>公開ページは、タブにする前の HTML でもパネルを見出し付きで縦に並べて読めます。</p>")]],
    ]),
    registry.createNode("tajushin:heading", { text: "端末や期間で出し分けられます", level: "h2" }),
    // 表示条件（Node の when）。公開ページでは条件を満たすものだけを描き、編集画面では両方を描く
    withConditions(
      textOf(registry, "<p><strong>PC</strong> の幅で見ています。このテキストには、端末が PC のときだけ表示する条件が付いています。</p>"),
      [{ kind: "core:device", in: ["pc"] }],
    ),
    withConditions(
      textOf(registry, "<p><strong>スマートフォン</strong>の幅（600px 以下）で見ています。このテキストは、端末がスマートフォンのときだけ表示します。</p>"),
      [{ kind: "core:device", in: ["sp"] }],
    ),
    textOf(registry, "<p>編集画面では、条件にかかわらずどちらも表示し、右上に「表示条件」の印を付けます。選ぶと、インスペクタの「表示条件」で端末と期間を変えられます。</p>"),
  );
  return page;
}

/** text（HTML）のテキストのブロックを作る */
export function textOf(registry: Registry, text: string): Node {
  return registry.createNode("tajushin:text", { text });
}

/** node に表示条件を付けて返す */
function withConditions(node: Node, when: Condition[]): Node {
  return { ...node, when };
}

/** columns 列 1 行のグリッドを作り、マスに左から blocks を入れる。props でほかの設定も変える */
export function gridOf(registry: Registry, columns: number, blocks: Node[], props: Record<string, Json> = {}): Node {
  const grid = registry.createNode("tajushin:grid", { ...props, columns, rows: 1 });
  grid.slots!.cells!.forEach((cell, i) => {
    const block = blocks[i];
    if (block) cell.slots!.content = [block];
  });
  return grid;
}

/** 中身が blocks の枠線（か、その派生）を作る。props で見出しのほかの設定も変える */
function frameOf(registry: Registry, type: TypeName, title: string, blocks: Node[], props: Record<string, Json> = {}): Node {
  const frame = registry.createNode(type, { ...props, title });
  frame.slots!.content = blocks;
  return frame;
}

/** 見出しが title で、中身が content のディスクロージャーを作る */
export function disclosureOf(registry: Registry, title: string, content: Node): Node {
  const disclosure = registry.createNode("tajushin:disclosure", { title });
  disclosure.slots!.content = [content];
  return disclosure;
}

/** パネルごとに [タブの文字, 中身] のタブを作る */
function tabsOf(registry: Registry, panels: [string, Node[]][]): Node {
  const tabs = registry.createNode("tajushin:tabs", { count: panels.length });
  tabs.slots!.panels!.forEach((panel, i) => {
    const [title, blocks] = panels[i]!;
    panel.props.title = title;
    panel.slots!.content = blocks;
  });
  return tabs;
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
