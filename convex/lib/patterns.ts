// Safety guards for user-supplied module patterns.
//
// Patterns are matched against event/task titles inside Convex functions, so a
// pathological regex could stall a transaction. Full ReDoS protection would need
// a time-limited engine, which the runtime does not offer; these checks reject
// catastrophic nested/overlapping quantifier shapes, validate syntax, and bound
// input size.

export const MAX_PATTERN_LENGTH = 200;
export const MAX_TITLE_LENGTH = 300;
const MAX_UNBOUNDED_QUANTIFIERS = 2;

function isQuantifierAt(pattern: string, idx: number): boolean {
  const ch = pattern[idx];
  if (ch === "*" || ch === "+") return true;
  if (ch === "{") {
    const rest = pattern.slice(idx);
    return /^\{\d*,\d*\}/.test(rest);
  }
  return false;
}

/**
 * Walks the regex tracking group depth and character classes so nested-group
 * ReDoS like `((a+))+` or `((a|aa))+` and polynomial chains like `a+a+a+a+`
 * are reliably rejected.
 */
function hasUnsafeRegexShape(pattern: string): boolean {
  let inCharClass = false;
  let unboundedQuantifiers = 0;
  // Each stack entry records whether the group contains an unbounded quantifier
  // or an alternation (`|`).
  const groupStack: { hasQuantifier: boolean; hasAlternation: boolean }[] = [];

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\") {
      i += 1; // skip escaped character
      continue;
    }
    if (inCharClass) {
      if (ch === "]") inCharClass = false;
      continue;
    }
    if (ch === "[") {
      inCharClass = true;
      continue;
    }
    if (ch === "(") {
      groupStack.push({ hasQuantifier: false, hasAlternation: false });
      continue;
    }
    if (ch === ")") {
      const closed = groupStack.pop();
      if (!closed) continue;
      // Check if the closed group is immediately quantified (allowing whitespace).
      let next = i + 1;
      while (next < pattern.length && pattern[next] === " ") next++;
      if (isQuantifierAt(pattern, next)) {
        if (closed.hasQuantifier || closed.hasAlternation) {
          return true;
        }
      }
      // Propagate inner features to enclosing parent group.
      const parent = groupStack[groupStack.length - 1];
      if (parent) {
        parent.hasQuantifier = parent.hasQuantifier || closed.hasQuantifier;
        parent.hasAlternation = parent.hasAlternation || closed.hasAlternation;
      }
      continue;
    }
    if (ch === "|") {
      const top = groupStack[groupStack.length - 1];
      if (top) top.hasAlternation = true;
      continue;
    }
    if (ch === "*" || ch === "+") {
      unboundedQuantifiers += 1;
      if (unboundedQuantifiers > MAX_UNBOUNDED_QUANTIFIERS) return true;
      for (const group of groupStack) group.hasQuantifier = true;
      continue;
    }
    if (ch === "{") {
      const match = pattern.slice(i).match(/^\{(\d*),(\d*)\}/);
      if (match) {
        const isUnbounded = match[2] === "";
        if (isUnbounded) {
          unboundedQuantifiers += 1;
          if (unboundedQuantifiers > MAX_UNBOUNDED_QUANTIFIERS) return true;
          for (const group of groupStack) group.hasQuantifier = true;
        }
        i += match[0].length - 1;
      }
    }
  }

  return false;
}

export function isSafeModulePattern(pattern: unknown): boolean {
  if (typeof pattern !== "string") return false;
  const trimmed = pattern.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_PATTERN_LENGTH) return false;
  return !hasUnsafeRegexShape(trimmed);
}

/** Trims a title to a bounded length before it is passed to a regex. */
export function boundPatternInput(title: string): string {
  return title.length > MAX_TITLE_LENGTH ? title.slice(0, MAX_TITLE_LENGTH) : title;
}

/** Throws when a user tries to save an invalid or unsafe pattern. */
export function assertSafePatterns(patterns: string[]): void {
  for (const pattern of patterns) {
    const trimmed = pattern.trim();
    if (!trimmed) continue;
    if (!isSafeModulePattern(trimmed)) {
      throw new Error(
        `Module pattern is too long or too complex to match safely: ${trimmed.slice(0, 60)}`,
      );
    }
    try {
      new RegExp(trimmed, "i");
    } catch {
      throw new Error(
        `Module pattern is not a valid regular expression: ${trimmed.slice(0, 60)}`,
      );
    }
  }
}

/** The compiled test shared by both matchers; invalid/unsafe patterns are skipped. */
export function matchesPattern(pattern: string, title: string): boolean {
  if (!isSafeModulePattern(pattern)) return false;
  try {
    return new RegExp(pattern, "i").test(boundPatternInput(title));
  } catch {
    return false;
  }
}
