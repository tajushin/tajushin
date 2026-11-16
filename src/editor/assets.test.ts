import { describe, expect, it } from "vitest";
import { Registry, defineType, type RootSnapshot } from "../core/index";
import type { AssetDriver, AssetNaming } from "../storage/index";
import { PendingAssets } from "./assets";

const page = defineType({
  type: "t:page",
  version: 1,
  groups: [],
  props: {},
  slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "ページ" },
});
const image = defineType({
  type: "t:image",
  version: 1,
  groups: ["block"],
  props: { src: { kind: "image", label: "画像", default: "" }, alt: { kind: "string", label: "代替", default: "" } },
  slots: {},
  editor: { label: "画像" },
});
const registry = new Registry([page, image]);

function setup(naming?: AssetNaming) {
  const puts: { url: string; data: Blob }[] = [];
  const driver: AssetDriver = { baseUrl: "/media/", naming, put: async (url, data) => void puts.push({ url, data }) };
  return { puts, assets: new PendingAssets(registry, driver) };
}

const png = (body: string, name = "photo.png") => new File([body], name, { type: "image/png" });

function snapshotWith(...srcs: string[]): RootSnapshot {
  const root = registry.createNode("t:page");
  root.slots!.main = srcs.map((src) => registry.createNode("t:image", { src, alt: src }));
  return { format: "tajushin/1", id: "r", kind: "page", revision: 0, node: root };
}

const srcs = (snap: RootSnapshot) => snap.node.slots!.main!.map((n) => n.props.src);

describe("PendingAssets", () => {
  it("使っている仮の URL だけを、中身のハッシュの URL で公開して置き換える", async () => {
    const { puts, assets } = setup();
    const a = assets.add(new Blob(["a"], { type: "image/png" }));
    assets.add(new Blob(["unused"], { type: "image/png" })); // undo などで使わなくなったもの
    const snap = snapshotWith(a, "/media/old.jpg", a);
    await assets.publish(snap);
    const url = "/media/ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb.png";
    expect(srcs(snap)).toEqual([url, "/media/old.jpg", url]);
    expect(puts.map((p) => p.url)).toEqual([url]);
    // 仮の URL 以外の props はそのまま
    expect(snap.node.slots!.main![0]!.props.alt).toBe(a);
  });

  it("一度公開したものは、保存し直しても送り直さない", async () => {
    const { puts, assets } = setup();
    const a = assets.add(new Blob(["a"], { type: "image/webp" }));
    await assets.publish(snapshotWith(a));
    const again = snapshotWith(a);
    await assets.publish(again);
    expect(puts).toHaveLength(1);
    expect(srcs(again)[0]).toMatch(/^\/media\/[0-9a-f]{64}\.webp$/);
  });

  it("保存先が失敗したら、データを置き換えずに失敗を返す", async () => {
    const assets = new PendingAssets(registry, { baseUrl: "/", put: () => Promise.reject(new Error("x")) });
    const a = assets.add(new Blob(["a"], { type: "image/png" }));
    const snap = snapshotWith(a);
    await expect(assets.publish(snap)).rejects.toThrow("x");
    expect(srcs(snap)).toEqual([a]);
  });

  it("auto では、公開パスを指定しても使わない", async () => {
    const { puts, assets } = setup("auto");
    const a = assets.add(png("a"));
    assets.setPath(a, "news/top");
    await assets.publish(snapshotWith(a));
    expect(puts[0]!.url).toMatch(/^\/media\/[0-9a-f]{64}\.png$/);
  });

  it("manual では、ファイル名を初めの値にし、指定した公開パスで公開する（拡張子を省けば足す）", async () => {
    const { puts, assets } = setup("manual");
    const a = assets.add(png("a", "My Photo (1).png"));
    expect(assets.info(a)!.path).toBe("My-Photo-1.png");
    assets.setPath(a, " news/top ");
    const snap = snapshotWith(a);
    await assets.publish(snap);
    expect(srcs(snap)).toEqual(["/media/news/top.png"]);
    expect(puts.map((p) => p.url)).toEqual(["/media/news/top.png"]);
    // 公開した後は変えられない
    assets.setPath(a, "other");
    expect(assets.info(a)).toEqual({ path: "news/top", published: "/media/news/top.png" });
  });

  it("manual で公開パスが空・不正なら、何も送らずに失敗する", async () => {
    const { puts, assets } = setup("manual");
    const a = assets.add(png("a"));
    const b = assets.add(png("b"));
    assets.setPath(b, "../x.png");
    expect(assets.checkPath("")).toBe("公開パスを入れてください");
    expect(assets.checkPath("../x.png")).not.toBeNull();
    await expect(assets.publish(snapshotWith(a, b))).rejects.toThrow();
    expect(puts).toEqual([]);
  });

  it("either では、空欄なら自動、指定すればその名前で公開する", async () => {
    const { assets } = setup("either");
    const a = assets.add(png("a"));
    const b = assets.add(png("b"));
    expect(assets.info(a)!.path).toBe(""); // either は初めの値を入れない
    assets.setPath(b, "b.webp");
    const snap = snapshotWith(a, b);
    await assets.publish(snap);
    expect(srcs(snap)[0]).toMatch(/^\/media\/[0-9a-f]{64}\.png$/);
    expect(srcs(snap)[1]).toBe("/media/b.webp");
  });

  it("manual で、英字の残らないファイル名からは初めの値を作らない", () => {
    const { assets } = setup("manual");
    expect(assets.info(assets.add(png("a", "写真.jpg")))!.path).toBe("");
    expect(assets.info(assets.add(png("a", "サンプル画像 2.png")))!.path).toBe("");
    expect(assets.info(assets.add(png("a", "IMG_0012.JPG")))!.path).toBe("IMG_0012.jpg");
  });

  it("同じ中身を 2 回選んで同じ公開パスにしたら、1 回だけ送る", async () => {
    const { puts, assets } = setup("manual");
    const a = assets.add(png("same", "logo.png"));
    const b = assets.add(png("same", "logo.png"));
    const snap = snapshotWith(a, b);
    await assets.publish(snap);
    expect(srcs(snap)).toEqual(["/media/logo.png", "/media/logo.png"]);
    expect(puts.map((p) => p.url)).toEqual(["/media/logo.png"]);
  });

  it("ページのほかの画像が使っている公開パスを指定したら、何も送らずに失敗する", async () => {
    const { puts, assets } = setup("either");
    const a = assets.add(png("a"));
    assets.setPath(a, "news/top");
    await expect(assets.publish(snapshotWith("/media/news/top.png", a))).rejects.toThrow("ほかの画像");
    expect(puts).toEqual([]);
  });

  it("1 つの送信が失敗しても、公開できた分は控える", async () => {
    const driver: AssetDriver = {
      baseUrl: "/media/",
      naming: "either",
      put: async (url) => {
        if (url.includes("bad")) throw new Error("x");
      },
    };
    const assets = new PendingAssets(registry, driver);
    const ok = assets.add(png("ok"));
    const bad = assets.add(png("bad"));
    assets.setPath(ok, "ok");
    assets.setPath(bad, "bad");
    await expect(assets.publish(snapshotWith(ok, bad))).rejects.toThrow("x");
    expect(assets.info(ok)!.published).toBe("/media/ok.png");
    expect(assets.info(bad)!.published).toBeUndefined();
  });

  it("違う画像に同じ公開パスを指定したら、何も送らずに失敗する", async () => {
    const { puts, assets } = setup("either");
    const a = assets.add(png("a"));
    const b = assets.add(png("b"));
    assets.setPath(a, "same.png");
    assets.setPath(b, "same.png");
    await expect(assets.publish(snapshotWith(a, b))).rejects.toThrow("同じ公開パス");
    expect(puts).toEqual([]);
  });

  it("同じ中身を 2 回選んでも、自動なら 1 つの URL にまとまる", async () => {
    const { assets } = setup("either");
    const snap = snapshotWith(assets.add(png("a")), assets.add(png("a")));
    await assets.publish(snap);
    expect(srcs(snap)[0]).toBe(srcs(snap)[1]);
  });
});
