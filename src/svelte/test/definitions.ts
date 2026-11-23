import { marginProps } from "../../blocks/index";
import { defineType } from "../../core/index";

// tajushin/svelte のテストで使う型。部品（test/*.svelte）とテスト（svelte.test.ts）が共に読む

export const card = defineType({
  type: "t:card",
  version: 1,
  groups: ["block"],
  props: {
    title: { kind: "string", label: "見出し", default: "無題", inline: true },
    tone: { kind: "enum", label: "色", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], default: "a" },
    body: { kind: "richText", label: "本文", format: "html-block", default: "" },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "カード" },
});

export const list = defineType({
  type: "t:list",
  version: 1,
  groups: ["block"],
  props: {},
  slots: { items: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "並び" },
});

export const page = defineType({
  type: "t:page",
  version: 1,
  groups: [],
  props: {},
  slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "ページ" },
});
