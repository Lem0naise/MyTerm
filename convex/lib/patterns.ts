// Safety guards for user-supplied module patterns.
//
// Patterns are matched against event/task titles inside Convex functions, so a
// pathological regex could stall a transaction. Full ReDoS protection would need
// a time-limited engine, which the runtime does not offer; these checks reject
// the classic catastrophic shapes and bound the input size instead.

export const MAX_PATTERN_LENGTH = 200;
export const MAX_TITLE_LENGTH = 300;

// A quantified group that itself contains an unbounded quantifier: (a+)+, (a*)*,
// (a+){2,}. These backtrack exponentially on a non-matching title.
const NESTED_QUANTIFIER =
  /\((?:[^()\\]|\\.)*[*+](?:[^()\\]|\\.)*\)\s*(?:\*|\+|\{\d*,\d*\})/;

// An alternation with one branch a prefix of another, then quantified: (a|aa)+.
const QUANTIFIED_ALTERNATION =
  /\((?:[^()\\]|\\.)*\|(?:[^()\\]|\\.)*\)\s*(?:\*|\+|\{\d*,\d*\})/;

export function isSafeModulePattern(pattern: unknown): boolean {
  if (typeof pattern !== "string") return false;
  const trimmed = pattern.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_PATTERN_LENGTH) return false;
  return (
    !NESTED_QUANTIFIER.test(trimmed) && !QUANTIFIED_ALTERNATION.test(trimmed)
  );
}

/** Trims a title to a bounded length before it is passed to a regex. */
export function boundPatternInput(title: string): string {
  return title.length > MAX_TITLE_LENGTH ? title.slice(0, MAX_TITLE_LENGTH) : title;
}

/** Throws when a user tries to save a pattern the matcher would refuse to run. */
export function assertSafePatterns(patterns: string[]): void {
  for (const pattern of patterns) {
    const trimmed = pattern.trim();
    if (!trimmed) continue;
    if (!isSafeModulePattern(trimmed)) {
      throw new Error(
        `Module pattern is too long or too complex to match safely: ${trimmed.slice(0, 60)}`,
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
