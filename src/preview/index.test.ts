import { describe, expect, it } from "vitest";

describe("tajushin/preview", () => {
  it("ブラウザの外（SSR・Node のテスト）でも import でき、アイコンを使える", async () => {
    const preview = await import("./index");
    expect(preview.blockIcon("template")).toBe(preview.TEMPLATE_ICON);
    expect(preview.BLOCK_ICON).toContain("<svg");
  });
});
