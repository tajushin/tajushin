import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { basicBlocks, commonMarginProps } from "../blocks/index";
import { basicBlockComponents } from "../blocks/html";
import { Registry, Session, defineType, type Node, type RootSnapshot } from "../core/index";
import { PendingAssets } from "../editor/assets";
import { PROTOCOL, isProtocolMessage, otherProtocolVersion, versionLabel } from "../preview/protocol";
import { createHtmlRenderer, renderPublished, type NodeLocation, type RenderHandle, type Renderer } from "../renderer/index";
import { loadOrCreate, type AssetDriver, type SaveResult, type StorageAdapter } from "../storage/index";
import { VERSION } from "../version";

// 契約のテスト（docs/guide/compatibility.md）。ここが落ちる変更は、壊す変更か、方針に合わせて直す不具合。
// - fixtures/tajushin-1.json は 0.1.0 で保存した内容の見本。**書き換えない。** 保存データはずっと読めるようにするので、
//   形（format）を変えたら見本を足し、この見本は新しい版でも開けることを確かめ続ける
// - fixtures/tajushin-1.publish.html は、その見本を公開モードで描いた HTML（差分を読めるよう、タグの間で改行してある）。
//   描き方を変えて落ちたら、同じ版の系列（0.1.x）の CSS・tajushin-client で、前の HTML をそのまま表示できるかを確かめる。
//   できなければ壊す変更（0.x では minor を上げ、書き出し直しが要ることをリリースノートに書く）。確かめたら -u で見本を更新する

const page = defineType({
  type: "site:page",
  version: 1,
  groups: [],
  props: commonMarginProps(),
  slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "ページ" },
});
const registry = new Registry([page, ...basicBlocks]);
const renderer = createHtmlRenderer({ "site:page": ({ slots }) => slots.main ?? "", ...basicBlockComponents });

const readJson = <T,>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;
const saved = (): RootSnapshot => readJson<RootSnapshot>("./fixtures/tajushin-1.json");

describe("契約: 保存データ（RootSnapshot）", () => {
  it("0.1.0 で保存した内容を開き、そのまま保存し直せる（未知の型の Node と、Node の知らないキーも残す）", () => {
    expect(new Session(registry, saved()).snapshot()).toEqual(saved());
  });

  it("ほかの Node を変えて保存しても、未知の型の Node と知らないキーは変わらない", () => {
    const session = new Session(registry, saved());
    session.apply({ ops: [{ op: "setProps", id: "page-main-1", set: { text: "変えた見出し" } }] });
    const main = (snap: RootSnapshot): Node[] => snap.node.slots!.main!;
    const before = main(saved());
    const after = main(session.snapshot());
    expect(after.find((n) => n.type === "site:legacy-banner")).toEqual(before.find((n) => n.type === "site:legacy-banner"));
    expect(after[1]).toEqual(before[1]);
    expect(after[0]!.props.text).toBe("変えた見出し");
  });

  it("後の版の形（format）のデータは、開かず・描かずに断る（上書きして壊さないため）", async () => {
    const later = { ...saved(), format: "tajushin/2" } as unknown as RootSnapshot;
    expect(() => new Session(registry, later)).toThrow("対応していない形式です");
    await expect(renderPublished(later, { registry, renderer })).rejects.toThrow("対応していない形式です");
  });

  it("公開モードで描いた HTML が、書き出した HTML の見本と同じ", async () => {
    // 表示条件は評価しない（公開ページの tajushin-client が評価する <template> を描く）
    const out = await renderPublished(saved(), { registry, renderer });
    await expect(`${out.replaceAll("><", ">\n<")}\n`).toMatchFileSnapshot("./fixtures/tajushin-1.publish.html");
  });
});

describe("契約: 利用者が実装するもの", () => {
  // 必須のメンバーだけで実装する。必須のメンバーを足すと型の検査（npm run typecheck）が、
  // 省いてよいメンバーを確かめずに呼ぶと実行が落ちる

  it("StorageAdapter は load と save だけで使える", async () => {
    const rows = new Map<string, RootSnapshot>();
    const storage = {
      async load(id) {
        return rows.get(id) ?? null;
      },
      async save(snapshot, baseRevision): Promise<SaveResult> {
        const current = rows.get(snapshot.id);
        if ((current?.revision ?? 0) !== baseRevision) return { ok: false, conflict: current! };
        const revision = baseRevision + 1;
        rows.set(snapshot.id, { ...snapshot, revision });
        return { ok: true, revision };
      },
    } satisfies StorageAdapter;
    const created = await loadOrCreate(storage, "r", () => registry.createNode("site:page"));
    expect(created).toMatchObject({ format: "tajushin/1", id: "r", kind: "page", revision: 1 });
    expect(await loadOrCreate(storage, "r", () => registry.createNode("site:page"))).toEqual(created);
  });

  it("AssetDriver は baseUrl と put だけで使える", async () => {
    const puts: string[] = [];
    const driver = { baseUrl: "/media/", put: async (url: string) => void puts.push(url) } satisfies AssetDriver;
    const assets = new PendingAssets(registry, driver);
    const snapshot = saved();
    const image = snapshot.node.slots!.main!.find((n) => n.type === "tajushin:image")!;
    image.props.src = assets.add(new Blob(["png"], { type: "image/png" }));
    await assets.publish(snapshot);
    expect(puts).toEqual([image.props.src]);
    expect(image.props.src).toMatch(/^\/media\/[0-9a-f]{64}\.png$/);
  });

  it("Renderer・RenderHandle・NodeLocation は、省いてよいメンバーを省いて実装できる（型の検査）", () => {
    const location = { contains: () => false, rects: () => [], elements: () => [] } satisfies NodeLocation;
    const handle = { prepare: async () => () => {}, framework: () => false, destroy() {} } satisfies RenderHandle;
    const stringOnly = { renderToString: async () => "" } satisfies Renderer;
    expect([location, handle, stringOnly]).toHaveLength(3);
  });
});

describe("契約: 編集画面とプレビュー", () => {
  it("版は package.json の version と同じ", () => {
    expect(VERSION).toBe(readJson<{ version: string }>("../../package.json").version);
  });

  it("メッセージの印に版が入り、違う版の相手を見分ける（同じ版どうしでだけやり取りする）", () => {
    expect(PROTOCOL).toBe(`tajushin-preview/${VERSION}`);
    const other = { protocol: "tajushin-preview/0.0.1", type: "ready" };
    expect(otherProtocolVersion(other)).toBe("0.0.1");
    expect(isProtocolMessage(other)).toBe(false);
    expect(otherProtocolVersion({ protocol: PROTOCOL, type: "ready" })).toBeNull();
    expect(otherProtocolVersion({ protocol: "other-app/1", type: "ready" })).toBeNull();
    expect(otherProtocolVersion("tajushin-preview/0.0.1")).toBeNull();
  });

  it("版の印を入れる前のプレビュー（tajushin-preview/1）は、版の番号ではなく古いものと知らせる", () => {
    const old = otherProtocolVersion({ protocol: "tajushin-preview/1", type: "ready" });
    expect(old).toBe("1");
    expect(versionLabel(old!)).toBe("版の印を入れる前の、古いもの");
    expect(versionLabel("0.2.0")).toBe("0.2.0");
  });
});
