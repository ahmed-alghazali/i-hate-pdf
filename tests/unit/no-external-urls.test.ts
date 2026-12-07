import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("build artifact", () => {
  it("contains no external http/https URLs in resource-loading contexts", () => {
    const dist = path.resolve(import.meta.dirname, "../../dist/index.html");
    expect(fs.existsSync(dist), `dist/index.html not found at ${dist}. Run npm run build first.`).toBe(true);
    const html = fs.readFileSync(dist, "utf8");

    // Strict: no external resource loads
    const patterns = [
      /\bsrc\s*=\s*["']https?:\/\//i,
      /\bhref\s*=\s*["']https?:\/\//i,
      /\bsrcset\s*=\s*["'][^"']*https?:\/\//i,
      /\burl\(\s*["']?https?:\/\//i,
      /\bfetch\(\s*["']https?:\/\//i,
      /import\s*\(\s*["']https?:\/\//i,
      /new\s+Worker\(\s*["']https?:\/\//i,
    ];
    const hits: string[] = [];
    for (const p of patterns) {
      const m = html.match(p);
      if (m) hits.push(m[0]);
    }
    expect(hits, `Found external resource references in dist/index.html:\n${hits.join("\n")}`).toEqual([]);
  });
});
