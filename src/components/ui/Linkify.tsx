import { renderLinkedText } from "../../lib/linkify";

export function Linkify({ text }: { text: string }) {
  return <>{renderLinkedText(text)}</>;
}
