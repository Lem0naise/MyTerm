// Pure auto-pattern derivation helpers for categorizing timetable events into modules.
// Zero Convex runtime imports so both `convex/` and `src/` can reuse this module.

import { isSafeModulePattern, MAX_PATTERN_LENGTH, matchesPattern } from "./patterns";

export type DerivedPatternKind = "code" | "stem" | "exact";

export interface DerivedModulePattern {
  pattern: string;
  displayLabel: string;
  kind: DerivedPatternKind;
}

const EXCLUDED_CODE_PREFIXES = new Set([
  "week",
  "wk",
  "lab",
  "lec",
  "lecture",
  "tut",
  "tutorial",
  "sem",
  "seminar",
  "workshop",
  "room",
  "rm",
  "hall",
  "bldg",
  "building",
  "floor",
  "group",
  "grp",
  "part",
  "term",
  "year",
  "day",
  "session",
  "class",
  "slot",
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "sept",
  "oct",
  "nov",
  "dec",
]);

const SESSION_TERM_ALT =
  "lecture|lec|lab|laboratory|tutorial|tut|seminar|sem|workshop|practical|prac|drop-in|office hours|session|class|group|grp|wk|week|part";

const BRACKETED_NOISE_RE = new RegExp(
  `\\s*[\\(\\[]\\s*[^\\)\\]]*\\b(?:${SESSION_TERM_ALT}|room|rm|hall|bldg|building|floor)\\b[^\\)\\]]*[\\)\\]]`,
  "gi",
);

const TRAILING_CLAUSE_RE = new RegExp(
  `\\s*[-–—:|/]\\s*(?:${SESSION_TERM_ALT})\\b.*$`,
  "i",
);

const TRAILING_SESSION_RE =
  /\s+(?:lecture|lec|lab|tutorial|tut|seminar|workshop|practical)(?:\s+\d+[a-z]?)?$/i;

const GENERIC_STEM_ONLY_RE = new RegExp(
  `^(?:${SESSION_TERM_ALT})(?:\\s+(?:\\d+[a-z]?|[a-z]))?$`,
  "i",
);

// Matches either:
// 1. 2-6 letters + optional hyphen/space + 3-5 digits (+ optional trailing letter) e.g. COMP3021, CS-101, MATH 204, ELEC0012A
// 2. 2-5 letters + 1-2 digits + trailing letter without space e.g. INF2A, CS1B
const COURSE_CODE_RE =
  /\b([A-Za-z]{2,6})[- ]?(\d{3,5}[A-Za-z]?)\b|\b([A-Za-z]{2,5})(\d{1,2}[A-Za-z])\b/g;

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function extractCourseCode(title: string): string | null {
  for (const match of title.matchAll(COURSE_CODE_RE)) {
    const prefix = (match[1] ?? match[3] ?? "").toLowerCase();
    if (!prefix || EXCLUDED_CODE_PREFIXES.has(prefix)) continue;
    const raw = match[0].trim();
    if (raw) return raw;
  }
  return null;
}

export function extractTitleStem(title: string): string | null {
  let stem = title.trim();
  if (!stem) return null;

  stem = stem.replace(BRACKETED_NOISE_RE, "");
  stem = stem.replace(TRAILING_CLAUSE_RE, "");
  stem = stem.replace(TRAILING_SESSION_RE, "");
  stem = stem.replace(/\s*[-–—:|/]+\s*$/, "").trim();

  if (stem.length < 4) return null;
  if (!/[A-Za-z]/.test(stem)) return null;
  if (GENERIC_STEM_ONLY_RE.test(stem)) return null;
  return stem;
}

function buildCodePattern(code: string): string {
  const spaced = code.match(/^([A-Za-z]+)[- ](.+)$/);
  if (spaced) {
    return `\\b${escapeRegex(spaced[1])}[- ]?${escapeRegex(spaced[2])}\\b`;
  }
  return `\\b${escapeRegex(code)}\\b`;
}

function buildBoundedExactPattern(trimmed: string): string {
  const anchored = `^${escapeRegex(trimmed)}$`;
  if (isSafeModulePattern(anchored)) return anchored;

  let limit = Math.min(trimmed.length, 120);
  while (limit > 0) {
    const candidate = escapeRegex(trimmed.slice(0, limit));
    if (candidate.length <= MAX_PATTERN_LENGTH && isSafeModulePattern(candidate)) {
      return candidate;
    }
    limit -= 1;
  }
  return "";
}

export function deriveModulePattern(
  title: string,
  otherModuleTitles: string[] = [],
): DerivedModulePattern {
  const isClean = (pattern: string): boolean =>
    isSafeModulePattern(pattern) &&
    !otherModuleTitles.some((other) => matchesPattern(pattern, other));

  const code = extractCourseCode(title);
  if (code) {
    const pattern = buildCodePattern(code);
    if (isClean(pattern)) {
      return { pattern, displayLabel: code, kind: "code" };
    }
  }

  const stem = extractTitleStem(title);
  if (stem) {
    const pattern = escapeRegex(stem);
    if (isClean(pattern)) {
      return { pattern, displayLabel: stem, kind: "stem" };
    }
  }

  const trimmed = title.trim();
  const pattern = buildBoundedExactPattern(trimmed);
  return { pattern, displayLabel: trimmed, kind: "exact" };
}

export function formatPatternLabel(pattern: string): string {
  let label = pattern.trim();
  // Strip outer anchors and word boundaries.
  let prev = "";
  while (label !== prev) {
    prev = label;
    label = label.replace(/^(?:\^|\\b)/, "").replace(/(?:\$|\\b)$/, "");
  }
  label = label.replace(/\[(?:- | -)\]\?/g, " ");
  label = label.replace(/\\([.*+?^${}()|[\]\\/-])/g, "$1");
  return label.replace(/\s+/g, " ").trim();
}
