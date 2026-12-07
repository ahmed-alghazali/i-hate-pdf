import { describe, it, expect } from "vitest";
import { buildPdfFromJpegs } from "../../src/core/rasterize";

describe("buildPdfFromJpegs", () => {
  it("rejects empty input", async () => {
    await expect(buildPdfFromJpegs([])).rejects.toThrow();
  });
});
