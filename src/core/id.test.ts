import { afterEach, describe, expect, it, vi } from "vitest";
import { newId } from "./id";

/** UUID v4 の形（版は 4、変種は 8・9・a・b） */
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("crypto.randomUUID があれば、それで作る", () => {
    expect(newId()).toMatch(UUID_V4);
  });

  it("crypto.randomUUID が無い（HTTP のページ）ときも、getRandomValues で同じ形の ID を作る", () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: real.getRandomValues.bind(real) });
    const ids = Array.from({ length: 100 }, () => newId());
    for (const id of ids) expect(id).toMatch(UUID_V4);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
