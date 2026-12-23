import { describe, expect, it } from "vitest";
import {
  deriveModulePattern,
  escapeRegex,
  extractCourseCode,
  extractTitleStem,
  formatPatternLabel,
} from "../convex/lib/patternDeriver";
import { isSafeModulePattern, matchesPattern } from "../convex/lib/patterns";

describe("escapeRegex", () => {
  it("escapes all regex metacharacters", () => {
    const raw = "a.b*c+d?e^f$g{1}(2)|[3]\\4";
    const escaped = escapeRegex(raw);
    expect(new RegExp(`^${escaped}$`).test(raw)).toBe(true);
    expect(new RegExp(escaped).test("axb")).toBe(false);
  });
});

describe("extractCourseCode", () => {
  it("extracts standard university course codes", () => {
    expect(extractCourseCode("COMP3021 - Lecture")).toBe("COMP3021");
    expect(extractCourseCode("CS-101 Lab")).toBe("CS-101");
    expect(extractCourseCode("MATH 204 Tutorial")).toBe("MATH 204");
    expect(extractCourseCode("ELEC0012A Seminar")).toBe("ELEC0012A");
    expect(extractCourseCode("STAT3001 Workshop")).toBe("STAT3001");
    expect(extractCourseCode("INF2A Seminar")).toBe("INF2A");
    expect(extractCourseCode("CS1B Lab")).toBe("CS1B");
  });

  it("rejects false positives with generic prefixes", () => {
    expect(extractCourseCode("Week 4 Review")).toBeNull();
    expect(extractCourseCode("Wk1A Intro")).toBeNull();
    expect(extractCourseCode("Lab 3 Demo")).toBeNull();
    expect(extractCourseCode("Lab 101 Session")).toBeNull();
    expect(extractCourseCode("Room 201 Briefing")).toBeNull();
    expect(extractCourseCode("Dec 21 Study")).toBeNull();
    expect(extractCourseCode("Group 102 Sync")).toBeNull();
    expect(extractCourseCode("Year 2026 Planning")).toBeNull();
  });

  it("skips generic prefixes to find a real course code later in the title", () => {
    expect(extractCourseCode("Week 4 - COMP3021 Lecture")).toBe("COMP3021");
    expect(extractCourseCode("Room 201: MATH 204")).toBe("MATH 204");
  });
});

describe("extractTitleStem", () => {
  it("strips bracketed noise and trailing session clauses", () => {
    expect(extractTitleStem("Machine Learning Theory - Lecture (Wk 4)")).toBe(
      "Machine Learning Theory",
    );
    expect(extractTitleStem("Distributed Systems [Lab]")).toBe(
      "Distributed Systems",
    );
    expect(extractTitleStem("Algorithms (Lecture) (Group A)")).toBe(
      "Algorithms",
    );
    expect(extractTitleStem("Operating Systems: Tutorial 2")).toBe(
      "Operating Systems",
    );
    expect(extractTitleStem("Databases Lecture 3")).toBe("Databases");
    expect(extractTitleStem("Software Engineering - Drop-in (Wk 1-12)")).toBe(
      "Software Engineering",
    );
  });

  it("returns null for short, numeric-only, or generic session-only titles", () => {
    expect(extractTitleStem("AI")).toBeNull();
    expect(extractTitleStem("1234")).toBeNull();
    expect(extractTitleStem("Lecture")).toBeNull();
    expect(extractTitleStem("Lab 1")).toBeNull();
    expect(extractTitleStem("Tutorial (Wk 4)")).toBeNull();
  });
});

describe("deriveModulePattern", () => {
  it("prefers course code when clean and matches separator variants", () => {
    const derived = deriveModulePattern("CS-101 Lab (Group A)");
    expect(derived).toEqual({
      pattern: "\\bCS[- ]?101\\b",
      displayLabel: "CS-101",
      kind: "code",
    });
    expect(isSafeModulePattern(derived.pattern)).toBe(true);
    expect(matchesPattern(derived.pattern, "CS-101 Lecture")).toBe(true);
    expect(matchesPattern(derived.pattern, "CS 101 Tutorial")).toBe(true);
    expect(matchesPattern(derived.pattern, "CS101 Seminar")).toBe(true);
    expect(matchesPattern(derived.pattern, "CS1010 Advanced")).toBe(false);
  });

  it("uses title stem when no course code is present", () => {
    const derived = deriveModulePattern("Machine Learning Theory - Lecture (Wk 4)");
    expect(derived).toEqual({
      pattern: "Machine Learning Theory",
      displayLabel: "Machine Learning Theory",
      kind: "stem",
    });
    expect(isSafeModulePattern(derived.pattern)).toBe(true);
    expect(matchesPattern(derived.pattern, "Machine Learning Theory - Lab 2")).toBe(
      true,
    );
  });

  it("falls back to narrower tier when another module owns a matching title", () => {
    const stemFallback = deriveModulePattern(
      "CS-101 Machine Learning - Lecture",
      ["CS-101 Computer Vision - Lecture"],
    );
    expect(stemFallback.kind).toBe("stem");
    expect(matchesPattern(stemFallback.pattern, "CS-101 Computer Vision - Lecture")).toBe(
      false,
    );
    expect(matchesPattern(stemFallback.pattern, "CS-101 Machine Learning - Lab")).toBe(
      true,
    );

    const exactFallback = deriveModulePattern(
      "Algorithms - Lecture",
      ["Algorithms - Lab"],
    );
    expect(exactFallback).toEqual({
      pattern: "^Algorithms - Lecture$",
      displayLabel: "Algorithms - Lecture",
      kind: "exact",
    });
    expect(matchesPattern(exactFallback.pattern, "Algorithms - Lab")).toBe(false);
  });

  it("bounds very long titles safely for exact fallback", () => {
    const longTitle = `${"A(B)".repeat(60)}`;
    const derived = deriveModulePattern(longTitle);
    expect(derived.kind).toBe("exact");
    expect(isSafeModulePattern(derived.pattern)).toBe(true);
    expect(derived.pattern.length).toBeLessThanOrEqual(200);
  });
});

describe("formatPatternLabel", () => {
  it("cleans stored regex patterns into human-readable labels", () => {
    expect(formatPatternLabel("\\bCOMP3021\\b")).toBe("COMP3021");
    expect(formatPatternLabel("\\bCS[- ]?101\\b")).toBe("CS 101");
    expect(formatPatternLabel("^Machine Learning \\(Part 1\\)$")).toBe(
      "Machine Learning (Part 1)",
    );
    expect(formatPatternLabel("Intro\\.AI")).toBe("Intro.AI");
    expect(formatPatternLabel("Intro\\-AI")).toBe("Intro-AI");
  });
});
