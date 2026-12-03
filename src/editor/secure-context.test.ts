import { describe, expect, it } from "vitest";
import { assertSecureContext } from "./secure-context";

describe("assertSecureContext", () => {
  it("secure context でなければ、ページの origin を添えて断る", () => {
    expect(() => assertSecureContext({ isSecureContext: false, location: { origin: "http://example.test" } })).toThrow(
      /HTTPS か localhost のページでだけ開けます（http:\/\/example\.test は secure context ではありません）/,
    );
  });

  it("secure context なら何もしない", () => {
    expect(() => assertSecureContext({ isSecureContext: true, location: { origin: "https://example.test" } })).not.toThrow();
  });

  it("isSecureContext が無い環境（Node.js など）では確かめない", () => {
    expect(() => assertSecureContext({})).not.toThrow();
  });
});
