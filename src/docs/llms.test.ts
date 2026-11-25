import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "../../scripts/package-layout.ts";
import { VERSION } from "../version";

// ドキュメントがコードと合っているかのテスト。今は、AI エージェントが読む文書（docs/public/llms.txt と llms-full.txt。
// ドキュメントのサイトの /docs/ に置き、llms-full.txt は配布物にも入れる）だけを見る。
// 手引きは書き方をドキュメントに任せ、読むページ（パスと見出し）と気を付けることだけを書いている。
// 版を上げたら、その版で変わったことに照らして llms-full.txt を読み直し、「この手引きの版」を同じにする（違えばここが落ちる）

const read = (path: string): string => readFileSync(join(ROOT, path), "utf8");
const guide = read("docs/public/llms-full.txt");
const index = read("docs/public/llms.txt");

/** 入口を添えた名前（`validValue(spec, value)`（`tajushin/core`））。名前は値（関数など）として読む */
const apiNames = [...guide.matchAll(/`(\w+)(?:\([^`]*\))?`\s*（`(tajushin\/[\w/]+)`）/g)].map((m) => ({ name: m[1]!, entry: m[2]! }));

/** 示したリポジトリのパスと、添えた見出し（`docs/guide/storage.md` の「画像を扱う」） */
const pointers = [...guide.matchAll(/`((?:docs|examples|src|demo|scripts)\/[^`\s]*)`(?:\s*の「([^」]+)」)?/g)].map((m) => ({ path: m[1]!, heading: m[2] }));

/** Markdown の見出しの文字（末尾の {#id} を除く）。コード例の中の # の行（シェルのコメントなど）は見出しにしない */
const headingsOf = (markdown: string): string[] =>
  [...markdown.replace(/^(`{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, "").matchAll(/^#{1,6} (.+?)(?: \{#[^}]+\})?$/gm)].map((m) => m[1]!);

describe("AI エージェント向けの文書（docs/public/llms.txt・llms-full.txt）", () => {
  it("手引きの版が今の版と同じ（版を上げたら、手引きを読み直して直す）", () => {
    expect(/^この手引きの版: (\S+)$/m.exec(guide)?.[1]).toBe(VERSION);
  });

  it("入口を添えた名前は、その入口が export している", async () => {
    expect(apiNames.length).toBeGreaterThan(0);
    // "tajushin/core" などは、vitest.config.ts の alias で src/ を読む
    const modules = await Promise.all(apiNames.map(({ entry }) => import(/* @vite-ignore */ entry) as Promise<Record<string, unknown>>));
    expect(apiNames.filter(({ name }, i) => !(name in modules[i]!)).map(({ name, entry }) => `${name}（${entry}）`)).toEqual([]);
  });

  it("示したパスがあり、添えた見出しがそのページにある", () => {
    expect(pointers.length).toBeGreaterThan(0);
    const broken = pointers.flatMap(({ path, heading }) => {
      if (!existsSync(join(ROOT, path))) return [path];
      return heading !== undefined && !headingsOf(read(path)).includes(heading) ? [`${path} の「${heading}」`] : [];
    });
    expect(broken).toEqual([]);
  });

  it("llms.txt のリンク先がある（ドキュメントのページは、元の Markdown があるか）", () => {
    const links = [...index.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]!);
    expect(links).toContain("llms-full.txt");
    const sourceOfLink = (link: string): string => (link.endsWith(".html") ? join("docs", link.replace(/\.html$/, ".md")) : join("docs", "public", link));
    expect(links.filter((link) => !existsSync(join(ROOT, sourceOfLink(link))))).toEqual([]);
  });
});
