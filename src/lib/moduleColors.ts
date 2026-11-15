import { DEFAULT_COLORS } from "./tasks";

/** Stable accent for a module: explicit colour wins, otherwise hash the name. */
export function moduleColor(name: string, explicit?: string): string {
  if (explicit) return explicit;
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return DEFAULT_COLORS[Math.abs(hash) % DEFAULT_COLORS.length];
}
