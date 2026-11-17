import { Registry, defineType, type Definition } from "tajushin/core";
import { basicBlocks, commonMarginProps, frame } from "tajushin/blocks";
import { callout } from "./callout/definition";
import { templateBlocks } from "./template-blocks";

// サイトが用意する Definition。ブロックは tajushin の基本ブロックセット（tajushin/blocks）を使い、
// サイトが用意するのはページ（ルート）の型と、カスタムブロック（基本ブロックの派生のお知らせ枠・テンプレート固有ブロック）だけ

/** ページ。全ブロック共通の余白（commonMarginProps）を持ち、本文の slot に "block" グループの型を置ける */
export const page = defineType({
  type: "demo:page",
  version: 1,
  groups: [],
  props: commonMarginProps(),
  slots: {
    main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" },
  },
  editor: { label: "ページ" },
});

/** パレットに並べるブロック。基本ブロックセットの枠線の後ろに、お知らせ枠を入れる */
const blocks: Definition[] = [...basicBlocks];
blocks.splice(blocks.indexOf(frame) + 1, 0, callout);

export const registry = new Registry([page, ...blocks, ...templateBlocks]);
