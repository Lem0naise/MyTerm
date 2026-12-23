import type { ReactNode } from "react";

function trimTrailingPunctuation(raw: string): string {
  let result = raw;
  while (result.length > 0) {
    const last = result[result.length - 1];
    if (",.!?;:".includes(last)) {
      result = result.slice(0, -1);
      continue;
    }
    if (last === ")") {
      // Keep balanced parentheses (e.g. Wikipedia URLs like Foo_(bar)).
      const opens = (result.match(/\(/g) ?? []).length;
      const closes = (result.match(/\)/g) ?? []).length;
      if (closes > opens) {
        result = result.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return result;
}

/** Return a safe http(s) href for a user-supplied URL, or null if invalid. */
export function safeLinkUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

/** Linkify http(s)/www URLs inside user notes. */
export function renderLinkedText(text: string): ReactNode[] {
  const urlRegex = /((?:https?:\/\/|www\.)\S+)/gi;
  const parts: ReactNode[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(urlRegex)) {
    const rawMatch = match[0];
    const matchIndex = match.index ?? 0;
    const trimmedMatch = trimTrailingPunctuation(rawMatch);
    const trailingText = rawMatch.slice(trimmedMatch.length);

    if (matchIndex > lastIndex) {
      parts.push(text.slice(lastIndex, matchIndex));
    }

    const href = /^www\./i.test(trimmedMatch)
      ? `https://${trimmedMatch}`
      : trimmedMatch;

    let valid = false;
    try {
      const parsed = new URL(href);
      valid =
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        parsed.hostname.includes(".");
    } catch {
      valid = false;
    }

    if (valid) {
      parts.push(
        <a
          key={`${trimmedMatch}-${matchIndex}`}
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          className="text-rose-500 underline underline-offset-2 hover:text-rose-600"
        >
          {trimmedMatch}
        </a>,
      );
    } else {
      parts.push(trimmedMatch);
    }

    if (trailingText) parts.push(trailingText);
    lastIndex = matchIndex + rawMatch.length;
  }

  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts.length > 0 ? parts : [text];
}
