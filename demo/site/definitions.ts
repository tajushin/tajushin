import { Registry, defineType, type BlockSet } from "tajushin/core";
import { basicBlocks, commonMarginProps } from "tajushin/blocks";
import { accentHeading } from "./accent-heading/definition";
import { callout } from "./callout/definition";
import { templateBlocks, templateProvidedBlocks } from "./template-blocks";

// サイトが用意する Definition。ブロックは tajushin の基本ブロックセット（tajushin/blocks）を使い、
// サイトが用意するのはページ（ルート）の型と、カスタムブロック（基本ブロックの派生・テンプレートのブロック）だけ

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

/** サイトのカスタムブロックセット（基本ブロックの派生）。パレットでは、基本ブロックセットより上に出す（mountEditor の blockSets） */
export const siteBlockSet: BlockSet = { name: "demo:site", label: "サンプルサイトのブロック", blocks: [accentHeading, callout] };

export const registry = new Registry([page, ...siteBlockSet.blocks, ...basicBlocks, ...templateBlocks, ...templateProvidedBlocks]);
