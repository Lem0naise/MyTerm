import type { ReactNode } from "react";

/** Linkify http(s)/www URLs inside user notes. */
export function renderLinkedText(text: string): ReactNode[] {
  const urlRegex = /((?:https?:\/\/|www\.)\S+)/gi;
  const parts: ReactNode[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(urlRegex)) {
    const rawMatch = match[0];
    const matchIndex = match.index ?? 0;
    const trimmedMatch = rawMatch.replace(/[),.!?]+$/, "");
    const trailingText = rawMatch.slice(trimmedMatch.length);

    if (matchIndex > lastIndex) {
      parts.push(text.slice(lastIndex, matchIndex));
    }

    const href = trimmedMatch.startsWith("www.")
      ? `https://${trimmedMatch}`
      : trimmedMatch;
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

    if (trailingText) parts.push(trailingText);
    lastIndex = matchIndex + rawMatch.length;
  }

  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts.length > 0 ? parts : [text];
}
