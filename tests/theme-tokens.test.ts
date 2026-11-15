import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const CUSTOM_FAMILIES = ["cream", "rose", "mint", "lavender"];

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, files);
    else if (/\.(tsx?|css)$/.test(entry)) files.push(path);
  }
  return files;
}

function definedTokens(): Set<string> {
  const css = readFileSync("src/index.css", "utf8");
  const tokens = new Set<string>();
  for (const match of css.matchAll(/--color-([a-z]+)(?:-(\d+))?:/g)) {
    tokens.add(match[1] + (match[2] ? `-${match[2]}` : ""));
  }
  return tokens;
}

describe("theme tokens", () => {
  it("uses only defined custom colour tokens in class names", () => {
    const defined = definedTokens();
    const missing = new Map<string, string>();
    const classPattern = new RegExp(
      `\\b(?:bg|text|border|ring|from|via|to|fill|stroke|decoration|outline|shadow|accent|caret|divide|placeholder)-((${CUSTOM_FAMILIES.join("|")})(?:-\\d+)?)\\b`,
      "g",
    );

    for (const file of walk("src")) {
      if (file.endsWith("index.css")) continue;
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(classPattern)) {
        const token = match[1];
        if (!defined.has(token)) missing.set(token, file);
      }
    }

    expect([...missing.entries()]).toEqual([]);
  });
});
