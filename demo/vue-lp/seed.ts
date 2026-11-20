import type { Json, Node, Registry } from "tajushin/core";

// 保存された内容が無いときの、LP の初期内容。基本ブロック（見出し・本文・ボタン・グリッド・開閉）と、
// Vue のカード（カードの並び・特長・料金・お客様の声）を混ぜて組む。料金のカードは基本ブロックのグリッドのマスに入れる
// （HTML の描き方の中に Vue の部品を置ける例）。「タスク帳」はデモのための架空のサービス

export function createLpSeed(registry: Registry): Node {
  const page = registry.createNode("lp:page");
  const node = (type: string, props: Record<string, Json> = {}): Node => registry.createNode(type, props);
  const text = (html: string): Node => node("tajushin:text", { text: html });
  const heading = (html: string, level = "h2"): Node => node("tajushin:heading", { text: html, level });

  page.slots!.main!.push(
    heading("チームのタスクを、<span class=\"lp-accent\">ひとつの帳面</span>に", "h1"),
    text(
      "<p>タスク帳は、チームのやることを 1 か所にまとめる、デモのための架空のサービスです。" +
        "このページは Vue 3 で作った LP で、右上の「このページを編集」から内容をその場で変えられます。</p>",
    ),
    node("tajushin:button", { label: "14 日間 無料で試す", href: "#" }),

    heading("タスク帳の特長"),
    cardsOf(registry, 3, [
      node("lp:feature-card", {
        icon: "bolt",
        title: "すぐに始められる",
        body: "<p>登録したその日から使えます。<strong>設定は 3 分</strong>で終わります。</p>",
      }),
      node("lp:feature-card", {
        icon: "users",
        title: "チームで同じ帳面を",
        body: "<p>担当と期限を付けて、誰が何をしているかをひと目で確かめられます。</p>",
      }),
      node("lp:feature-card", {
        icon: "shield",
        title: "安心して預けられる",
        body: "<p>データは毎日控えを取り、通信はすべて暗号化しています。</p>",
      }),
    ]),

    heading("料金プラン"),
    text("<p>料金のカードは、基本ブロックのグリッドのマスに置いた Vue の部品です。</p>"),
    gridOf(registry, [
      node("lp:pricing-card", {
        plan: "フリー",
        price: "¥0",
        period: "month",
        features: "<li>メンバー 3 人まで</li><li>タスク 100 件まで</li>",
        ctaLabel: "無料で始める",
      }),
      node("lp:pricing-card", {
        plan: "チーム",
        price: "¥980",
        period: "month",
        features: "<li>メンバー 20 人まで</li><li>タスクは無制限</li><li>期限の通知</li>",
        ctaLabel: "14 日間 試す",
        featured: true,
      }),
      node("lp:pricing-card", {
        plan: "ビジネス",
        price: "¥9,800",
        period: "year",
        features: "<li>メンバーは無制限</li><li>権限の管理</li><li>電話での相談</li>",
        ctaLabel: "相談する",
      }),
    ]),

    heading("お客様の声"),
    cardsOf(registry, 2, [
      node("lp:testimonial-card", {
        quote:
          "<p>朝の打ち合わせが 15 分短くなりました。誰が何を抱えているかが帳面を開くだけで分かるので、" +
          "確認のための質問が減り、決めることに時間を使えています。新しく入った人も、初日から迷わずに使えました。</p>",
        name: "山田 さくら",
        role: "制作会社 ディレクター",
        rating: 5,
      }),
      node("lp:testimonial-card", {
        quote: "<p>期限の通知のおかげで、締め切りを落とさなくなりました。</p>",
        name: "佐藤 健",
        role: "経理チーム",
        rating: 4,
      }),
    ]),

    heading("よくある質問"),
    disclosureOf(registry, "無料の期間が終わったら、自動で料金がかかりますか？", text("<p>いいえ。続けるときだけ、プランを選んで申し込んでください。</p>")),
  );
  return page;
}

/** columns 列のカードの並びに cards を入れる */
function cardsOf(registry: Registry, columns: number, cards: Node[]): Node {
  const grid = registry.createNode("lp:card-grid", { columns });
  grid.slots!.cards = cards;
  return grid;
}

/** 基本ブロックのグリッド（1 行・blocks の数の列）のマスに、左から blocks を入れる */
function gridOf(registry: Registry, blocks: Node[]): Node {
  const grid = registry.createNode("tajushin:grid", { columns: blocks.length, rows: 1, narrow: "stack" });
  grid.slots!.cells!.forEach((cell, i) => {
    const block = blocks[i];
    if (block) cell.slots!.content = [block];
  });
  return grid;
}

function disclosureOf(registry: Registry, title: string, content: Node): Node {
  const disclosure = registry.createNode("tajushin:disclosure", { title });
  disclosure.slots!.content = [content];
  return disclosure;
}
